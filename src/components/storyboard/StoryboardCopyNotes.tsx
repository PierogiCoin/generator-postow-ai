import React, { useEffect, useId, useRef, useState } from 'react';
import { downloadStoryboardMontage, fetchStoryboardNoteCopyTimes, type StoryboardExportNote, type StoryboardNoteCopy, type VideoLibraryAsset } from '@/services/videoLibraryService';

import { readMontageBackup } from './montageBackup';
import { compareStoryboardSnapshots, proposeStoryboardNoteTime } from './compareStoryboardSnapshots';

const secondsFormat = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 3 });

export interface StoryboardNoteCopyTarget {
  asset: VideoLibraryAsset;
  label: string;
  sourceIds: string[];
  linkedSource?: VideoLibraryAsset;
}

export function StoryboardCopyNotes({ userId, targets, notes, leftId, leftLabel = 'A', rightLabel = 'B', busy, onCancel, onCopy }: {
  userId: string;
  targets: StoryboardNoteCopyTarget[];
  notes: StoryboardExportNote[];
  leftId: string;
  leftLabel?: string;
  rightLabel?: string;
  busy: boolean;
  onCancel: () => void;
  onCopy: (exportId: string, copies: StoryboardNoteCopy[]) => Promise<void>;
}) {
  const [exportId, setExportId] = useState(targets[0]?.asset.id);
  const selectId = useId();
  const target = targets.find(option => option.asset.id === exportId) ?? targets[0];
  if (!target) return null;
  return <section aria-label="Kopiowanie uwag do eksportu" className="space-y-3 rounded-md border p-3">
    <label htmlFor={selectId} className="block text-sm font-semibold">Eksport docelowy
      <select id={selectId} name="copyTargetExport" value={target.asset.id} disabled={busy} onChange={event => setExportId(event.target.value)}
        className="block min-h-10 w-full rounded-md border bg-transparent px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600">
        {targets.map(option => <option key={option.asset.id} value={option.asset.id}>{option.label}</option>)}
      </select>
    </label>
    <CopyNotesForm key={target.asset.id} userId={userId} target={target} notes={notes.filter(note => target.sourceIds.includes(note.export_id))}
      leftId={leftId} leftLabel={leftLabel} rightLabel={rightLabel} busy={busy} onCancel={onCancel} onCopy={onCopy} />
  </section>;
}

