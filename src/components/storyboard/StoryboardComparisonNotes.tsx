import React, { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { addStoryboardExportNote, copyStoryboardExportNotes, editStoryboardExportNote, fetchStoryboardExportNotes, setStoryboardExportNoteResolved, storyboardNoteLimit, type StoryboardExportNote, type StoryboardNoteCopy } from '@/services/videoLibraryService';
import { StoryboardCopyNotes, type StoryboardNoteCopyTarget } from './StoryboardCopyNotes';
import { StoryboardNoteOriginalPreview } from './StoryboardNoteOriginalPreview';

const noteFilters = [
  { value: 'all', label: 'Wszystkie' },
  { value: 'a', label: 'A' },
  { value: 'b', label: 'B' },
] as const;
export type ComparisonNoteFilter = (typeof noteFilters)[number]['value'];
const sourceExportDate = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'medium', timeStyle: 'medium' });

export function formatComparisonTime(seconds: number) {
  const whole = Math.floor(seconds);
  const fractional = (Math.floor(seconds * 10) % 10).toString();
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')},${fractional}`;
}

export function StoryboardComparisonNotes({ userId, leftId, rightId, leftLabel = 'Wersja A', rightLabel = 'Wersja B', time, duration, mediaDurations, playing, initialFilter, initialNoteId, activeNoteId, showActiveNotePreview, canApproveScene, onReviewNextNote, onShowNoteMoment, onOpenAssignedScene, findingNoteMoment, noteAssignmentRevision, onActiveNoteChange, onFilterChange, onJump, onRestoreNote, onPause, onPlayFragment, onNotesChanged, onNotesLoaded, copyTargets, renderControls, controlsHidden, scenePositions, sectionRef, onReturnToSharedTime, betweenControlsAndNotes, navigationActions, openSceneByExport, openingMontage }: {
  userId: string;
  leftId: string;
  rightId: string;
  leftLabel?: string;
  rightLabel?: string;
  time: number;
  duration: number;
  mediaDurations: { a: number; b: number };
  playing: boolean;
  initialFilter: ComparisonNoteFilter;
  initialNoteId?: string;
  activeNoteId?: string;
  showActiveNotePreview?: boolean;
  canApproveScene?: boolean;
  onReviewNextNote?: (note: StoryboardExportNote) => void;
  onShowNoteMoment?: (note: StoryboardExportNote) => void;
  onOpenAssignedScene?: (note: StoryboardExportNote) => void;
  findingNoteMoment?: boolean;
  noteAssignmentRevision?: number;
  onActiveNoteChange: (id?: string, previousId?: string) => void;
  onFilterChange: (filter: ComparisonNoteFilter) => void;
  onJump: (note: StoryboardExportNote) => void;
  onRestoreNote?: (note: StoryboardExportNote) => void;
  onPause: () => void;
  onPlayFragment: (seconds: number) => void;
  onNotesChanged: () => void;
  onNotesLoaded?: (notes: StoryboardExportNote[]) => void;
  copyTargets: StoryboardNoteCopyTarget[];
  renderControls: (timelineNotes: React.ReactNode) => React.ReactNode;
  controlsHidden?: boolean;
  scenePositions?: { a: number; b: number };
  sectionRef?: React.RefObject<HTMLElement | null>;
  onReturnToSharedTime?: () => void;
  betweenControlsAndNotes?: React.ReactNode;
  navigationActions?: React.ReactNode;
  openSceneByExport?: Partial<Record<string, (note: StoryboardExportNote) => void>>;
  openingMontage?: boolean;
}) {
  const [notes, setNotes] = useState<StoryboardExportNote[]>();
  const [body, setBody] = useState('');
  const [side, setSide] = useState<'a' | 'b'>('a');
  const [noteFilter, setNoteFilter] = useState(initialFilter);
  const [saving, setSaving] = useState(false);
  const [changingId, setChangingId] = useState<string>();
  const [advancing, setAdvancing] = useState(false);
  const [resolutionStatus, setResolutionStatus] = useState('');
  const [reviewFeedback, setReviewFeedback] = useState<{ text: string; error?: boolean }>();
  const reviewPreview = useRef<HTMLElement>(null);
  const reviewFeedbackElement = useRef<HTMLParagraphElement>(null);
  const focusNextReview = useRef<string | undefined>(undefined);
  const [edit, setEdit] = useState<{ id: string; body: string }>();
  const [editError, setEditError] = useState('');
  const [showResolved, setShowResolved] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'copying' | 'copied' | 'failed'>();
  const [showCopyExport, setShowCopyExport] = useState(false);
  const [copyingToExport, setCopyingToExport] = useState(false);
  const [copyExportStatus, setCopyExportStatus] = useState<'saved' | 'failed'>();
  const noteToRestore = useRef(initialNoteId);
  const [originalPreviewId, setOriginalPreviewId] = useState<string>();
  const notePrefix = useId();
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const busy = useRef(false);
  const pending = useRef<Omit<StoryboardExportNote, 'resolved'> | null>(null);
  const noteTime = controlsHidden ? scenePositions?.[side] : Math.min(time, duration);
  const ready = duration > 0;
  const notifyNotesLoaded = useEffectEvent((items: StoryboardExportNote[]) => onNotesLoaded?.(items));

  useEffect(() => {
    if (ready && notes) notifyNotesLoaded(notes);
  }, [notes, ready]);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
    void fetchStoryboardExportNotes(userId, [leftId, rightId], signal).then(items => {
      if (!controller.signal.aborted) setNotes(items);
    }, () => {
      if (!controller.signal.aborted) setError('Nie udało się wczytać notatek.');
    });
    return () => controller.abort();
  }, [leftId, noteAssignmentRevision, reload, rightId, userId]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!notes || playing || duration <= 0 || noteTime === undefined || !body.trim() || busy.current) return;
    busy.current = true;
    setSaving(true);
    setError('');
    const exportId = side === 'a' ? leftId : rightId;
    const position = controlsHidden
      ? Math.round(noteTime * 1000)
      : Math.min(Math.floor(duration * 1000), Math.round(noteTime * 1000));
    const previous = pending.current;
    const id = previous?.export_id === exportId && previous.position_ms === position && previous.body === body.trim()
      ? previous.id : crypto.randomUUID();
    pending.current = { id, export_id: exportId, position_ms: position, body: body.trim() };
    try {
      const note = await addStoryboardExportNote(userId, exportId, position, body, id);
      setNotes(items => [...(items ?? []).filter(item => item.id !== note.id), note].sort((a, b) => a.position_ms - b.position_ms));
      pending.current = null;
      setBody('');
      onNotesChanged();
    } catch {
      setError('Nie udało się zapisać notatki. Spróbuj ponownie.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  function nextSceneNote(note: StoryboardExportNote) {
    const index = openNotes.findIndex(item => item.id === note.id);
    return index >= 0 ? openNotes[index + 1] : undefined;
  }

  function continueSceneReview(next?: StoryboardExportNote) {
    if (next && onReviewNextNote) {
      focusNextReview.current = next.id;
      onReviewNextNote(next);
    } else {
      setReviewFeedback({ text: 'Poprawka zatwierdzona. Brak kolejnej otwartej uwagi w tym filtrze.' });
      requestAnimationFrame(() => reviewFeedbackElement.current?.focus());
    }
  }

  async function changeResolution(note: StoryboardExportNote, advance?: 'timeline' | 'scene') {
    if (busy.current) return;
    const noteIndex = advance === 'timeline' ? jumpableNotes.findIndex(item => item.id === note.id) : -1;
    const followingNote = advance === 'scene' ? nextSceneNote(note) : noteIndex >= 0 ? jumpableNotes[noteIndex + 1] : undefined;
    if (advance === 'scene') {
      onPause();
      setReviewFeedback(undefined);
    }
    busy.current = true;
    setChangingId(note.id);
    setAdvancing(Boolean(advance));
    setResolutionStatus('');
    setError('');
    try {
      const updated = await setStoryboardExportNoteResolved(userId, note.id, !note.resolved);
      setNotes(items => items?.map(item => item.id === updated.id ? updated : item));
      if (updated.resolved) onActiveNoteChange(undefined, updated.id);
      onNotesChanged();
      if (advance === 'scene' && updated.resolved) {
        continueSceneReview(followingNote);
      } else if (advance === 'timeline' && updated.resolved) {
        if (followingNote) selectNote(followingNote, true);
        else setResolutionStatus('Uwaga rozwiązana. Brak kolejnej uwagi w tym filtrze.');
      }
    } catch {
      if (advance === 'scene') setReviewFeedback({ text: 'Nie udało się zatwierdzić poprawki. Spróbuj ponownie.', error: true });
      else setError(note.resolved
        ? 'Nie udało się otworzyć notatki ponownie. Spróbuj ponownie.'
        : 'Nie udało się oznaczyć notatki jako rozwiązanej. Spróbuj ponownie.');
    } finally {
      busy.current = false;
      setChangingId(undefined);
      setAdvancing(false);
    }
  }

  async function saveEdit(event: React.FormEvent<HTMLFormElement>, note: StoryboardExportNote) {
    event.preventDefault();
    if (!edit || edit.id !== note.id || busy.current || !edit.body.trim() || edit.body.trim() === note.body) return;
    busy.current = true;
    setChangingId(note.id);
    setEditError('');
    try {
      const updated = await editStoryboardExportNote(userId, note.id, edit.body);
      setNotes(items => items?.map(item => item.id === updated.id ? updated : item));
      setEdit(undefined);
      if (updated.resolved !== note.resolved) onNotesChanged();
    } catch {
      setEditError('Nie udało się zapisać zmian. Spróbuj ponownie.');
    } finally {
      busy.current = false;
      setChangingId(undefined);
    }
  }

  const filteredExportId = noteFilter === 'a' ? leftId : rightId;
  const visibleNotes = notes?.filter(note => noteFilter === 'all' || note.export_id === filteredExportId) ?? [];
  const openNotes = visibleNotes.filter(note => !note.resolved);
  const resolvedNotes = visibleNotes.filter(note => note.resolved);
  const activeResolved = resolvedNotes.some(note => note.id === activeNoteId);
  const activePreview = showActiveNotePreview ? visibleNotes.find(note => note.id === activeNoteId) : undefined;
  const resolvedVisible = showResolved || activeResolved;
  const availableCopyTargets = copyTargets.filter(target => openNotes.some(note => target.sourceIds.includes(note.export_id)));
  const writingNote = saving || Boolean(changingId) || copyingToExport;
  const canJump = (note: StoryboardExportNote) => duration > 0 && note.position_ms <=
    Math.round((note.export_id === leftId ? mediaDurations.a : mediaDurations.b) * 1000);
  const jumpableNotes = openNotes.filter(canJump);
  const markerNotes = jumpableNotes.filter(note => note.position_ms / 1000 <= duration);
  const selectedNote = markerNotes.find(note => note.id === activeNoteId);
  const positionMs = Math.round(time * 1000);
  // Continue from the selected note when several notes share a timestamp.
  const activeIndex = jumpableNotes.findIndex(note => note.id === activeNoteId &&
    (note.position_ms === positionMs || (note.position_ms / 1000 > duration && time === duration)));
  const previousNote = activeIndex >= 0
    ? jumpableNotes[activeIndex - 1]
    : jumpableNotes.filter(note => note.position_ms <= positionMs).at(-1);
  const nextNote = activeIndex >= 0
    ? jumpableNotes[activeIndex + 1]
    : jumpableNotes.find(note => note.position_ms >= positionMs);
  const noteElementId = (id: string) => `${notePrefix}-${id}`;

  useEffect(() => {
    if (!focusNextReview.current || focusNextReview.current !== activePreview?.id) return;
    focusNextReview.current = undefined;
    reviewPreview.current?.focus();
  }, [activePreview?.id]);

  useEffect(() => {
    const id = noteToRestore.current;
    if (!id || !notes || duration <= 0) return;
    noteToRestore.current = undefined;
    if (activeNoteId !== id) return;
    const note = notes.find(item => item.id === id && (noteFilter === 'all' || item.export_id === filteredExportId));
    if (!note || note.position_ms > Math.round((note.export_id === leftId ? mediaDurations.a : mediaDurations.b) * 1000)) {
      onActiveNoteChange();
      return;
    }
    (onRestoreNote ?? onJump)(note);
  }, [activeNoteId, duration, filteredExportId, leftId, mediaDurations, noteFilter, notes, onActiveNoteChange, onJump, onRestoreNote]);

  function selectNote(note: StoryboardExportNote, focus = false) {
    onJump(note);
    revealNote(note.id, focus);
  }

  function revealNote(id: string, focus: boolean) {
    const row = document.getElementById(noteElementId(id));
    if (focus) row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function openOriginal(copy: StoryboardExportNote) {
    const source = copy.copy_source;
    if (!source || !copy.copied_from_note_id) return;
    const original = notes?.find(note => note.id === copy.copied_from_note_id && note.export_id === source.exportId);
    if (!original || !canJump(original)) {
      onPause();
      setOriginalPreviewId(copy.id);
      return;
    }
    setOriginalPreviewId(undefined);
    if (noteFilter !== 'all' && original.export_id !== filteredExportId) {
      setNoteFilter('all');
      onFilterChange('all');
    }
    if (original.resolved) setShowResolved(true);
    onJump(original);
    requestAnimationFrame(() => revealNote(original.id, true));
  }

  function renderMarkers() {
    if (!markerNotes.length) return null;
    const laneEnds: number[] = [];
    return <div role="group" aria-label="Znaczniki otwartych uwag" className="max-h-32 overflow-y-auto">
      <div className="relative mx-4">
        {markerNotes.map(note => {
          const seconds = note.position_ms / 1000;
          const percent = seconds / duration * 100;
          // Place close markers on separate rows so their buttons stay clickable.
          const availableLane = laneEnds.findIndex(end => percent - end >= 14);
          const lane = availableLane === -1 ? laneEnds.length : availableLane;
          laneEnds[lane] = percent;
          const side = note.export_id === leftId ? 'A' : 'B';
          const active = activeNoteId === note.id;
          const label = `Wersja ${side} · ${formatComparisonTime(seconds)} — ${note.body}`;
          return <button key={note.id} type="button" title={label} aria-label={label} aria-controls={noteElementId(note.id)}
            aria-current={active || undefined} onClick={() => selectNote(note)}
            style={{ left: `${percent}%`, top: lane * 32 + 2 }}
            className={`absolute h-7 w-7 -translate-x-1/2 rounded-md border font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-600 ${active
              ? 'border-violet-600 bg-violet-700 text-white'
              : 'border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-700 dark:bg-violet-950 dark:text-violet-200'}`}>
            {side}
          </button>;
        })}
        <div aria-hidden="true" style={{ height: laneEnds.length * 32 }} />
      </div>
    </div>;
  }

  async function copyOpenNotes() {
    if (!openNotes.length || copyStatus === 'copying') return;
    const text = [...openNotes].sort((a, b) => a.position_ms - b.position_ms).map(note => {
      const version = note.export_id === leftId ? 'A' : 'B';
      const body = note.body.replace(/[^\S\r\n]*(?:\r\n|\r|\n)+\s*/g, ' ');
      return `${version} · ${formatComparisonTime(note.position_ms / 1000)} — ${body}`;
    }).join('\n');
    setCopyStatus('copying');
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('failed');
    }
  }

  async function copyToExport(exportId: string, copies: StoryboardNoteCopy[]) {
    if (busy.current) return;
    busy.current = true;
    setCopyingToExport(true);
    setCopyExportStatus(undefined);
    try {
      const linkedVersion = availableCopyTargets.some(target => target.asset.id === exportId && target.linkedSource);
      const saved = await copyStoryboardExportNotes(userId, exportId, copies, linkedVersion);
      if (exportId === leftId || exportId === rightId) {
        setNotes(items => {
          const merged = new Map(items?.map(note => [note.id, note]));
          saved.forEach(note => merged.set(note.id, note));
          return [...merged.values()].sort((a, b) => a.position_ms - b.position_ms || a.id.localeCompare(b.id));
        });
      }
      onNotesChanged();
      setShowCopyExport(false);
      setCopyExportStatus('saved');
    } catch {
      setCopyExportStatus('failed');
    } finally {
      busy.current = false;
      setCopyingToExport(false);
    }
  }

  function renderMomentButton(note: StoryboardExportNote) {
    if (!onShowNoteMoment) return null;
    return <button type="button" disabled={findingNoteMoment || writingNote || duration <= 0}
      onClick={() => onShowNoteMoment(note)}
      className="min-h-10 rounded-md border px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
      Pokaż moment uwagi w obu wersjach
    </button>;
  }

  function renderNote(note: StoryboardExportNote) {
    const seconds = note.position_ms / 1000;
    const outside = duration > 0 && seconds > duration;
    const active = activeNoteId === note.id;
    const source = note.copy_source;
    const openScene = openSceneByExport?.[note.export_id];
    const sourceDate = source?.createdAt ? Date.parse(source.createdAt) : NaN;
    const sourceLabel = source?.name || (Number.isFinite(sourceDate) ? `Eksport z ${sourceExportDate.format(sourceDate)}` : 'Wersja źródłowa');
    return <li key={note.id} id={noteElementId(note.id)} tabIndex={-1} aria-current={active || undefined}
      className={`space-y-1 border-t pt-2 text-sm ${active
        ? 'rounded-md bg-violet-50 px-2 pb-2 ring-1 ring-violet-400 dark:bg-violet-950/50'
        : ''}`}>
      <button type="button" disabled={!canJump(note)} onClick={() => selectNote(note)}
        className="font-semibold text-violet-700 underline disabled:opacity-50 dark:text-violet-300">
        {note.export_id === leftId ? leftLabel : rightLabel} · {formatComparisonTime(seconds)}
      </button>
      {outside && <p className="text-xs">Poza wspólnym zakresem tych filmów.</p>}
      {source && <div className="space-y-1">
        <p className="text-xs">Źródło: {sourceLabel} · {(source.positionMs / 1000).toLocaleString('pl-PL', { maximumFractionDigits: 3 })} s</p>
        {note.copied_from_note_id && originalPreviewId !== note.id && <button type="button" onClick={() => openOriginal(note)}
          className="text-xs font-semibold text-violet-700 underline dark:text-violet-300">Przejdź do oryginału</button>}
        {!note.copied_from_note_id && <p className="text-xs">Oryginalna uwaga jest niedostępna.</p>}
        {note.copied_from_note_id && originalPreviewId === note.id &&
          <StoryboardNoteOriginalPreview userId={userId} noteId={note.copied_from_note_id} exportId={source.exportId}
            positionMs={source.positionMs} onClose={() => setOriginalPreviewId(undefined)} />}
      </div>}
      {edit?.id === note.id
        ? <form onSubmit={event => void saveEdit(event, note)} className="space-y-2">
          <label htmlFor={`${notePrefix}-edit`} className="block">Edytuj treść notatki
            <textarea id={`${notePrefix}-edit`} name="editBody" rows={2} maxLength={storyboardNoteLimit} value={edit.body} disabled={changingId === note.id}
              onChange={event => setEdit({ id: note.id, body: event.target.value })}
              className="block w-full rounded-md border bg-transparent p-2" />
          </label>
          {editError && <p role="alert" className="text-red-700 dark:text-red-300">{editError}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={writingNote || !edit.body.trim() || edit.body.trim() === note.body}
              className="min-h-10 rounded-md border px-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
              {changingId === note.id ? 'Zapisuję…' : 'Zapisz zmiany'}
            </button>
            <button type="button" disabled={changingId === note.id} onClick={() => setEdit(undefined)}
              className="min-h-10 rounded-md px-2 text-xs underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">Anuluj</button>
          </div>
        </form>
        : <>
          <p className="whitespace-pre-wrap break-words">{note.body}</p>
          {note.scene_id != null && <p className="text-xs">Ręcznie przypisana scena {note.scene_id}</p>}
          <div className="flex flex-wrap gap-2">
            {note.scene_id != null && onOpenAssignedScene && <button type="button" disabled={duration <= 0 || writingNote}
              onClick={() => onOpenAssignedScene(note)}
              className="min-h-10 rounded-md border px-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
              Pokaż przypisaną scenę w A/B
            </button>}
            {activePreview?.id !== note.id && renderMomentButton(note)}
            {openScene && <button type="button" disabled={openingMontage || writingNote}
              onClick={() => { onPause(); openScene(note); }}
              className="min-h-10 rounded-md border px-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
              Otwórz scenę w montażu
            </button>}
            <button type="button" disabled={writingNote || Boolean(edit)}
              onClick={() => { setEditError(''); setEdit({ id: note.id, body: note.body }); }}
              className="min-h-10 rounded-md border px-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">Edytuj notatkę</button>
            <button type="button" disabled={writingNote} onClick={() => void changeResolution(note)}
              className="min-h-10 rounded-md border px-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
              {changingId === note.id && !advancing ? 'Zapisuję…' : note.resolved ? 'Otwórz ponownie' : 'Oznacz jako rozwiązaną'}
            </button>
            {!note.resolved && <button type="button" disabled={writingNote}
              onClick={() => void changeResolution(note, 'timeline')}
              className="min-h-10 rounded-md border px-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
              {advancing && changingId === note.id ? 'Zapisuję…' : 'Rozwiąż i przejdź dalej'}
            </button>}
          </div>
        </>}
    </li>;
  }

  const filterLabels: Record<ComparisonNoteFilter, string> = {
    all: 'Wszystkie',
    a: leftLabel === 'Wersja A' ? 'A' : leftLabel,
    b: rightLabel === 'Wersja B' ? 'B' : rightLabel,
  };

  return <>
    {activePreview && <aside ref={reviewPreview} tabIndex={-1} aria-label="Sprawdzana uwaga" className="space-y-2 rounded-md border border-violet-200 p-3 text-sm focus-visible:ring-2 focus-visible:ring-violet-600 dark:border-violet-800">
      <p className="font-semibold">{activePreview.export_id === leftId ? leftLabel : rightLabel} · {formatComparisonTime(activePreview.position_ms / 1000)}</p>
      <p className="whitespace-pre-wrap break-words">{activePreview.body}</p>
      {activePreview.scene_id != null && <p className="text-xs">Ręcznie przypisana scena {activePreview.scene_id}</p>}
      {renderMomentButton(activePreview)}
      {onReviewNextNote && !activePreview.resolved && (canApproveScene
        ? <button type="button" disabled={writingNote} onClick={() => void changeResolution(activePreview, 'scene')}
          className="min-h-10 rounded-md border px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
          {changingId === activePreview.id ? 'Zapisuję decyzję…' : 'Zatwierdź poprawkę i przejdź dalej'}
        </button>
        : nextSceneNote(activePreview) && <button type="button" disabled={writingNote}
          onClick={() => continueSceneReview(nextSceneNote(activePreview))}
          className="min-h-10 rounded-md border px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
          Pomiń uwagę i przejdź dalej
        </button>)}
    </aside>}
    {reviewFeedback && <p ref={reviewFeedbackElement} tabIndex={-1} role={reviewFeedback.error ? 'alert' : 'status'} className="text-sm">{reviewFeedback.text}</p>}
    <div hidden={controlsHidden}>{renderControls(notes && <>
      <fieldset disabled={advancing || showCopyExport} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <legend className="mb-1 font-semibold">Filtr uwag</legend>
        {noteFilters.map(({ value }) => <label key={value} className="inline-flex min-h-8 items-center gap-1.5">
          <input type="radio" name={`${notePrefix}-filter`} value={value} checked={noteFilter === value}
            onChange={() => {
              const exportId = value === 'a' ? leftId : rightId;
              if (value !== 'all' && !notes.some(note => note.id === activeNoteId && note.export_id === exportId)) {
                onActiveNoteChange();
              }
              setNoteFilter(value);
              onFilterChange(value);
              setResolutionStatus('');
              setCopyStatus(current => current === 'copying' ? current : undefined);
            }} className="accent-violet-600" />
          {filterLabels[value]}
        </label>)}
      </fieldset>
      {renderMarkers()}
      <div role="group" aria-label="Przechodzenie między uwagami" className="flex flex-wrap gap-2">
        <button type="button" disabled={!previousNote} onClick={() => previousNote && selectNote(previousNote)}
          className="min-h-10 rounded-md border px-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
          Poprzednia uwaga
        </button>
        <button type="button" disabled={!nextNote} onClick={() => nextNote && selectNote(nextNote)}
          className="min-h-10 rounded-md border px-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
          Następna uwaga
        </button>
        <button type="button" disabled={!selectedNote} onClick={() => selectedNote && onPlayFragment(selectedNote.position_ms / 1000)}
          className="min-h-10 rounded-md border px-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
          Odtwórz fragment uwagi
        </button>
      </div>
    </>)}</div>
    {betweenControlsAndNotes}
    <section ref={sectionRef} tabIndex={-1} aria-label="Notatki do wersji"
      className="scroll-mt-24 scroll-mb-24 space-y-2 rounded-lg border border-slate-200 p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 dark:border-zinc-700">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h5 className="text-sm font-semibold">Notatki do wersji</h5>
        {navigationActions}
      </div>
      {!notes && !error && <p role="status" className="text-sm">Wczytuję notatki…</p>}
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      {resolutionStatus && <p role="status" className="text-sm">{resolutionStatus}</p>}
      {!notes && error && <button type="button" className="text-sm underline"
        onClick={() => { setError(''); setReload(value => value + 1); }}>Ponów wczytywanie notatek</button>}
      {notes && <>
        <form onSubmit={event => void save(event)} className="space-y-2">
          <label htmlFor={`${notePrefix}-side`} className="block text-sm">Przypisz notatkę do <select id={`${notePrefix}-side`} name="noteSide" value={side} disabled={saving}
            onChange={event => setSide(event.target.value === 'b' ? 'b' : 'a')} className="rounded-md border bg-transparent px-2">
            <option value="a">{leftLabel}</option>
            <option value="b">{rightLabel}</option>
          </select></label>
          <label htmlFor={`${notePrefix}-body`} className="block text-sm">Treść notatki
            <textarea id={`${notePrefix}-body`} name="noteBody" rows={2} maxLength={storyboardNoteLimit} value={body} disabled={saving}
              onChange={event => setBody(event.target.value)} className="block w-full rounded-md border bg-transparent p-2" />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={noteTime === undefined || playing || writingNote || duration <= 0 || !body.trim()}
              className="min-h-10 rounded-md border px-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
              {saving ? 'Zapisuję notatkę…' : playing ? 'Wstrzymaj, aby dodać notatkę' :
                noteTime === undefined ? 'Dodaj notatkę' : `Dodaj notatkę przy ${formatComparisonTime(noteTime)}`}
            </button>
            {controlsHidden && onReturnToSharedTime && (
              <button type="button" onClick={onReturnToSharedTime}
                className="min-h-10 rounded-md border border-amber-400 bg-amber-50 px-2.5 text-sm font-semibold text-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-100">
                Wróć do wspólnego suwaka
              </button>
            )}
          </div>
        </form>
        {openNotes.length > 0 && <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={copyStatus === 'copying' || writingNote}
            onClick={() => void copyOpenNotes()}
            className="min-h-10 rounded-md border px-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
            Kopiuj listę poprawek
          </button>
          {availableCopyTargets.length > 0 && !showCopyExport && <button type="button" disabled={writingNote}
            onClick={() => { setCopyExportStatus(undefined); setShowCopyExport(true); }}
            className="min-h-10 rounded-md border px-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
            {availableCopyTargets.some(target => target.linkedSource) ? 'Kopiuj uwagi do poprawki' : 'Kopiuj uwagi do nowego eksportu'}
          </button>}
          <span role="status" className="text-sm">
            {copyStatus === 'copied' ? 'Skopiowano listę poprawek.' : copyStatus === 'failed' ? 'Nie udało się skopiować listy. Spróbuj ponownie.' : ''}
          </span>
        </div>}
        {copyExportStatus === 'saved' && <p role="status" className="text-sm">Zapisano kopie uwag w docelowym eksporcie.</p>}
        {copyExportStatus === 'failed' && <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          Nie udało się potwierdzić zapisu kopii. Spróbuj ponownie.
        </p>}
        {showCopyExport && (availableCopyTargets.length > 0
          ? <StoryboardCopyNotes userId={userId} targets={availableCopyTargets} notes={openNotes} leftId={leftId}
            leftLabel={leftLabel === 'Wersja A' ? 'A' : leftLabel} rightLabel={rightLabel === 'Wersja B' ? 'B' : rightLabel} busy={writingNote}
            onCopy={copyToExport} onCancel={() => { setShowCopyExport(false); setCopyExportStatus(undefined); }} />
          : <button type="button" onClick={() => setShowCopyExport(false)} className="text-sm underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600">Zamknij kopiowanie</button>)}
        {openNotes.length > 0
          ? <ul className="space-y-2" aria-label="Otwarte notatki">{openNotes.map(renderNote)}</ul>
          : <p className="text-sm">{noteFilter === 'all'
            ? 'Brak otwartych notatek.'
            : `Brak otwartych notatek w wersji ${filterLabels[noteFilter]}.`}</p>}
        {resolvedNotes.length > 0 && <>
          <button type="button" aria-expanded={resolvedVisible} disabled={resolvedNotes.some(note => note.id === edit?.id)}
            onClick={() => { if (activeResolved) onActiveNoteChange(); setShowResolved(!resolvedVisible); }}
            className="min-h-10 rounded-md border px-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
            {resolvedVisible ? 'Ukryj rozwiązane' : 'Pokaż rozwiązane'}
          </button>
          {resolvedVisible && <ul className="space-y-2" aria-label="Rozwiązane notatki">{resolvedNotes.map(renderNote)}</ul>}
        </>}
      </>}
    </section>
  </>;
}
