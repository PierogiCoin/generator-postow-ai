import { useLayoutEffect, useRef, useState } from 'react';

type PlaybackPosition = { time: number; playing: boolean };
type RenewSource = (signal: AbortSignal) => Promise<string>;

export function useVideoPlayback(source?: string, renewSource?: RenewSource, enabled = true) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const request = useRef<AbortController | null>(null);
  const restore = useRef<PlaybackPosition | null>(null);
  const playing = useRef(false);
  const triedAutomatically = useRef(false);
  const appliedSource = useRef<string | undefined>(undefined);
  const [status, setStatus] = useState<'ready' | 'retrying' | 'failed'>('ready');
  const [activeSource, setActiveSource] = useState(source);

  function rememberPosition(video: HTMLVideoElement) {
    if (!restore.current && (video.readyState >= 1 || video.error)) {
      restore.current = { time: video.currentTime, playing: !video.ended && playing.current };
    }
  }

  useLayoutEffect(() => {
    if (!enabled) return;
    const video = videoRef.current;
    if (!video || appliedSource.current === source) return;
    appliedSource.current = source;
    if (video.getAttribute('src') === (source ?? null)) return;
    rememberPosition(video);
    request.current?.abort();
    request.current = null;
    triedAutomatically.current = false;
    if (source) video.src = source;
    else {
      video.removeAttribute('src');
      video.load();
    }
    setActiveSource(source);
    setStatus('ready');
  }, [enabled, source]);

  useLayoutEffect(() => () => request.current?.abort(), []);

  async function retry(automatic = false) {
    const video = videoRef.current;
    if (!video || request.current) return;
    if (automatic && (!renewSource || triedAutomatically.current)) {
      setStatus('failed');
      return;
    }
    rememberPosition(video);
    triedAutomatically.current = true;
    setStatus('retrying');
    const controller = new AbortController();
    request.current = controller;
    try {
      const next = renewSource ? await renewSource(controller.signal) : activeSource;
      if (controller.signal.aborted) return;
      if (!next) throw new Error('Brak adresu filmu.');
      if (video.getAttribute('src') === next) video.load();
      else video.src = next;
      setActiveSource(next);
    } catch {
      if (!controller.signal.aborted) setStatus('failed');
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  return {
    videoRef, activeSource, status, retry,
    events: {
      onError: () => { if (enabled) void retry(true); },
      onPlay: () => { playing.current = true; },
      onPause: () => {
        const video = videoRef.current;
        if (!video?.error && !restore.current) playing.current = false;
      },
      onLoadedMetadata: () => {
        const video = videoRef.current;
        const saved = restore.current;
        if (!enabled || !video || !saved) return;
        video.currentTime = Math.min(saved.time, video.duration || saved.time);
      },
      onCanPlay: () => {
        if (!enabled || request.current) return;
        const video = videoRef.current;
        const saved = restore.current;
        restore.current = null;
        triedAutomatically.current = false;
        setStatus('ready');
        if (video && saved?.playing && video.paused) {
          void video.play().catch(() => { if (video.paused) playing.current = false; });
        }
      },
    },
  };
}
