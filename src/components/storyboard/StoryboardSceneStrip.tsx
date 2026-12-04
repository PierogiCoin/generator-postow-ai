import React, { useEffect, useState, type RefObject } from 'react';
import type { PlayerRef } from '@remotion/player';
import { POST_VIDEO_FPS as fps } from '../postVideo/postVideoModel';
import type { FilmProps } from './StoryboardFilm';

interface SceneItem {
  id: number;
  omitted: boolean;
  frames?: number;
  issues: string[];
}

interface Props {
  scenes: SceneItem[];
  timeline?: FilmProps['timeline'];
  playerRef: RefObject<PlayerRef | null>;
  disabled: boolean;
  onSelect: (id: number) => void;
  onRestore: (id: number) => void;
  onOpenSettings: (id: number) => void;
}

const seconds = (frames: number) => (frames / fps).toLocaleString('pl-PL', { maximumFractionDigits: 2 }) + ' s';

export function StoryboardSceneStrip({ scenes, timeline, playerRef, disabled, onSelect, onRestore, onOpenSettings }: Props) {
  const [playingSceneId, setPlayingSceneId] = useState<number>();
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !timeline?.length) return;
    const update = (frame: number) => {
      setPlayingSceneId(timeline.find(scene => frame >= scene.from && frame < scene.from + scene.frames)?.id);
    };
    const onFrame = ({ detail }: { detail: { frame: number } }) => update(detail.frame);
    update(player.getCurrentFrame());
    player.addEventListener('frameupdate', onFrame);
    player.addEventListener('seeked', onFrame);
    return () => {
      player.removeEventListener('frameupdate', onFrame);
      player.removeEventListener('seeked', onFrame);
    };
  }, [timeline, playerRef]);

  if (!scenes.length) return null;
  const duration = timeline?.reduce((total, scene) => total + scene.frames, 0) ?? 0;
  return <section aria-label="Pasek scen" className="space-y-2">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <h4 className="font-semibold">Sceny w montażu</h4>
      {duration > 0 && <span className="text-sm tabular-nums">Podgląd · {seconds(duration)}</span>}
    </div>
    <ol className="flex gap-2 overflow-x-auto px-1 pb-2 pt-1">
      {scenes.map(scene => {
        const current = scene.frames !== undefined && scene.id === playingSceneId;
        const highlight = current ? 'border-violet-600 bg-violet-50 dark:border-violet-400 dark:bg-violet-950/40' : 'border-slate-200 dark:border-zinc-700';
        return <li key={scene.id} className={'flex w-40 shrink-0 flex-col gap-2 rounded-lg border p-2 ' + highlight + (scene.omitted ? ' border-dashed' : '')}>
          {scene.omitted
            ? <>
                <span className="text-sm font-semibold">Scena {scene.id}</span>
                <span className="text-xs text-slate-600 dark:text-zinc-300">Pominięta</span>
                <button type="button" disabled={disabled} className="mt-auto self-start text-sm underline disabled:opacity-50"
                  aria-label={'Przywróć scenę ' + scene.id} onClick={() => onRestore(scene.id)}>Przywróć scenę</button>
              </>
            : <>
                <button type="button" disabled={disabled} aria-current={current ? 'time' : undefined}
                  className="space-y-1 rounded text-left disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                  onClick={() => onSelect(scene.id)}>
                  <span className="block text-sm font-semibold">Scena {scene.id}</span>
                  <span className="block text-xs tabular-nums text-slate-600 dark:text-zinc-300">
                    {scene.frames === undefined ? 'Czas po przygotowaniu' : seconds(scene.frames)}
                  </span>
                  {scene.issues.length > 0 && <span className="block text-xs text-amber-800 dark:text-amber-300">{scene.issues.join(' · ')}</span>}
                </button>
                {scene.frames !== undefined && scene.issues.length > 0 && <button type="button" disabled={disabled}
                  className="mt-auto self-start text-xs underline disabled:opacity-50"
                  aria-label={'Popraw scenę ' + scene.id} onClick={() => onOpenSettings(scene.id)}>Popraw scenę</button>}
              </>}
        </li>;
      })}
    </ol>
  </section>;
}
