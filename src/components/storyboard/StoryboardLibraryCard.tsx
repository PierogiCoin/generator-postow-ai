import React, { useEffect, useId, useRef, useState } from 'react';
import { useVideoPlayback } from '@/components/useVideoPlayback';
import type { VideoFileDetails } from '@/components/postVideo/postVideoModel';
import { getPrivateVideoPlaybackUrl, fetchOpenStoryboardNoteCount, fetchPrimaryStoryboardExport, fetchStoryboardExportArchive, fetchStoryboardExportNames, saveStoryboardExportName, setPrimaryStoryboardExport, setStoryboardExportArchived, storyboardDownloadName, storyboardExportNameLimit, VEO_LIBRARY_CLIP_KINDS, type VideoLibraryAsset } from '@/services/videoLibraryService';
import { StoryboardVersionComparison } from './StoryboardVersionComparison';
import type { OpenStoryboardMontage } from './montageBackup';

const formatDate = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'medium', timeStyle: 'short' });

interface LibraryActions {
  onDownload: (asset: VideoLibraryAsset, details?: VideoFileDetails) => Promise<void>;
  onUseAsBackground: (asset: VideoLibraryAsset) => void;
  onOpenMontage?: OpenStoryboardMontage;
  onViewSource?: (id: string) => void;
  onCompareSource?: (sourceId: string, revisionId: string) => void;
  openingMontage?: boolean;
  onPlaybackUrlChange?: (asset: VideoLibraryAsset, url: string) => void;
}

interface PrimaryAction {
  selected: boolean;
  saving: boolean;
  disabled: boolean;
  select: () => void;
}

function isStoryboardExport(asset: VideoLibraryAsset) {
  return asset.metadata.assetKind === 'remotion-export' && asset.metadata.createdBy === 'storyboard-montage';
}

