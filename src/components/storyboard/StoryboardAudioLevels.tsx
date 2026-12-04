import React, { useEffect, useMemo, useState, type RefObject } from 'react';
import type { PlayerRef } from '@remotion/player';
import type { FilmProps } from './StoryboardFilm';
import { decodeNarration } from './narrationAudio';
import { audioFramePeaks, measureSceneAudio } from './sceneAudioLevels';
import { POST_VIDEO_FPS as fps } from '../postVideo/postVideoModel';

type Track = { source: string; buffer?: AudioBuffer };
const silent = new Float32Array(0);
const warningPeak = 10 ** (-1 / 20);
const meterFloor = -60;
const formatDb = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });

function useTrack(source?: string) {
  const [decoded, setDecoded] = useState<Track>();
  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
    async function measure(url: string) {
      try {
        const response = await fetch(url, { signal });
        if (!response.ok) throw new Error('Audio unavailable');
        const buffer = await decodeNarration(await response.blob(), signal);
        if (!controller.signal.aborted) setDecoded({ source: url, buffer });
      } catch {
        if (!controller.signal.aborted) setDecoded({ source: url });
      }
    }
    void measure(source);
    return () => controller.abort();
  }, [source]);
  return source && decoded?.source === source ? decoded : undefined;
}

function TrackMeter({ label, source, track, peak }: { label: string; source?: string; track?: Track; peak: number }) {
  if (!source || !track?.buffer) {
    const message = !source ? 'Wyciszony lub niedostępny' : track ? 'Pomiar niedostępny' : 'Sprawdzam poziom…';
    return <p className="text-sm"><span className="font-medium">{label}</span> · {message}</p>;
  }
  const db = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
  const value = Number.isFinite(db) ? `${formatDb.format(db)} dBFS` : 'Cisza';
  return <div className="space-y-1 text-sm">
    <div className="flex justify-between gap-2"><span className="font-medium">{label}</span><span className="tabular-nums">{value}</span></div>
    <meter aria-label={`Poziom: ${label}`} aria-valuetext={value} min={meterFloor} max={0} high={-1}
      value={Math.min(0, Math.max(meterFloor, db))} className="block h-2.5 w-full" />
  </div>;
}

export function StoryboardAudioLevels({ timeline, music, playerRef }: Pick<FilmProps, 'timeline' | 'music'> & { playerRef: RefObject<PlayerRef | null> }) {
  const [sceneId, setSceneId] = useState<number>();
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const seek = ({ detail }: { detail: { frame: number } }) => {
      setSceneId(timeline.find(scene => detail.frame >= scene.from && detail.frame < scene.from + scene.frames)?.id);
    };
    seek({ detail: { frame: player.getCurrentFrame() } });
    player.addEventListener('frameupdate', seek);
    player.addEventListener('seeked', seek);
    return () => {
      player.removeEventListener('frameupdate', seek);
      player.removeEventListener('seeked', seek);
    };
  }, [playerRef, timeline]);
  const scene = timeline.find(item => item.id === sceneId) ?? timeline[0];
  const voiceSource = scene?.audio;
  const clipSource = scene?.clipGain ? scene.video : undefined;
  const musicSource = music?.gain ? music.src : undefined;
  const voice = useTrack(voiceSource);
  const clip = useTrack(clipSource);
  const backing = useTrack(musicSource);
  const frames = scene?.frames ?? 0;
  const clipFrames = scene?.videoFrames ?? 0;
  const trimStart = scene?.trim?.start ?? 0;
  const voicePeaks = useMemo(() => voice?.buffer ? audioFramePeaks(voice.buffer, 0, frames) : silent, [voice, frames]);
  const clipPeaks = useMemo(() => clip?.buffer ? audioFramePeaks(clip.buffer, trimStart, clipFrames) : silent, [clip, trimStart, clipFrames]);
  const totalFrames = (timeline.at(-1)?.from ?? 0) + (timeline.at(-1)?.frames ?? 0);
  const backingPeaks = useMemo(() => backing?.buffer
    ? audioFramePeaks(backing.buffer, 0, Math.min(totalFrames, Math.ceil(backing.buffer.duration * fps))) : silent,
  [backing, totalFrames]);
  if (!scene) return null;
  const { voicePeak, clipPeak, musicPeak, mixPeak } = measureSceneAudio(voicePeaks, clipPeaks, frames, scene.voiceGain ?? 1,
    scene.clipGain ?? 0, scene.ending === 'loop', backingPeaks, music?.gain ?? 0, scene.from);
  return <section aria-label="Poziomy dźwięku" className="space-y-2 rounded-lg border p-3">
    <h4 className="text-sm font-semibold">Poziomy dźwięku · scena {scene.id}</h4>
    <p className="text-xs text-slate-600 dark:text-zinc-400">Szczyty w scenie z uwzględnieniem ustawień miksu</p>
    <TrackMeter label="Lektor" source={voiceSource} track={voice} peak={voicePeak} />
    <TrackMeter label="Dźwięk klipu" source={clipSource} track={clip} peak={clipPeak} />
    {music && <TrackMeter label="Podkład muzyczny" source={musicSource} track={backing} peak={musicPeak} />}
    {mixPeak >= warningPeak && <p role="status" className="text-sm font-medium text-amber-800 dark:text-amber-300">
      Ryzyko przesteru miksu. {voicePeak >= warningPeak ? 'Sprawdź poziom nagrania lektora.'
        : musicPeak > 0 ? 'Zmniejsz głośność podkładu lub klipu.' : 'Zmniejsz głośność klipu.'}
    </p>}
  </section>;
}