function CopyNotesForm({ userId, target, notes, leftId, leftLabel, rightLabel, busy, onCancel, onCopy }: {
  userId: string;
  target: StoryboardNoteCopyTarget;
  notes: StoryboardExportNote[];
  leftId: string;
  leftLabel: string;
  rightLabel: string;
  busy: boolean;
  onCancel: () => void;
  onCopy: (exportId: string, copies: StoryboardNoteCopy[]) => Promise<void>;
}) {
  const [times, setTimes] = useState<Record<string, string>>({});
  const [comparison, setComparison] = useState<Awaited<ReturnType<typeof compareStoryboardSnapshots>>>();
  const [timingUnavailable, setTimingUnavailable] = useState(false);
  const source = target.linkedSource;
  const asset = target.asset;
  const canSuggest = Boolean(source?.metadata.hasMontageBackup && asset.metadata.hasMontageBackup);
  const loadingSuggestions = canSuggest && !comparison && !timingUnavailable;
  const [copyTimes, setCopyTimes] = useState<Map<string, number[]>>();
  const [copyTimesError, setCopyTimesError] = useState(false);
  const [copyTimesRetry, setCopyTimesRetry] = useState(0);
  const [measuredDuration, setMeasuredDuration] = useState<number>();
  const [videoError, setVideoError] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [previewSeeking, setPreviewSeeking] = useState(false);
  const preview = useRef<HTMLVideoElement>(null);
  const pendingPreviewTime = useRef<number | undefined>(undefined);
  const formPrefix = useId();
  const metadataDuration = target.asset.metadata.videoDetails?.durationSeconds;
  const duration = measuredDuration ?? (metadataDuration && Number.isFinite(metadataDuration) && metadataDuration > 0 ? metadataDuration : undefined);
  const maxSeconds = duration === undefined ? undefined : Math.floor(duration * 1000) / 1000;
  const selected = notes.filter(note => Object.hasOwn(times, note.id) && (!source || !copyTimes?.has(note.id)));
  const validTime = (value: string) => maxSeconds !== undefined && value.trim() !== '' &&
    Number(value) >= 0 && Number(value) <= maxSeconds;
  const valid = (!source || Boolean(copyTimes)) && selected.length > 0 && selected.every(note => validTime(times[note.id]));

  useEffect(() => {
    if (!source || !canSuggest) return;
    const versions = [source, asset];
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(90_000)]);
    async function readComparison() {
      const [previous, next] = await Promise.all(versions.map(async version => {
        const backup = await readMontageBackup(await downloadStoryboardMontage(userId, version, signal));
        if (backup.manifest.owner !== userId) throw new Error('Nieprawidłowa kopia montażu.');
        return backup;
      }));
      const data = await compareStoryboardSnapshots(previous, next, userId, signal);
      if (!controller.signal.aborted) setComparison(data);
    }
    void readComparison().catch(() => {
      if (!controller.signal.aborted) setTimingUnavailable(true);
    });
    return () => controller.abort();
  }, [asset, canSuggest, source, userId]);

  useEffect(() => {
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(8000)]);
    void fetchStoryboardNoteCopyTimes(userId, target.asset.id, signal).then(result => {
      if (!request.signal.aborted) setCopyTimes(result);
    }, () => {
      if (!request.signal.aborted) setCopyTimesError(true);
    });
    return () => request.abort();
  }, [copyTimesRetry, target.asset.id, userId]);

  function showFrame(seconds: number) {
    const video = preview.current;
    if (!video || video.error || !Number.isFinite(seconds) || seconds < 0) return;
    if (video.readyState < HTMLMediaElement.HAVE_METADATA) {
      pendingPreviewTime.current = seconds;
      return;
    }
    if (seconds > video.duration) return;
    video.pause();
    if (video.currentTime === seconds) return;
    setPreviewSeeking(true);
    video.currentTime = seconds;
  }

  function suggestedTime(note: StoryboardExportNote) {
    return comparison && proposeStoryboardNoteTime(
      note.position_ms, comparison.positionsA, comparison.positionsB, note.scene_id, comparison.clipPairs,
    );
  }

  function toggle(note: StoryboardExportNote, checked: boolean) {
    const proposed = source ? suggestedTime(note) : note.position_ms;
    if (checked && typeof proposed === 'number') showFrame(proposed / 1000);
    setTimes(current => {
      const next = { ...current };
      if (checked) next[note.id] = typeof proposed === 'number' ? String(proposed / 1000) : '';
      else delete next[note.id];
      return next;
    });
  }

  function assignPreviewTime(noteId: string) {
    const video = preview.current;
    if (!video || video.error || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.seeking || maxSeconds === undefined) return;
    video.pause();
    const seconds = Math.min(maxSeconds, Math.round(video.currentTime * 1000) / 1000);
    setTimes(current => ({ ...current, [noteId]: String(seconds) }));
  }

  return <form className="space-y-3" onSubmit={event => {
    event.preventDefault();
    if (valid && !busy) void onCopy(target.asset.id, selected.map(note => ({
      note, positionMs: Math.round(Number(times[note.id]) * 1000),
    })));
  }}>
    {target.asset.result_url && <video ref={preview} aria-label="Podgląd eksportu docelowego"
      controls muted playsInline preload="auto" src={target.asset.result_url}
      className="max-h-[40vh] w-full rounded-md bg-black object-contain"
      onLoadedMetadata={({ currentTarget }) => {
        if (!Number.isFinite(currentTarget.duration) || currentTarget.duration <= 0) {
          setVideoError(true);
          return;
        }
        setMeasuredDuration(currentTarget.duration);
        const pending = pendingPreviewTime.current;
        pendingPreviewTime.current = undefined;
        if (pending !== undefined) showFrame(pending);
      }} onCanPlay={() => setPreviewReady(true)}
      onSeeking={() => setPreviewSeeking(true)} onSeeked={() => setPreviewSeeking(false)}
      onError={() => setVideoError(true)} />}
    {(videoError || !target.asset.result_url) && <p role="status" className="text-sm">Podgląd docelowego filmu jest niedostępny.</p>}
    <p className="text-sm">{maxSeconds !== undefined
      ? `Ustaw czas każdej kopii od 0 do ${maxSeconds.toLocaleString('pl-PL', { maximumFractionDigits: 3 })} s.`
      : videoError || !target.asset.result_url ? 'Nie udało się ustalić długości eksportu.' : 'Wczytuję długość eksportu…'}</p>
    <fieldset disabled={busy} className="space-y-2">
      <legend className="text-sm font-semibold">Uwagi do skopiowania</legend>
      {!copyTimes && !copyTimesError && <p role="status" className="text-sm">Sprawdzam zapisane kopie…</p>}
      {copyTimesError && <p role="status" className="text-sm">
        Nie udało się wczytać zapisanych kopii.{' '}
        <button type="button" className="underline" onClick={() => {
          setCopyTimesError(false);
          setCopyTimesRetry(value => value + 1);
        }}>Ponów wczytywanie kopii</button>
      </p>}
      {loadingSuggestions && <p role="status" className="text-sm">Wyliczam proponowane czasy…</p>}
      {source && (!canSuggest || timingUnavailable) && <p className="text-sm">Wpisz czasy ręcznie. Nie udało się odczytać osi scen obu wersji.</p>}
      {notes.map(note => {
        const side = note.export_id === leftId ? leftLabel : rightLabel;
        const originalTime = secondsFormat.format(note.position_ms / 1000);
        const savedTimes = copyTimes?.get(note.id);
        const checked = Object.hasOwn(times, note.id) && (!source || !savedTimes);
        const proposed = source ? suggestedTime(note) : undefined;
        return <div key={note.id} className="space-y-1 border-t pt-2 text-sm">
          <label htmlFor={`${formPrefix}-check-${note.id}`} className="flex items-start gap-2">
            <input id={`${formPrefix}-check-${note.id}`} name={`copy-note-${note.id}`} type="checkbox" checked={checked} disabled={Boolean(source && (!copyTimes || savedTimes || loadingSuggestions))}
              onChange={event => toggle(note, event.target.checked)} className="mt-1 accent-violet-600" />
            <span className="whitespace-pre-wrap break-words">{side} · {originalTime} s — {note.body}</span>
          </label>
          {savedTimes && <p className="pl-6 text-xs font-semibold text-violet-700 dark:text-violet-300">
            Już skopiowano · {savedTimes.map(positionMs => `${secondsFormat.format(positionMs / 1000)} s`).join(' · ')}
          </p>}
          {checked && <div className="space-y-1 pl-6">
            {source && <p className="text-xs">{typeof proposed === 'number'
              ? `Proponowany czas · ${secondsFormat.format(proposed / 1000)} s`
              : proposed === 'trimmed' ? 'Przycięcie usunęło ten moment. Wybierz czas w poprawce.'
                : proposed === 'replaced' ? 'Klip sceny został podmieniony. Wybierz czas w poprawce.'
                  : 'Wpisz czas ręcznie. Nie znaleziono odpowiadającego momentu w poprawce.'}</p>}
            <label htmlFor={`${formPrefix}-time-${note.id}`} className="block">Czas w docelowym filmie (s)
              <input id={`${formPrefix}-time-${note.id}`} name={`copy-time-${note.id}`} type="number" value={times[note.id]} required min={0} max={maxSeconds} step={0.001}
                onChange={event => {
                  const value = event.target.value;
                  setTimes(current => ({ ...current, [note.id]: value }));
                  if (validTime(value) || (maxSeconds === undefined && value.trim() !== '')) showFrame(Number(value));
                  else pendingPreviewTime.current = undefined;
                }}
                className="ml-2 w-24 rounded-md border bg-transparent px-2 py-1" />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={videoError || !target.asset.result_url || !validTime(times[note.id])}
                onClick={() => showFrame(Number(times[note.id]))} className="min-h-8 rounded-md border px-2 text-xs disabled:opacity-50">
                Pokaż klatkę
              </button>
              <button type="button" disabled={!previewReady || previewSeeking || videoError || maxSeconds === undefined}
                onClick={() => assignPreviewTime(note.id)} className="min-h-8 rounded-md border px-2 text-xs disabled:opacity-50">
                Użyj czasu z podglądu
              </button>
            </div>
          </div>}
        </div>;
      })}
    </fieldset>
    <div className="flex flex-wrap items-center gap-2">
      <button type="submit" disabled={busy || !valid} className="min-h-10 rounded-md border px-2 text-sm font-semibold disabled:opacity-50">
        {busy ? 'Zapisuję kopie…' : 'Zapisz kopie uwag'}
      </button>
      <button type="button" disabled={busy} onClick={onCancel} className="min-h-10 px-2 text-sm underline disabled:opacity-50">Anuluj kopiowanie</button>
    </div>
  </form>;
}
