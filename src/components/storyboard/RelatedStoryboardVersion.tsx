import React, { useEffect, useRef, useState } from 'react';
import {
  fetchOpenStoryboardNoteCount, fetchStoryboardExportNames, fetchStoryboardExportNotes, fetchStoryboardVersion,
  type StoryboardExportNote, type VideoLibraryAsset,
} from '@/services/videoLibraryService';
import { StoryboardLibraryCard } from './StoryboardLibraryCard';
import { StoryboardVersionComparison } from './StoryboardVersionComparison';
import { formatComparisonTime } from './StoryboardComparisonNotes';
import type { OpenStoryboardMontage } from './montageBackup';
import type { SceneReviewRequest } from './StoryboardSourceChanges';

export type RelatedVersionRequest = { sourceId: string; revisionId?: string; sceneReview?: SceneReviewRequest; requestKey?: number };

interface LoadedVersions {
  source: VideoLibraryAsset;
  revision?: VideoLibraryAsset;
  names: Record<string, string>;
  openNoteCounts: Partial<Record<string, number>>;
  notes?: StoryboardExportNote[];
}

export function RelatedStoryboardVersion({ userId, request, onClose, onDownload, onUseAsBackground, onOpenMontage, openingMontage, onNotesChanged, noteAssignmentRevision }: {
  userId: string;
  request: RelatedVersionRequest;
  onClose: () => void;
  onDownload: (asset: VideoLibraryAsset) => Promise<void>;
  onUseAsBackground: (asset: VideoLibraryAsset) => void;
  onOpenMontage: OpenStoryboardMontage;
  openingMontage: boolean;
  onNotesChanged?: () => void;
  noteAssignmentRevision?: number;
}) {
  const panel = useRef<HTMLElement>(null);
  const noteCountsRequest = useRef<AbortController | null>(null);
  const [loaded, setLoaded] = useState<LoadedVersions>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const { sourceId, revisionId } = request;

  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: 'start' });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    async function load() {
      const [source, revision] = await Promise.all([
        fetchStoryboardVersion(userId, sourceId, signal),
        revisionId ? fetchStoryboardVersion(userId, revisionId, signal) : undefined,
      ]);
      if (!source || (revisionId && (!revision || revision.metadata.sourceVersion?.id !== source.id))) {
        throw new Error('Wersja źródłowa lub powiązana poprawka jest niedostępna.');
      }
      const ids = revision ? [source.id, revision.id] : [source.id];
      const [names, notes, countEntries] = await Promise.all([
        revision ? fetchStoryboardExportNames(userId, ids, signal).catch(() => ({})) : {},
        revision ? undefined : fetchStoryboardExportNotes(userId, [source.id], signal).catch(() => undefined),
        revision
          ? Promise.all(ids.map(async id => [id, await fetchOpenStoryboardNoteCount(userId, id, signal).catch(() => undefined)] as const))
          : Promise.resolve([] as const),
      ]);
      const openNoteCounts: Partial<Record<string, number>> = {};
      for (const [id, count] of countEntries) {
        if (count !== undefined) openNoteCounts[id] = count;
      }
      if (!controller.signal.aborted) setLoaded({ source, revision: revision ?? undefined, names, openNoteCounts, notes });
    }
    void load().catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Nie udało się wczytać wersji.');
    });
    return () => controller.abort();
  }, [retry, revisionId, sourceId, userId]);

  useEffect(() => () => noteCountsRequest.current?.abort(), []);

  function refreshNoteCounts() {
    onNotesChanged?.();
    if (!loaded?.revision) return;
    const ids = [loaded.source.id, loaded.revision.id];
    noteCountsRequest.current?.abort();
    const controller = new AbortController();
    noteCountsRequest.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
    void Promise.all(ids.map(async id => [id, await fetchOpenStoryboardNoteCount(userId, id, signal).catch(() => undefined)] as const))
      .then(entries => {
        if (controller.signal.aborted) return;
        const openNoteCounts: Partial<Record<string, number>> = {};
        for (const [id, count] of entries) {
          if (count !== undefined) openNoteCounts[id] = count;
        }
        setLoaded(current => current ? { ...current, openNoteCounts } : current);
      });
  }

  function reload() {
    setLoaded(undefined);
    setError('');
    setRetry(value => value + 1);
  }

  return <section ref={panel} tabIndex={-1} aria-label={revisionId ? 'Porównanie poprawki ze źródłem' : 'Karta i uwagi wersji źródłowej'}
    className="scroll-mt-24 scroll-mb-24 space-y-3 rounded-xl border border-violet-300 bg-white p-4 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 dark:border-violet-800 dark:bg-zinc-900">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-semibold text-slate-900 dark:text-zinc-100">{revisionId ? 'Źródło i poprawka' : 'Wersja źródłowa'}</h4>
      <button type="button" onClick={onClose}
        className="min-h-9 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800">Zamknij</button>
    </div>
    {!loaded && !error && <p role="status">Wczytuję wersję…</p>}
    {error && <div>
      <p role="alert">{error}</p>
      <button type="button" className="underline" onClick={reload}>Ponów wczytywanie</button>
    </div>}
    {loaded?.revision && (loaded.source.result_url && loaded.revision.result_url
      ? <StoryboardVersionComparison userId={userId} versions={[loaded.source, loaded.revision]} names={loaded.names} showSourceChanges
          reviewStorageKey={JSON.stringify(['storyboard-source-comparison-v1', userId, loaded.source.id, loaded.revision.id])}
          openNoteCounts={loaded.openNoteCounts} onNotesChanged={refreshNoteCounts}
          onOpenMontage={onOpenMontage} openingMontage={openingMontage} sceneReview={request.sceneReview}
          noteAssignmentRevision={noteAssignmentRevision} />
      : <div>
          <p role="alert">Co najmniej jeden film jest niedostępny do porównania.</p>
          <button type="button" className="underline" onClick={reload}>Ponów wczytywanie</button>
        </div>)}
    {loaded && !loaded.revision && <>
      <StoryboardLibraryCard userId={userId} versions={[loaded.source]} revealArchived onDownload={onDownload}
        onUseAsBackground={onUseAsBackground} onOpenMontage={onOpenMontage} openingMontage={openingMontage} />
      <section aria-label="Uwagi wersji źródłowej" className="space-y-2">
        <h5 className="font-semibold">Uwagi wersji źródłowej</h5>
        {loaded.notes === undefined ? <div>
          <p role="alert">Nie udało się wczytać uwag.</p>
          <button type="button" className="underline" onClick={reload}>Ponów wczytywanie uwag</button>
        </div> : loaded.notes.length === 0 ? <p>Brak uwag do tej wersji.</p> : <ul className="divide-y">
          {loaded.notes.map(note => <li key={note.id} className="py-2 text-sm">
            <p className="font-medium">{formatComparisonTime(note.position_ms / 1000)}{note.resolved ? ' · Rozwiązana' : ''}</p>
            <p className="whitespace-pre-wrap break-words">{note.body}</p>
          </li>)}
        </ul>}
      </section>
    </>}
  </section>;
}