function LibraryDownloadButton({ onDownload, name, className, disabled }: {
  onDownload: () => Promise<void>; name: string; className: string; disabled?: boolean;
}) {
  const [state, setState] = useState<'pending' | 'failed'>();
  const busy = useRef(false);

  async function download() {
    if (busy.current) return;
    busy.current = true;
    setState('pending');
    try {
      await onDownload();
      setState(undefined);
    } catch {
      setState('failed');
    } finally {
      busy.current = false;
    }
  }

  return <div>
    <button type="button" disabled={disabled || state === 'pending'} onClick={() => void download()} className={className}>
      {state === 'pending' ? 'Przygotowuję pobranie…' : state === 'failed' ? 'Ponów pobieranie MP4' : name}
    </button>
    {state === 'failed' && <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-300">Nie udało się przygotować pobrania filmu.</p>}
  </div>;
}

function LibraryVersion({ asset, onDownload, onUseAsBackground, onOpenMontage, onViewSource, onCompareSource, openingMontage, onPlaybackUrlChange, userId, primary, name, onRename, archive, openNoteCount }: LibraryActions & {
  asset: VideoLibraryAsset;
  userId: string;
  primary?: PrimaryAction;
  name?: string;
  onRename?: (name: string) => Promise<void>;
  archive?: { archived: boolean; disabled: boolean; saving: boolean; change: () => void };
  openNoteCount?: number;
}) {
  const { metadata } = asset;
  const { sourceVersion } = metadata;
  const [detectedDetails, setDetectedDetails] = useState<VideoFileDetails>();
  const path = metadata.privateVideoPath;
  const { videoRef, events, status, activeSource, retry } = useVideoPlayback(asset.result_url ?? undefined,
    path ? async signal => {
      const url = await getPrivateVideoPlaybackUrl(userId, path, signal);
      signal.throwIfAborted();
      onPlaybackUrlChange?.(asset, url);
      return url;
    } : undefined);
  const retrying = status === 'retrying';
  const unavailable = !activeSource || status === 'failed';
  const details = metadata.videoDetails ?? detectedDetails;
  const shortSide = details && Math.min(details.width, details.height);
  const quality = metadata.createdBy === 'storyboard-montage' && (shortSide === 720 || shortSide === 1080) ? `${shortSide}p` : undefined;
  const timestamp = asset.created_at && Date.parse(asset.created_at);
  const [draftName, setDraftName] = useState<string>();
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState('');
  const versionNameId = useId();

  async function saveName(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onRename || savingName || draftName === undefined) return;
    setSavingName(true);
    setNameError('');
    try {
      await onRename(draftName);
      setDraftName(undefined);
    } catch {
      setNameError('Nie udało się zapisać nazwy wersji.');
    } finally {
      setSavingName(false);
    }
  }

  return (
    <li className={asset.searchMatch ? 'bg-violet-100 dark:bg-violet-950/60' : undefined}>
      <div className="space-y-2 px-3 py-2">
        {asset.searchMatch && <p className="text-xs font-semibold text-violet-800 dark:text-violet-200">Pasuje do wyszukiwania</p>}
        {sourceVersion && <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50/70 p-2 text-xs dark:border-violet-900/60 dark:bg-violet-950/30">
          <p className="font-semibold text-slate-900 dark:text-zinc-100">Poprawka do {sourceVersion.label}</p>
          <div className="flex flex-wrap items-center gap-2">
            {onCompareSource && <button type="button"
              className="min-h-8 rounded-md border border-violet-300 bg-white px-2.5 py-1 font-semibold text-violet-800 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 dark:border-violet-700 dark:bg-zinc-900 dark:text-violet-200 dark:hover:bg-violet-950/50"
              onClick={event => { event.currentTarget.focus({ preventScroll: true }); onCompareSource(sourceVersion.id, asset.id); }}>Porównaj ze źródłem A/B</button>}
            {onViewSource && <button type="button"
              className="min-h-8 rounded-md px-2 py-1 font-medium text-violet-700 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 dark:text-violet-300"
              onClick={event => { event.currentTarget.focus({ preventScroll: true }); onViewSource(sourceVersion.id); }}>Otwórz wersję źródłową</button>}
          </div>
        </div>}
        {name && <p className="break-words font-semibold">{name}</p>}
        {onRename && (draftName === undefined
          ? <button type="button" className="text-xs font-semibold text-violet-700 underline dark:text-violet-300"
              onClick={() => { setNameError(''); setDraftName(name ?? ''); }}>{name ? 'Zmień nazwę' : 'Nazwij wersję'}</button>
          : <form onSubmit={event => void saveName(event)} className="space-y-2">
              <label htmlFor={versionNameId} className="block text-sm">Nazwa wersji
                <input id={versionNameId} name="versionName" value={draftName} maxLength={storyboardExportNameLimit} disabled={savingName}
                  onChange={event => setDraftName(event.target.value)} className="block w-full rounded-md border bg-transparent px-2 py-1" />
              </label>
              <div className="flex flex-wrap gap-3 text-sm">
                <button type="submit" disabled={savingName} className="rounded-md border px-2 py-1">Zapisz nazwę</button>
                <button type="button" disabled={savingName} onClick={() => setDraftName(undefined)} className="underline">Anuluj</button>
              </div>
              {nameError && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{nameError}</p>}
            </form>)}
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-zinc-400">
          {quality && <span className="font-semibold text-slate-900 dark:text-zinc-100">{quality}</span>}
          {primary?.selected && <span className="font-semibold text-violet-700 dark:text-violet-300">Wersja główna</span>}
          {openNoteCount !== undefined && <span>Otwarte notatki: {openNoteCount}</span>}
          {details && <span>{details.width} × {details.height} · {details.durationSeconds.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} s</span>}
          {metadata.aspectRatio && <span className="rounded-full bg-violet-100 px-2 py-0.5 font-semibold text-violet-800 dark:bg-violet-900/50 dark:text-violet-200">{metadata.aspectRatio}</span>}
        </div>
        {typeof timestamp === 'number' && Number.isFinite(timestamp) && (
          <time dateTime={asset.created_at ?? undefined} className="block text-xs text-slate-600 dark:text-zinc-400">
            {formatDate.format(timestamp)}
          </time>
        )}
      </div>
      <video ref={videoRef} {...events} controls hidden={unavailable || retrying}
        muted={metadata.createdBy !== 'storyboard-montage'} playsInline preload="metadata" className="aspect-video w-full bg-black object-contain"
        aria-label={VEO_LIBRARY_CLIP_KINDS.some(kind => kind === metadata.assetKind)
          ? 'Podgląd zapisanego klipu Veo' : 'Podgląd eksportu Remotion'}
        onLoadedMetadata={event => {
          events.onLoadedMetadata();
          const { videoWidth, videoHeight, duration } = event.currentTarget;
          if (!metadata.videoDetails && videoWidth > 0 && videoHeight > 0 && Number.isFinite(duration) && duration > 0) {
            setDetectedDetails({ width: videoWidth, height: videoHeight, durationSeconds: duration });
          }
        }} />
      {(unavailable || retrying) && <div className="space-y-1 px-3 py-2 text-sm">
        <p role="status">{retrying ? 'Wczytuję film…' : 'Nie udało się otworzyć tego filmu.'}</p>
        {!retrying && (path || activeSource) && <button type="button" onClick={() => void retry()}
          className="font-semibold text-violet-700 underline dark:text-violet-300">Ponów wczytywanie filmu</button>}
      </div>}
      <div className="space-y-2 p-3">
        <p className="line-clamp-2 text-xs text-slate-600 dark:text-zinc-400">{metadata.narrationText || metadata.postText || asset.prompt || 'Zapisany materiał wideo'}</p>
        <div className="flex flex-wrap items-center gap-3">
          {onOpenMontage && metadata.hasMontageBackup && <button type="button" disabled={openingMontage}
            className="text-xs font-semibold text-violet-700 underline disabled:opacity-50 dark:text-violet-300"
            onClick={() => onOpenMontage(asset, name)}>Otwórz montaż tej wersji</button>}
          {archive && <button type="button" disabled={archive.disabled} onClick={archive.change}
            className="text-xs font-semibold text-violet-700 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50 dark:text-violet-300">
            {archive.saving ? 'Zapisuję…' : archive.archived ? 'Przywróć wersję' : 'Archiwizuj wersję'}
          </button>}
          {primary && !primary.selected && <button type="button" disabled={primary.disabled} onClick={primary.select}
            className="text-xs font-semibold text-violet-700 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50 dark:text-violet-300">
            {primary.saving ? 'Zapisuję wybór…' : 'Ustaw jako główną'}
          </button>}
          {!unavailable && !retrying && (metadata.privateVideoPath
            ? <LibraryDownloadButton onDownload={() => onDownload(asset, details)} name="Pobierz MP4"
                className="text-xs font-semibold text-violet-700 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50 dark:text-violet-300" />
            : <a href={asset.result_url ?? undefined} download={metadata.createdBy === 'storyboard-montage' ? storyboardDownloadName(details) : true}
                className="text-xs font-semibold text-violet-700 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 dark:text-violet-300">Pobierz</a>)}
          {!unavailable && !retrying && <button type="button" onClick={() => onUseAsBackground({ ...asset, result_url: activeSource ?? null })}
            className="text-xs font-semibold text-violet-700 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 dark:text-violet-300">Użyj jako tła w Remotion</button>}
        </div>
      </div>
    </li>
  );
}

