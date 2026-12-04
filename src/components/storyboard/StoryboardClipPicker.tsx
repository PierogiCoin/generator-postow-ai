import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchVideoLibrary, VEO_LIBRARY_CLIP_KINDS, type VideoLibraryAsset, type VideoLibraryPage } from '@/services/videoLibraryService';

export function StoryboardClipPicker({ owner, currentKey, onChoose, onClose }: {
  owner: string;
  currentKey?: string;
  onChoose: (asset: VideoLibraryAsset) => void;
  onClose: () => void;
}) {
  const [page, setPage] = useState<VideoLibraryPage>({ assets: [], nextCursor: null });
  const [pending, setPending] = useState(true);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async (cursor?: VideoLibraryPage['nextCursor']) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setFailed(false);
    try {
      const next = await fetchVideoLibrary(owner, {
        cursor: cursor ?? undefined, assetKinds: VEO_LIBRARY_CLIP_KINDS,
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
      });
      if (controller.signal.aborted) return;
      setPage(current => cursor ? {
        assets: [...current.assets, ...next.assets.filter(asset => !current.assets.some(row => row.id === asset.id))],
        nextCursor: next.nextCursor,
      } : next);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }, [owner]);

  useEffect(() => {
    let disposed = false;
    queueMicrotask(() => { if (!disposed) void load(); });
    return () => { disposed = true; request.current?.abort(); };
  }, [load]);

  return <section aria-label="Klipy Veo z biblioteki" className="my-2 space-y-2 rounded-lg border p-3">
    {pending && <p role="status">Wczytuję klipy Veo…</p>}
    {failed && <p role="alert">Nie udało się wczytać klipów Veo.</p>}
    {!pending && !failed && !page.assets.length && <p>W bibliotece nie ma klipów Veo.</p>}
    <ul className="space-y-2">
      {page.assets.map(asset => <li key={asset.id} className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm">{asset.metadata.title || asset.prompt || 'Klip Veo'}
          {asset.metadata.assetKind === 'veo-omni-source' && <span className="ms-2 text-xs">Gemini Omni</span>}
          {asset.metadata.assetKind === 'veo-post-source' && <span className="ms-2 text-xs">Generator postów</span>}
        </span>
        <button type="button" disabled={currentKey === asset.id || !asset.result_url || asset.playbackUnavailable}
          className="rounded border px-2 py-1 text-sm disabled:opacity-50" onClick={() => onChoose(asset)}>
          Użyj klipu
        </button>
      </li>)}
    </ul>
    <div className="flex gap-3 text-sm">
      {(failed || page.nextCursor) && <button type="button" disabled={pending} className="underline"
        onClick={() => void load(page.nextCursor)}>{failed ? 'Ponów wczytywanie' : 'Pokaż więcej klipów'}</button>}
      <button type="button" className="underline" onClick={onClose}>Zamknij wybór klipu</button>
    </div>
  </section>;
}
