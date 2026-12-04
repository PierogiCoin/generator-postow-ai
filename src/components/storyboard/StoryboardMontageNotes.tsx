import React, { useEffect, useId, useRef, useState } from 'react';
import { assignStoryboardNoteScene, downloadStoryboardMontage, fetchStoryboardExportNotes, fetchStoryboardVersion, type StoryboardExportNote } from '@/services/videoLibraryService';
import { sceneTiming, storyboardNoteSceneId } from './compareStoryboardSnapshots';
import { readMontageBackup, type MontageNoteContext } from './montageBackup';
import { formatComparisonTime } from './StoryboardComparisonNotes';

function NoteSceneAssignment({ owner, note, sceneIds, descriptionId, onSaved }: {
  owner: string;
  note: StoryboardExportNote;
  sceneIds: number[];
  descriptionId: string;
  onSaved: (note: StoryboardExportNote) => void;
}) {
  const current = note.scene_id ?? null;
  const [selection, setSelection] = useState(current);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const canSave = selection !== current && (selection === null || sceneIds.includes(selection));

  async function assign(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || busy.current) return;
    busy.current = true;
    setSaving(true);
    setFailed(false);
    try {
      onSaved(await assignStoryboardNoteScene(owner, note.id, selection));
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return <form onSubmit={assign} aria-describedby={descriptionId} className="flex flex-wrap items-end gap-x-3 gap-y-2">
    <label className="flex flex-col gap-1">Scena uwagi
      <select className="min-h-10 rounded-md border bg-transparent px-2 focus-visible:ring-2 focus-visible:ring-violet-600"
        value={selection ?? ''} disabled={saving} onChange={event => setSelection(event.target.value ? Number(event.target.value) : null)}>
        <option value="">{current === null ? 'Wybierz scenę' : 'Przypisz według czasu'}</option>
        {current !== null && !sceneIds.includes(current) && <option value={current} disabled>Scena {current} niedostępna</option>}
        {sceneIds.map(id => <option key={id} value={id}>Scena {id}</option>)}
      </select>
    </label>
    <button type="submit" disabled={!canSave || saving}
      className="min-h-10 rounded-md border px-3 font-semibold focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
      {saving ? 'Zapisuję…' : 'Zapisz przypisanie'}
    </button>
    {failed && <p role="alert" className="basis-full text-red-700 dark:text-red-300">Nie udało się zapisać przypisania. Spróbuj ponownie.</p>}
  </form>;
}

export function StoryboardMontageNotes({ owner, sourceId, sceneIds, activeNoteId, notesRevision, onOpen, onAssignmentChanged }: {
  owner: string;
  sourceId: string;
  sceneIds: number[];
  activeNoteId?: string;
  notesRevision: number;
  onOpen: (note?: MontageNoteContext) => void;
  onAssignmentChanged?: () => void;
}) {
  const [result, setResult] = useState<{
    notes: StoryboardExportNote[];
    timings?: Awaited<ReturnType<typeof sceneTiming>>;
    timingPending?: boolean;
    timingError?: boolean;
  }>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [savedNote, setSavedNote] = useState<StoryboardExportNote>();
  const listId = useId();
  const assignmentVersion = useRef(0);
  const restoreAutomaticScene = useRef<string>(undefined);

  useEffect(() => {
    const version = assignmentVersion.current;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]);
    async function load() {
      const notes = (await fetchStoryboardExportNotes(owner, [sourceId], signal)).filter(note => !note.resolved);
      if (controller.signal.aborted || assignmentVersion.current !== version) return;
      setResult({ notes, timingPending: notes.length > 0 });
      setError(false);
      if (!notes.length) return;
      try {
        const version = await fetchStoryboardVersion(owner, sourceId, signal);
        let timings: Awaited<ReturnType<typeof sceneTiming>> | undefined;
        if (version?.metadata.hasMontageBackup) {
          const copy = await readMontageBackup(await downloadStoryboardMontage(owner, version, signal));
          if (copy.manifest.owner !== owner) throw new Error('Nieprawidłowy właściciel kopii.');
          timings = await sceneTiming(copy, owner, signal);
        }
        if (!controller.signal.aborted) {
          setResult(current => current && { ...current, timings, timingPending: false });
        }
      } catch {
        if (!controller.signal.aborted) {
          setResult(current => current && { ...current, timingPending: false, timingError: true });
        }
      }
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [attempt, notesRevision, owner, sourceId]);

  useEffect(() => {
    if (!savedNote) return;
    document.getElementById(`${listId}-${savedNote.id}`)?.focus();
  }, [listId, savedNote]);

  useEffect(() => {
    const id = restoreAutomaticScene.current;
    if (!id || !result || result.timingPending) return;
    restoreAutomaticScene.current = undefined;
    if (activeNoteId !== id) return;
    const note = result.notes.find(item => item.id === id);
    if (!note) return;
    const sceneId = note.scene_id ?? (result.timings && storyboardNoteSceneId(note.position_ms, result.timings));
    onOpen(sceneId !== undefined && sceneIds.includes(sceneId)
      ? { sceneId, id, position_ms: note.position_ms, body: note.body, scene_id: note.scene_id }
      : undefined);
  }, [activeNoteId, onOpen, result, sceneIds]);

  function assignmentSaved(note: StoryboardExportNote) {
    assignmentVersion.current++;
    setResult(current => current && { ...current, notes: current.notes.map(item => item.id === note.id ? note : item) });
    setSavedNote(note);
    onAssignmentChanged?.();
    restoreAutomaticScene.current = undefined;
    if (activeNoteId === note.id) {
      if (note.scene_id == null && result?.timingPending) {
        restoreAutomaticScene.current = note.id;
        return;
      }
      const sceneId = assignedScene(note);
      onOpen(sceneId === undefined ? undefined : { sceneId, id: note.id, position_ms: note.position_ms, body: note.body, scene_id: note.scene_id });
    }
  }

  function assignedScene(note: StoryboardExportNote) {
    const scene = note.scene_id ?? (result?.timings && storyboardNoteSceneId(note.position_ms, result.timings));
    return scene !== undefined && sceneIds.includes(scene) ? scene : undefined;
  }

  const groups = new Map<number | undefined, StoryboardExportNote[]>();
  for (const note of result?.notes ?? []) {
    const id = assignedScene(note);
    const entries = groups.get(id) ?? [];
    entries.push(note);
    groups.set(id, entries);
  }

  return <section aria-label="Otwarte uwagi z wersji źródłowej" className="space-y-3 rounded-lg border p-3">
    <h4 className="text-sm font-semibold">Otwarte uwagi z wersji źródłowej</h4>
    {!result && !error && <p role="status" className="text-sm">Wczytuję uwagi…</p>}
    {(error || result?.timingError) && <p role="status" className="text-sm">
      {error ? 'Nie udało się wczytać uwag.' : 'Nie udało się odczytać osi czasu wersji źródłowej.'}{' '}
      <button type="button" className="font-semibold underline focus-visible:ring-2 focus-visible:ring-violet-600"
        onClick={() => { setError(false); setResult(undefined); setAttempt(value => value + 1); }}>Ponów odczyt</button>
    </p>}
    {result?.notes.length === 0 && <p className="text-sm">Brak otwartych uwag.</p>}
    {result?.timingPending && result.notes.some(note => note.scene_id == null) &&
      <p role="status" className="text-sm">Ustalam sceny według czasu…</p>}
    {savedNote && <p role="status" className="text-sm">{savedNote.scene_id != null
      ? `Uwagę przypisano do sceny ${savedNote.scene_id}.` : 'Przywrócono przypisanie według czasu.'}</p>}
    {groups.size > 0 && <ul className="divide-y">
      {[...sceneIds, undefined].flatMap(sceneId => (groups.get(sceneId) ?? []).map((note, index) =>
          <li key={note.id} id={`${listId}-${note.id}`} tabIndex={-1} aria-current={note.id === activeNoteId || undefined}
            className="space-y-1 py-2 text-sm focus-visible:ring-2 focus-visible:ring-violet-600">
            {index === 0 && <h5 className="text-sm font-semibold">{sceneId === undefined
              ? result?.timingPending ? 'Uwagi do przypisania' : 'Uwagi bez przypisanej sceny'
              : `Scena ${sceneId}`}</h5>}
            {sceneId === undefined
              ? <p className="font-medium">{formatComparisonTime(note.position_ms / 1000)}</p>
              : <button type="button" className="min-h-9 font-semibold text-violet-700 underline focus-visible:ring-2 focus-visible:ring-violet-600 dark:text-violet-300"
                onClick={() => onOpen({ sceneId, id: note.id, position_ms: note.position_ms, body: note.body, scene_id: note.scene_id })}>
                Przejdź do sceny {sceneId} · {formatComparisonTime(note.position_ms / 1000)}
              </button>}
            <p id={`${listId}-${note.id}-body`} className="whitespace-pre-wrap break-words">{note.body}</p>
            {note.scene_id != null && <p className="text-xs">Ręczne przypisanie do sceny {note.scene_id}</p>}
            {sceneIds.length > 0 &&
              <NoteSceneAssignment key={note.scene_id ?? 'auto'} owner={owner} note={note} sceneIds={sceneIds}
                descriptionId={`${listId}-${note.id}-body`} onSaved={assignmentSaved} />}
          </li>))}
    </ul>}
  </section>;
}
