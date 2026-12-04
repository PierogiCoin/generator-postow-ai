import React, { useEffect, useId, useState } from 'react';
import { downloadStoryboardMontage, type VideoLibraryAsset } from '@/services/videoLibraryService';
import { formatComparisonTime } from './StoryboardComparisonNotes';
import { readMontageBackup } from './montageBackup';
import { compareStoryboardSnapshots, matchStoryboardNoteMoment, storyboardNoteSceneId, type StoryboardMoment } from './compareStoryboardSnapshots';

export interface SceneComparisonJump { id: number; a: number; b: number; duration?: number; durationA?: number; durationB?: number }
export type SceneReviewRequest = {
  noteId: string; positionMs: number; assignedSceneId?: number | null; moment?: true; restoreLegacy?: true;
} &
  ({ sceneId: number; exportId?: string } | { sceneId?: undefined; exportId: string });
export type RequestedReviewScene = {
  id?: number; jump?: SceneComparisonJump; omittedSide?: 'a' | 'b'; moment?: StoryboardMoment; timeOutsideScene?: boolean;
};

export function StoryboardSourceChanges({
  userId,
  left,
  right,
  ready,
  onJump,
  open: controlledOpen,
  onOpenChange,
  sectionRef,
  leftLabel = 'A',
  rightLabel = 'B',
  activeSceneId,
  onJumpToPlayers,
  onJumpToNotes,
  requestedReview,
  onRequestedScene,
}: {
  userId: string;
  left: VideoLibraryAsset;
  right: VideoLibraryAsset;
  ready: boolean;
  onJump: (jump: SceneComparisonJump) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  sectionRef?: React.RefObject<HTMLElement | null>;
  leftLabel?: string;
  rightLabel?: string;
  activeSceneId?: number;
  onJumpToPlayers?: () => void;
  onJumpToNotes?: () => void;
  requestedReview?: SceneReviewRequest;
  onRequestedScene?: (scene: RequestedReviewScene) => void;
}) {
  const [internalOpen, setInternalOpen] = useState(true);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    if (onOpenChange) onOpenChange(next);
    else setInternalOpen(next);
  };
  const [result, setResult] = useState<Awaited<ReturnType<typeof compareStoryboardSnapshots>>>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const headingId = useId();
  const contentId = useId();
  const missingLeft = !left.metadata.hasMontageBackup;
  const missingRight = !right.metadata.hasMontageBackup;
  const available = !missingLeft && !missingRight;
  const shouldLoad = available && (open || Boolean(requestedReview));
  const missingSides = [missingLeft && leftLabel, missingRight && rightLabel].filter(Boolean) as string[];

  useEffect(() => {
    if (!shouldLoad || result || error) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(90_000)]);
    async function load() {
      const [a, b] = await Promise.all([left, right].map(async asset =>
        readMontageBackup(await downloadStoryboardMontage(userId, asset, signal))));
      if (a.manifest.owner !== userId || b.manifest.owner !== userId) throw new Error('Nieprawidłowy właściciel kopii.');
      const changes = await compareStoryboardSnapshots(a, b, userId, signal);
      if (!controller.signal.aborted) setResult(changes);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [attempt, error, left, result, right, shouldLoad, userId]);

  useEffect(() => {
    if (!requestedReview || !onRequestedScene || !ready) return;
    if (!available || error) { onRequestedScene({ id: requestedReview.sceneId }); return; }
    if (!result) return;
    const side = requestedReview.exportId === right.id ? 'b' : 'a';
    const timings = side === 'b' ? result.positionsB : result.positionsA;
    const timedScene = storyboardNoteSceneId(requestedReview.positionMs, timings);
    const id = requestedReview.sceneId ?? timedScene;
    if (id === undefined) { onRequestedScene({}); return; }
    const a = result.positionsA.get(id);
    const b = result.positionsB.get(id);
    onRequestedScene({
      id,
      jump: a && b ? {
        id, a: a.start, b: b.start,
        duration: a.duration !== undefined && b.duration !== undefined ? Math.min(a.duration, b.duration) : undefined,
        durationA: a.duration, durationB: b.duration,
      } : undefined,
      omittedSide: !result.sceneIdsB.includes(id) ? 'b' : !result.sceneIdsA.includes(id) ? 'a' : undefined,
      timeOutsideScene: Boolean(requestedReview.moment && requestedReview.sceneId && id !== timedScene),
      moment: requestedReview.moment && id === timedScene && a && b
        ? matchStoryboardNoteMoment(requestedReview.positionMs, side, { a, b }, result.clipPairs.get(id))
        : undefined,
    });
  }, [available, error, onRequestedScene, ready, requestedReview, result, right.id]);

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby={headingId}
      className="scroll-mt-24 scroll-mb-24 space-y-2 rounded-lg border border-slate-200 p-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 dark:border-zinc-700"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h5 id={headingId} className="font-semibold text-slate-900 dark:text-zinc-100">
          Co zmieniło się względem źródła?
        </h5>
        <div className="flex flex-wrap items-center gap-2">
          {available && (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={contentId}
              onClick={() => setOpen(!open)}
              className="min-h-8 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              {open ? 'Zwiń listę zmian' : 'Rozwiń listę zmian'}
            </button>
          )}
          {onJumpToPlayers && (
            <button
              type="button"
              onClick={onJumpToPlayers}
              className="min-h-8 rounded-md px-2 py-1 text-xs font-semibold text-violet-700 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 dark:text-violet-300"
            >
              Do odtwarzaczy
            </button>
          )}
          {onJumpToNotes && (
            <button
              type="button"
              onClick={onJumpToNotes}
              className="min-h-8 rounded-md px-2 py-1 text-xs font-semibold text-violet-700 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 dark:text-violet-300"
            >
              Do uwag
            </button>
          )}
        </div>
      </div>

      {!available && (
        <p role="status" className="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-700 dark:bg-zinc-900 dark:text-zinc-300">
          Brak kopii montażu dla wersji: {missingSides.join(' oraz ')}. Lista zmian między scenami wymaga kopii montażu obu wersji — nadal możesz porównywać i odtwarzać oba filmy MP4 oraz korzystać z uwag.
        </p>
      )}

      {available && open && (
        <div id={contentId} className="space-y-2">
          {error ? (
            <div className="space-y-1">
              <p role="alert">Nie udało się odczytać zmian z kopii montażu.</p>
              <button
                type="button"
                className="min-h-8 rounded-md px-2 py-1 text-xs font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600"
                onClick={() => { setError(false); setAttempt(value => value + 1); }}
              >
                Ponów odczyt kopii
              </button>
            </div>
          ) : !result ? (
            <p role="status">Porównuję kopie montażu…</p>
          ) : result.rows.length === 0 && result.globals.length === 0 ? (
            <p>Brak różnic w porównanych ustawieniach.</p>
          ) : (
            <>
              {result.globals.map(change => <p key={change}>{change}</p>)}
              <ul className="divide-y divide-slate-200 dark:divide-zinc-800">
                {result.rows.map(({ id, details, a, b, duration }) => {
                  const active = activeSceneId === id;
                  return (
                    <li
                      key={id}
                      className={`flex flex-wrap items-center justify-between gap-2 py-2 ${active ? 'rounded-md bg-amber-50/70 px-2 dark:bg-amber-950/20' : ''}`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-semibold">
                          Scena {id}
                          {active && (
                            <span className="ml-2 rounded bg-amber-200 px-1.5 py-0.5 text-xs font-semibold text-amber-950 dark:bg-amber-900 dark:text-amber-100">
                              Wybrana scena
                            </span>
                          )}
                        </p>
                        <ul className="list-disc pl-5">{details.map(detail => <li key={detail}>{detail}</li>)}</ul>
                      </div>
                      {a !== undefined && b !== undefined ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="tabular-nums text-xs text-slate-600 dark:text-zinc-400">
                            A {formatComparisonTime(a)} · B {formatComparisonTime(b)}
                          </span>
                          <button
                            type="button"
                            disabled={!ready}
                            aria-pressed={active}
                            onClick={() => onJump({ id, a, b, duration })}
                            className="min-h-9 rounded-md border border-violet-300 bg-white px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 disabled:opacity-50 dark:border-violet-700 dark:bg-zinc-900 dark:text-violet-200 dark:hover:bg-zinc-800"
                          >
                            Przejdź do sceny {id}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-600 dark:text-zinc-400">
                          Brak czasu tej sceny w jednej z wersji.
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
