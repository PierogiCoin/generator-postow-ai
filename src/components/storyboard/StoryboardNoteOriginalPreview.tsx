import React, { useEffect, useRef, useState } from 'react';
import { fetchStoryboardNoteOriginal } from '@/services/videoLibraryService';

export function StoryboardNoteOriginalPreview({ userId, noteId, exportId, positionMs, onClose }: {
  userId: string;
  noteId: string;
  exportId: string;
  positionMs: number;
  onClose: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const [original, setOriginal] = useState<Awaited<ReturnType<typeof fetchStoryboardNoteOriginal>>>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: 'nearest' });
  }, []);

  useEffect(() => {
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(8000)]);
    void fetchStoryboardNoteOriginal(userId, noteId, exportId, signal).then(result => {
      if (!request.signal.aborted) setOriginal(result);
    }, () => {
      if (!request.signal.aborted) setError('Nie udało się wczytać oryginału.');
    });
    return () => request.abort();
  }, [exportId, noteId, retry, userId]);

  return <section ref={panel} tabIndex={-1} aria-label="Oryginalna uwaga" className="space-y-2 rounded-md border p-2">
    <h6 className="font-semibold">Oryginalna uwaga</h6>
    {original === undefined && !error && <p role="status">Wczytuję oryginał…</p>}
    {original === null && <p role="status">Oryginalna uwaga jest niedostępna.</p>}
    {original && <>
      <p className="whitespace-pre-wrap break-words">{original.body}</p>
      {original.url ? <video src={original.url} controls muted playsInline preload="auto" aria-label="Podgląd wersji źródłowej"
        className="max-h-[40vh] w-full rounded-md bg-black object-contain"
        onLoadedMetadata={({ currentTarget }) => {
          const time = positionMs / 1000;
          if (time <= currentTarget.duration) currentTarget.currentTime = time;
          else setError('Znacznik jest poza zakresem filmu źródłowego.');
        }} onError={() => setError('Nie udało się odtworzyć wersji źródłowej.')} />
        : <p role="status">Film źródłowy jest niedostępny.</p>}
    </>}
    {error && <p role="alert" className="text-red-700 dark:text-red-300">{error}</p>}
    <div className="flex flex-wrap gap-3">
      {error && original === undefined && <button type="button" onClick={() => { setError(''); setRetry(value => value + 1); }}
        className="underline">Ponów wczytywanie</button>}
      <button type="button" onClick={onClose} className="underline">Zamknij oryginał</button>
    </div>
  </section>;
}