export function StoryboardLibraryCard({ versions, userId, revealArchived, externalNoteRevision = 0, noteAssignmentRevision, ...actions }: LibraryActions & {
  versions: [VideoLibraryAsset, ...VideoLibraryAsset[]];
  revealArchived?: boolean;
  externalNoteRevision?: number;
  noteAssignmentRevision?: number;
  userId: string;
}) {
  const { metadata } = versions[0];
  const storyboardId = metadata.createdBy === 'storyboard-montage' && metadata.assetKind === 'remotion-export'
    ? metadata.storyboardId : undefined;
  const [primary, setPrimary] = useState<VideoLibraryAsset | null>();
  const [savingId, setSavingId] = useState<string>();
  const [error, setError] = useState('');
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const cardRef = useRef<HTMLElement>(null);
  const saving = useRef(false);
  const [names, setNames] = useState<Record<string, string>>({});
  const [namesError, setNamesError] = useState(false);
  const exportIds = versions.filter(isStoryboardExport).map(asset => asset.id).join(',');
  const [noteCounts, setNoteCounts] = useState<{
    userId: string;
    counts: Partial<Record<string, number>>;
    failed: boolean;
  }>();
  const [noteCountRevision, setNoteCountRevision] = useState(0);
  const [archived, setArchived] = useState<Record<string, boolean>>();
  const [archiveExpanded, setShowArchive] = useState<boolean>();
  const [archiveError, setArchiveError] = useState('');
  const [savingArchiveId, setSavingArchiveId] = useState<string>();
  const archiveBusy = useRef(false);

  useEffect(() => {
    if (!exportIds) return;
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(8000)]);
    const ids = exportIds.split(',');
    void Promise.allSettled(ids.map(id => fetchOpenStoryboardNoteCount(userId, id, signal))).then(results => {
      if (request.signal.aborted) return;
      const counts: Partial<Record<string, number>> = {};
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') counts[ids[index]] = result.value;
      });
      setNoteCounts({ userId, counts, failed: results.some(result => result.status === 'rejected') });
    });
    return () => request.abort();
  }, [exportIds, externalNoteRevision, noteCountRevision, userId]);

  useEffect(() => {
    if (!exportIds) return;
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(8000)]);
    const ids = exportIds.split(',');
    void fetchStoryboardExportArchive(userId, ids, signal).then(values => {
      if (request.signal.aborted) return;
      setArchived(current => ({ ...Object.fromEntries(ids.map(id => [id, Boolean(values[id])])), ...current }));
      setArchiveError('');
    }, () => {
      if (!request.signal.aborted) setArchiveError('Nie udało się wczytać archiwum.');
    });
    return () => request.abort();
  }, [exportIds, userId]);

  async function changeArchive(asset: VideoLibraryAsset, archive: boolean) {
    if (!archived || archiveBusy.current || (archive && asset.id === primary?.id)) return;
    archiveBusy.current = true;
    setSavingArchiveId(asset.id);
    setArchiveError('');
    try {
      await setStoryboardExportArchived(userId, asset.id, archive);
      setArchived(current => ({ ...current, [asset.id]: archive }));
    } catch {
      setArchiveError('Nie udało się zmienić archiwum. Spróbuj ponownie.');
    } finally {
      setSavingArchiveId(undefined);
      archiveBusy.current = false;
    }
  }

  useEffect(() => {
    if (!exportIds) return;
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(8000)]);
    void fetchStoryboardExportNames(userId, exportIds.split(','), signal).then(values => {
      if (request.signal.aborted) return;
      setNames(current => ({ ...values, ...current }));
      setNamesError(false);
    }, () => {
      if (!request.signal.aborted) setNamesError(true);
    });
    return () => request.abort();
  }, [exportIds, userId]);

  async function renameVersion(exportId: string, value: string) {
    const name = await saveStoryboardExportName(userId, exportId, value);
    setNames(current => ({ ...current, [exportId]: name }));
  }

  useEffect(() => {
    if (!storyboardId) return;
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(8000)]);
    void fetchPrimaryStoryboardExport(userId, storyboardId, signal).then(asset => {
      if (!request.signal.aborted) setPrimary(asset);
    }, () => {
      if (request.signal.aborted) return;
      setPrimary(null);
      setError('Nie udało się wczytać wersji głównej.');
    });
    return () => request.abort();
  }, [storyboardId, userId]);

  async function choosePrimary(asset: VideoLibraryAsset) {
    if (!storyboardId || !asset.metadata.privateVideoPath || saving.current || archiveBusy.current || archived?.[asset.id]) return;
    saving.current = true;
    setSavingId(asset.id);
    setError('');
    try {
      await setPrimaryStoryboardExport(userId, storyboardId, asset.id);
      setPrimary(asset);
    } catch {
      setError('Nie udało się zapisać wersji głównej. Spróbuj ponownie.');
    } finally {
      setSavingId(undefined);
      saving.current = false;
    }
  }

  const title = metadata.title?.trim() || (metadata.assetKind === 'veo-storyboard-source'
    ? `Klip Veo · scena ${metadata.sceneNumber ?? '—'}`
    : metadata.assetKind === 'veo-omni-source' ? 'Klip Veo z Gemini Omni'
      : metadata.assetKind === 'veo-post-source' ? 'Klip Veo z generatora postów'
      : metadata.createdBy === 'storyboard-montage' ? 'Zmontowany storyboard' : 'Eksport Remotion');
  const archivePending = Boolean(exportIds && !archived && !archiveError);
  const activeVersions = versions.filter(asset => asset.id === primary?.id ||
    (!archived?.[asset.id] && (!isStoryboardExport(asset) || archived?.[asset.id] === false || Boolean(archiveError))));
  const archivedVersions = versions.filter(asset => archived?.[asset.id] && asset.id !== primary?.id);
  const showArchive = archiveExpanded ?? (revealArchived || archivedVersions.some(asset => asset.searchMatch));
  const playableVersions = activeVersions.filter(asset => asset.result_url && !asset.playbackUnavailable);
  const comparing = comparisonOpen && playableVersions.length > 1;
  const currentNoteCounts = noteCounts?.userId === userId ? noteCounts : undefined;
  const refreshNoteCounts = () => setNoteCountRevision(value => value + 1);
  function renderVersion(asset: VideoLibraryAsset, isArchived = false) {
    const storyboardExport = isStoryboardExport(asset);
    return <LibraryVersion key={asset.id} asset={asset} userId={userId} {...actions} name={names[asset.id]}
      openNoteCount={storyboardExport ? currentNoteCounts?.counts[asset.id] : undefined}
      onRename={storyboardExport ? value => renameVersion(asset.id, value) : undefined}
      archive={storyboardExport && archived && asset.id !== primary?.id ? {
        archived: isArchived,
        disabled: Boolean(savingArchiveId || savingId) || (!isArchived && Boolean(storyboardId) && primary === undefined),
        saving: savingArchiveId === asset.id,
        change: () => void changeArchive(asset, !isArchived),
      } : undefined}
      primary={!isArchived && storyboardId && asset.metadata.privateVideoPath ? {
        selected: primary?.id === asset.id,
        saving: savingId === asset.id,
        disabled: primary === undefined || Boolean(savingId || savingArchiveId),
        select: () => void choosePrimary(asset),
      } : undefined} />;
  }
  return (
    <article ref={cardRef} className={'scroll-mt-24 scroll-mb-24 min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-950' + (comparing ? ' col-span-full' : '')}>
      <h4 className="break-words px-3 pt-3 text-sm font-semibold text-slate-900 dark:text-zinc-100">{title}</h4>
      {primary && <LibraryDownloadButton key={primary.id} disabled={Boolean(savingId)} onDownload={() => actions.onDownload(primary)} name="Pobierz wersję główną"
        className="mx-3 mt-2 rounded-md border border-violet-300 px-3 py-2 text-xs font-semibold text-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 disabled:opacity-50 dark:text-violet-300" />}
      {!archivePending && playableVersions.length > 1 && <button type="button" aria-expanded={comparing} onClick={() => {
          const next = !comparisonOpen;
          setComparisonOpen(next);
          if (next) requestAnimationFrame(() => cardRef.current?.scrollIntoView({ block: 'start', inline: 'nearest' }));
        }}
        className="mx-3 mt-2 rounded-md border border-violet-300 px-3 py-2 text-xs font-semibold text-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 dark:text-violet-300">
        {comparing ? 'Zamknij porównanie' : 'Porównaj wersje'}
      </button>}
      {error && <p role="alert" className="px-3 pt-2 text-xs text-red-700 dark:text-red-300">{error}</p>}
      {namesError && <p role="status" className="px-3 pt-2 text-xs">Nie udało się wczytać nazw wersji.</p>}
      {exportIds && currentNoteCounts?.failed && <p className="px-3 pt-2 text-xs">
        Nie udało się wczytać liczby otwartych notatek.{' '}
        <button type="button" className="underline" onClick={refreshNoteCounts}>Ponów wczytywanie liczników</button>
      </p>}
      {archiveError && <p role="alert" className="px-3 pt-2 text-xs text-red-700 dark:text-red-300">{archiveError}</p>}
      {archivePending && <p role="status" className="px-3 py-2 text-xs">Wczytuję wersje…</p>}
      {!archivePending && (comparing ? <StoryboardVersionComparison key={JSON.stringify([userId, storyboardId])}
        userId={userId} storyboardId={storyboardId} versions={playableVersions} names={names}
        openNoteCounts={currentNoteCounts?.counts ?? {}} onNotesChanged={refreshNoteCounts}
        onOpenMontage={actions.onOpenMontage} openingMontage={actions.openingMontage} noteAssignmentRevision={noteAssignmentRevision} primary={storyboardId ? {
        id: primary?.id,
        savingId,
        disabled: primary === undefined || Boolean(savingId || savingArchiveId),
        choose: asset => void choosePrimary(asset),
      } : undefined} /> : <>
        <ul className="divide-y divide-slate-200 dark:divide-zinc-700">{activeVersions.map(asset => renderVersion(asset))}</ul>
        {archivedVersions.length > 0 && <section aria-label="Archiwum wersji" className="border-t px-3 py-2">
          <button type="button" aria-expanded={showArchive} onClick={() => setShowArchive(!showArchive)}
            className="min-h-10 text-sm font-semibold text-violet-700 underline dark:text-violet-300">
            {showArchive ? 'Ukryj archiwum' : `Pokaż archiwum (${archivedVersions.length})`}
          </button>
          {showArchive && <ul className="divide-y divide-slate-200 dark:divide-zinc-700">{archivedVersions.map(asset => renderVersion(asset, true))}</ul>}
        </section>}
      </>)}
    </article>
  );
}
