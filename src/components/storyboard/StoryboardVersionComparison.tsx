import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getPrivateVideoPlaybackUrl, type StoryboardExportNote, type VideoLibraryAsset } from '@/services/videoLibraryService';
import { formatComparisonTime as formatTime, StoryboardComparisonNotes, type ComparisonNoteFilter } from './StoryboardComparisonNotes';
import { StoryboardSourceChanges, type RequestedReviewScene, type SceneComparisonJump, type SceneReviewRequest } from './StoryboardSourceChanges';
import type { StoryboardNoteCopyTarget } from './StoryboardCopyNotes';
import type { OpenStoryboardMontage } from './montageBackup';

const formatDate = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'short', timeStyle: 'medium' });
const minimumLoopLength = 0.1;
const notePreviewPadding = 2;

type ReviewedNote = { noteId?: string; assignedSceneId?: number | null };
type ReviewTarget = ({ kind: 'scene'; scene: SceneComparisonJump; a: number; b: number } & ReviewedNote) |
  { kind: 'note'; id: string; sceneReview?: SceneReviewRequest; keepPosition?: true };
type TailPosition = { side: 'a' | 'b'; seconds: number };

interface ComparisonReview {
  leftId: string;
  rightId: string;
  filter: ComparisonNoteFilter;
  position: number;
  target?: ReviewTarget;
  tail?: TailPosition;
}

function validTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function readReviewTarget(target: ReviewTarget | undefined): ReviewTarget | undefined {
  if (target?.kind === 'note' && typeof target.id === 'string' && target.id) {
    const request = target.sceneReview;
    const validRequest = request?.noteId === target.id && validTime(request.positionMs) &&
      (typeof request.exportId === 'string' || (Number.isSafeInteger(request.sceneId) && Number(request.sceneId) > 0));
    if (target.keepPosition === true) return { kind: 'note', id: target.id, keepPosition: true };
    return { kind: 'note', id: target.id, sceneReview: validRequest ? request : undefined };
  }
  if (target?.kind === 'scene' && target.scene && Number.isSafeInteger(target.scene.id) && target.scene.id > 0 &&
      validTime(target.scene.a) && validTime(target.scene.b) &&
      (target.scene.duration === undefined || (validTime(target.scene.duration) && target.scene.duration > 0)) &&
      (target.scene.durationA === undefined || validTime(target.scene.durationA)) &&
      (target.scene.durationB === undefined || validTime(target.scene.durationB)) &&
      validTime(target.a) && validTime(target.b) &&
      (target.noteId === undefined || typeof target.noteId === 'string')) return target;
}

function readComparisonReview(key: string | undefined): ComparisonReview | undefined {
  if (!key) return undefined;
  try {
    const review: Partial<ComparisonReview> | null = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (
      review && typeof review.leftId === 'string' && typeof review.rightId === 'string' && review.leftId !== review.rightId &&
      (review.filter === 'all' || review.filter === 'a' || review.filter === 'b') &&
      validTime(review.position)
    ) {
      const tail = review.tail;
      return { leftId: review.leftId, rightId: review.rightId, filter: review.filter, position: review.position,
        target: readReviewTarget(review.target),
        tail: tail && (tail.side === 'a' || tail.side === 'b') && validTime(tail.seconds) ? tail : undefined };
    }
  } catch {
    // The comparison also works when browser storage is unavailable.
  }
}

function optionLabel(asset: VideoLibraryAsset, index: number, name?: string) {
  const { videoDetails } = asset.metadata;
  const date = asset.created_at ? Date.parse(asset.created_at) : NaN;
  return [
    name || `Wersja ${index + 1}`,
    videoDetails && `${videoDetails.width} × ${videoDetails.height}`,
    Number.isFinite(date) && formatDate.format(date),
  ].filter(Boolean).join(' · ');
}

type ComparisonUrls = { a: string; b: string };
type PlaybackCheckpoint = { a: number; b: number; resume: boolean; fragmentEnd?: number };
type LinkRecovery = { controller: AbortController; timeout: number; urls?: ComparisonUrls };

function ComparisonPlayer({ left, right, leftLabel, rightLabel, userId, storageKey, initialReview, onNotesChanged, copyTargets, showSourceChanges, openSceneByExport, openingMontage, sceneReview, noteAssignmentRevision }: {
  left: VideoLibraryAsset;
  right: VideoLibraryAsset;
  leftLabel: string;
  rightLabel: string;
  userId: string;
  storageKey?: string;
  initialReview?: ComparisonReview;
  onNotesChanged: () => void;
  copyTargets: StoryboardNoteCopyTarget[];
  showSourceChanges?: boolean;
  openSceneByExport?: React.ComponentProps<typeof StoryboardComparisonNotes>['openSceneByExport'];
  openingMontage?: boolean;
  sceneReview?: SceneReviewRequest;
  noteAssignmentRevision?: number;
}) {
  const leftRef = useRef<HTMLVideoElement>(null);
  const rightRef = useRef<HTMLVideoElement>(null);
  const playersRef = useRef<HTMLDivElement>(null);
  const scenePanelRef = useRef<HTMLDivElement>(null);
  const sharedSliderRef = useRef<HTMLInputElement>(null);
  const changesRef = useRef<HTMLElement>(null);
  const notesRef = useRef<HTMLElement>(null);
  const [changesOpen, setChangesOpen] = useState(true);
  const playback = useRef({ request: 0, running: false });
  const initialTarget: ReviewTarget | undefined = sceneReview
    ? { kind: 'note', id: sceneReview.noteId, sceneReview }
    : initialReview?.target;
  const initialTail = sceneReview ? undefined : initialReview?.tail;
  const initialNoteId = initialTarget?.kind === 'note' && !initialTarget.sceneReview && !initialTarget.keepPosition && !initialTail
    ? initialTarget.id : undefined;
  const [activeNoteId, setActiveNoteId] = useState(initialTarget?.kind === 'scene' ? initialTarget.noteId : initialTarget?.id);
  const [requestedReview, setRequestedReview] = useState(initialTarget?.kind === 'note' && !initialTail ? initialTarget.sceneReview : undefined);
  const [reviewNotice, setReviewNotice] = useState('');
  const reviewNoticeRef = useRef<HTMLParagraphElement>(null);
  const focusAssignedReview = useRef(false);
  const [momentNotice, setMomentNotice] = useState('');
  const momentStatusRef = useRef<HTMLParagraphElement>(null);
  const canMatchMoments = Boolean(left.metadata.hasMontageBackup && right.metadata.hasMontageBackup);
  const review = useRef({
    filter: initialReview?.filter ?? 'all',
    position: initialReview?.position ?? 0,
    target: initialTarget,
    ready: false,
    savedAt: 0,
  });
  const [renewedUrls, setRenewedUrls] = useState<ComparisonUrls>();
  const [linkStatus, setLinkStatus] = useState<'loading' | 'failed'>();
  const recovery = useRef<LinkRecovery | null>(null);
  const checkpoint = useRef<PlaybackCheckpoint | null>(null);
  const lastRenewal = useRef(-Infinity);
  const selectedScene = useRef<SceneComparisonJump | null>(null);
  const [sceneJump, setSceneJump] = useState<SceneComparisonJump | null>(null);
  const [scenePositions, setScenePositions] = useState<{ a: number; b: number }>();
  const [playing, setPlaying] = useState(false);
  const [mediaDurations, setMediaDurations] = useState({ a: 0, b: 0 });
  const duration = Math.min(mediaDurations.a, mediaDurations.b);
  const [time, setTime] = useState(0);
  const tail = useRef<TailPosition | undefined>(initialTail);
  const [tailSide, setTailSide] = useState<'a' | 'b'>();
  const [audio, setAudio] = useState<'a' | 'b' | 'muted'>('a');
  const [error, setError] = useState('');
  const [fragmentEnd, setFragmentEnd] = useState<number>();
  const [loop, setLoop] = useState<{ start: number; end?: number; enabled: boolean }>({ start: 0, enabled: false });
  const loopEnd = Math.min(loop.end ?? duration, duration);
  const canLoop = loopEnd - loop.start >= minimumLoopLength;
  const looping = loop.enabled && canLoop;
  const playbackLooping = looping && fragmentEnd === undefined;

  useEffect(() => {
    if (!momentNotice) return;
    momentStatusRef.current?.scrollIntoView({ block: 'nearest' });
    momentStatusRef.current?.focus({ preventScroll: true });
  }, [momentNotice]);
  useEffect(() => {
    if (!focusAssignedReview.current || (!sceneJump && !reviewNotice)) return;
    focusAssignedReview.current = false;
    const target = sceneJump ? scenePanelRef.current : reviewNoticeRef.current;
    target?.scrollIntoView({ block: 'nearest' });
    target?.focus({ preventScroll: true });
  }, [reviewNotice, sceneJump]);

  const persistReview = useCallback(() => {
    if (!storageKey) return;
    const { filter, position, target } = review.current;
    review.current.savedAt = performance.now();
    try {
      localStorage.setItem(storageKey, JSON.stringify({ leftId: left.id, rightId: right.id, filter, position, target, tail: tail.current }));
    } catch {
      // Browser storage may be blocked or full.
    }
  }, [left.id, right.id, storageKey]);

  const flushPosition = useCallback((first: HTMLVideoElement | null, second: HTMLVideoElement | null) => {
    if (first && second && review.current.ready && !checkpoint.current) {
      const scene = selectedScene.current;
      if (scene) {
        const target = review.current.target;
        review.current.target = { kind: 'scene', scene, a: first.currentTime, b: second.currentTime,
          noteId: target?.kind === 'scene' ? target.noteId : undefined,
          assignedSceneId: target?.kind === 'scene' ? target.assignedSceneId : undefined };
      } else if (!first.seeking && !tail.current) {
        review.current.position = first.currentTime;
      }
    }
    persistReview();
  }, [persistReview]);

  const selectNote = useCallback((id?: string, previousId?: string) => {
    const target = review.current.target;
    if (previousId && (target?.kind === 'note' ? target.id : target?.noteId) !== previousId) return;
    setActiveNoteId(id);
    if (id || target?.kind === 'note') {
      review.current.target = id ? { kind: 'note', id } : undefined;
      persistReview();
    } else if (target?.kind === 'scene' && target.noteId) {
      review.current.target = { ...target, noteId: undefined, assignedSceneId: undefined };
      persistReview();
    }
  }, [persistReview]);

  const moveBoth = useCallback((seconds: number) => {
    const first = leftRef.current;
    const second = rightRef.current;
    if (!first || !second) return;
    if (tail.current) {
      tail.current = undefined;
      setTailSide(undefined);
    }
    if (first.currentTime !== seconds) first.currentTime = seconds;
    if (second.currentTime !== seconds) second.currentTime = seconds;
    setTime(seconds);
    review.current.position = seconds;
    persistReview();
  }, [persistReview]);

  const syncScenePositions = useCallback(() => {
    const first = leftRef.current;
    const second = rightRef.current;
    if (selectedScene.current && first && second) {
      setScenePositions({ a: first.currentTime, b: second.currentTime });
    }
  }, []);

  const pause = useCallback(() => {
    playback.current.request++;
    playback.current.running = false;
    leftRef.current?.pause();
    rightRef.current?.pause();
    syncScenePositions();
    setPlaying(false);
    setFragmentEnd(undefined);
    flushPosition(leftRef.current, rightRef.current);
  }, [flushPosition, syncScenePositions]);

  const clearLinkRecovery = useCallback(() => {
    const current = recovery.current;
    if (!current) return;
    recovery.current = null;
    window.clearTimeout(current.timeout);
    current.controller.abort();
  }, []);

  const finishFragment = useCallback((end: number) => {
    pause();
    moveBoth(end);
  }, [moveBoth, pause]);

  const finishScene = useCallback(() => {
    const scene = selectedScene.current;
    const first = leftRef.current;
    const second = rightRef.current;
    if (!scene?.duration || !first || !second) return;
    pause();
    // Keep the paused frame inside the scene even when a cut follows immediately.
    const end = Math.max(0, scene.duration - 0.001);
    first.currentTime = scene.a + end;
    second.currentTime = scene.b + end;
    syncScenePositions();
    flushPosition(first, second);
  }, [flushPosition, pause, syncScenePositions]);

  const trackScene = useCallback(() => {
    const scene = selectedScene.current;
    const first = leftRef.current;
    const second = rightRef.current;
    if (!scene?.duration || !playback.current.running || !first || !second || first.seeking || second.seeking) return;
    const elapsedA = first.currentTime - scene.a;
    const elapsedB = second.currentTime - scene.b;
    if (Math.max(elapsedA, elapsedB) >= scene.duration) finishScene();
    else {
      if (Math.abs(elapsedA - elapsedB) > 0.12) second.currentTime = scene.b + Math.max(0, elapsedA);
      if (performance.now() - review.current.savedAt >= 1000) flushPosition(first, second);
    }
  }, [finishScene, flushPosition]);

  useLayoutEffect(() => {
    const first = leftRef.current;
    const second = rightRef.current;
    const session = playback.current;
    const savePosition = () => flushPosition(first, second);
    persistReview();
    window.addEventListener('pagehide', savePosition);
    return () => {
      clearLinkRecovery();
      session.request++;
      session.running = false;
      first?.pause();
      second?.pause();
      window.removeEventListener('pagehide', savePosition);
      savePosition();
    };
  }, [clearLinkRecovery, flushPosition, persistReview]);

  useEffect(() => {
    if (!playing || (!sceneJump && !playbackLooping && fragmentEnd === undefined)) return;
    let frame: number;
    function track() {
      if (sceneJump) {
        trackScene();
        frame = requestAnimationFrame(track);
        return;
      }
      const first = leftRef.current;
      const second = rightRef.current;
      if (playback.current.running && first && second && !first.seeking && !second.seeking) {
        const position = Math.max(first.currentTime, second.currentTime);
        if (fragmentEnd !== undefined && position >= fragmentEnd) {
          finishFragment(fragmentEnd);
          return;
        }
        if (playbackLooping && !first.ended && !second.ended && position >= loopEnd) moveBoth(loop.start);
      }
      frame = requestAnimationFrame(track);
    }
    frame = requestAnimationFrame(track);
    return () => cancelAnimationFrame(frame);
  }, [finishFragment, fragmentEnd, loop.start, loopEnd, moveBoth, playbackLooping, playing, sceneJump, trackScene]);

  function measureDuration() {
    if (recovery.current) return;
    const first = leftRef.current?.duration;
    const second = rightRef.current?.duration;
    if (first && second && Number.isFinite(first) && Number.isFinite(second)) {
      const sharedDuration = Math.min(first, second);
      if (!review.current.ready) restoreReview(sharedDuration);
      setMediaDurations({ a: first, b: second });
    }
  }

  function restoreReview(sharedDuration: number) {
    const { target, position } = review.current;
    review.current.ready = true;
    if (target?.kind === 'scene') {
      if (canMatchMoments &&
          applyScene(target.scene, target, target)) return;
      review.current.target = undefined;
    }
    if (tail.current && tail.current.seconds > sharedDuration) {
      moveToTail(tail.current, sharedDuration);
      return;
    }
    moveBoth(Math.min(position, sharedDuration));
  }

  function seek(seconds: number) {
    const first = leftRef.current;
    const second = rightRef.current;
    if (!first || !second || duration <= 0) return;
    const next = Math.min(duration, Math.max(0, seconds));
    if (fragmentEnd !== undefined || next === duration || (playing && looping && (next < loop.start || next >= loopEnd))) pause();
    moveBoth(next);
  }

  async function startBoth(first: HTMLVideoElement, second: HTMLVideoElement) {
    const request = ++playback.current.request;
    playback.current.running = false;
    setError('');
    setPlaying(true);
    try {
      await Promise.all([first.play(), second.play()]);
      if (request === playback.current.request) playback.current.running = true;
    } catch {
      if (request !== playback.current.request) return;
      pause();
      setError('Nie udało się rozpocząć odtwarzania obu wersji.');
    }
  }

  function play(fragment?: { start: number; end: number }) {
    const first = leftRef.current;
    const second = rightRef.current;
    if (!first || !second || duration <= 0) return;
    if (tail.current) moveBoth(duration);
    setFragmentEnd(fragment?.end);
    if (fragment) moveBoth(fragment.start);
    else if (looping && (first.currentTime < loop.start || first.currentTime >= loopEnd)) moveBoth(loop.start);
    else if (first.currentTime >= duration - 0.01) moveBoth(looping ? loop.start : 0);
    else if (second.currentTime !== first.currentTime) second.currentTime = first.currentTime;
    void startBoth(first, second);
  }

  function playScene() {
    const scene = selectedScene.current;
    const first = leftRef.current;
    const second = rightRef.current;
    if (!scene?.duration || !first || !second || duration <= 0) return;
    if (playing) { pause(); return; }
    if (requestedReview?.restoreLegacy) keepReviewPosition();
    first.currentTime = scene.a;
    second.currentTime = scene.b;
    void startBoth(first, second);
  }

  function playNoteFragment(seconds: number) {
    keepReviewPosition();
    void play({ start: Math.max(0, seconds - notePreviewPadding), end: Math.min(duration, seconds + notePreviewPadding) });
  }

  function updateTime() {
    if (selectedScene.current) { trackScene(); return; }
    if (tail.current) return;
    const first = leftRef.current;
    const second = rightRef.current;
    if (!first || !second || duration <= 0 || first.seeking) return;
    if (fragmentEnd !== undefined && playback.current.running && first.currentTime >= fragmentEnd) {
      finishFragment(fragmentEnd);
      return;
    }
    if (playbackLooping && playback.current.running && first.currentTime >= loopEnd) {
      if (!first.ended && !second.ended) moveBoth(loop.start);
      return;
    }
    if (first.currentTime >= duration) {
      seek(duration);
      return;
    }
    setTime(first.currentTime);
    review.current.position = first.currentTime;
    if (playback.current.running && performance.now() - review.current.savedAt >= 1000) persistReview();
    if (playback.current.running && !second.seeking && Math.abs(first.currentTime - second.currentTime) > 0.12) {
      second.currentTime = first.currentTime;
    }
  }

  function waitForVideo() {
    if ((selectedScene.current || (fragmentEnd === undefined && !looping)) && playback.current.running && !leftRef.current?.seeking && !rightRef.current?.seeking) pause();
  }

  function finish() {
    if (selectedScene.current) {
      if (playback.current.running) finishScene();
      return;
    }
    if (fragmentEnd !== undefined) {
      finishFragment(fragmentEnd);
    } else if (playbackLooping && playback.current.running) {
      moveBoth(loop.start);
      void play();
    } else {
      seek(duration);
    }
  }

  function rememberComparison() {
    if (checkpoint.current) return;
    const a = review.current.ready ? leftRef.current?.currentTime ?? review.current.position : review.current.position;
    const b = selectedScene.current || tail.current ? rightRef.current?.currentTime ?? a : a;
    checkpoint.current = { a, b, resume: playing, fragmentEnd };
  }

  function failLinkRecovery() {
    clearLinkRecovery();
    setMediaDurations({ a: 0, b: 0 });
    setLinkStatus('failed');
  }

  async function reloadComparison() {
    const first = leftRef.current;
    const second = rightRef.current;
    if (!first || !second || recovery.current) return;
    rememberComparison();
    pause();
    setMediaDurations({ a: 0, b: 0 });
    setError('');
    setLinkStatus('loading');
    const controller = new AbortController();
    const load: LinkRecovery = { controller, timeout: window.setTimeout(failLinkRecovery, 15_000) };
    recovery.current = load;
    try {
      const source = (asset: VideoLibraryAsset) => asset.metadata.privateVideoPath
        ? getPrivateVideoPlaybackUrl(userId, asset.metadata.privateVideoPath, controller.signal)
        : Promise.resolve(asset.result_url ?? '');
      const [a, b] = await Promise.all([source(left), source(right)]);
      if (controller.signal.aborted) return;
      if (!a || !b) throw new Error('Brak adresu filmu.');
      load.urls = { a, b };
      setRenewedUrls(load.urls);
      if (first.getAttribute('src') === a) first.load();
      if (second.getAttribute('src') === b) second.load();
    } catch {
      if (!controller.signal.aborted) failLinkRecovery();
    }
  }

  function finishLinkRecovery() {
    const urls = recovery.current?.urls;
    const saved = checkpoint.current;
    const first = leftRef.current;
    const second = rightRef.current;
    if (!urls || !saved || !first || !second ||
        first.getAttribute('src') !== urls.a || second.getAttribute('src') !== urls.b ||
        first.readyState < 2 || second.readyState < 2) return;
    clearLinkRecovery();
    checkpoint.current = null;
    const sharedDuration = Math.min(first.duration, second.duration);
    setMediaDurations({ a: first.duration, b: second.duration });
    if (!review.current.ready) {
      restoreReview(sharedDuration);
    } else if (selectedScene.current) {
      first.currentTime = Math.min(saved.a, first.duration);
      second.currentTime = Math.min(saved.b, second.duration);
      syncScenePositions();
      flushPosition(first, second);
    } else if (tail.current) {
      first.currentTime = Math.min(saved.a, first.duration);
      second.currentTime = Math.min(saved.b, second.duration);
    } else {
      moveBoth(Math.min(saved.a, sharedDuration));
    }
    setLinkStatus(undefined);
    if (saved.resume) {
      setFragmentEnd(saved.fragmentEnd);
      void startBoth(first, second);
    }
  }

  function fail() {
    if (recovery.current) {
      if (recovery.current.urls) failLinkRecovery();
      return;
    }
    rememberComparison();
    const now = performance.now();
    if ((left.metadata.privateVideoPath || right.metadata.privateVideoPath) && now - lastRenewal.current > 10_000) {
      lastRenewal.current = now;
      void reloadComparison();
    } else {
      pause();
      failLinkRecovery();
    }
  }

  function applyScene(jump: SceneComparisonJump, position: Pick<SceneComparisonJump, 'a' | 'b'> = jump,
    { noteId, assignedSceneId }: ReviewedNote = {}) {
    const first = leftRef.current;
    const second = rightRef.current;
    if (!first || !second || !Number.isFinite(first.duration) || !Number.isFinite(second.duration) ||
        jump.a >= first.duration || jump.b >= second.duration) return false;
    const length = jump.duration === undefined ? undefined :
      Math.min(jump.duration, first.duration - jump.a, second.duration - jump.b);
    const bounded = { ...jump, duration: length };
    tail.current = undefined;
    setTailSide(undefined);
    selectedScene.current = bounded;
    setSceneJump(bounded);
    const durationA = Math.min(jump.durationA ?? length ?? 0, first.duration - jump.a);
    const durationB = Math.min(jump.durationB ?? length ?? 0, second.duration - jump.b);
    first.currentTime = Math.min(jump.a + Math.max(0, durationA - 0.001), Math.max(jump.a, position.a));
    second.currentTime = Math.min(jump.b + Math.max(0, durationB - 0.001), Math.max(jump.b, position.b));
    review.current.target = { kind: 'scene', scene: bounded, a: position.a, b: position.b, noteId, assignedSceneId };
    syncScenePositions();
    flushPosition(first, second);
    return true;
  }

  function jumpToScene(jump: SceneComparisonJump) {
    if (!duration) return;
    pause();
    if (!applyScene(jump)) return;
    setActiveNoteId(undefined);
    setRequestedReview(undefined);
    focusAssignedReview.current = false;
    setReviewNotice('');
    setMomentNotice('');
    requestAnimationFrame(() => {
      playersRef.current?.scrollIntoView({ block: 'start', inline: 'nearest' });
      scenePanelRef.current?.focus({ preventScroll: true });
    });
  }

  function leaveScene() {
    selectedScene.current = null;
    setSceneJump(null);
    if (review.current.target?.kind === 'scene') review.current.target = undefined;
  }

  function returnToSharedTime() {
    keepReviewPosition();
    pause();
    setMomentNotice('');
    leaveScene();
    if (checkpoint.current) {
      checkpoint.current = { a: review.current.position, b: review.current.position, resume: false };
      persistReview();
      return;
    }
    moveBoth(Math.min(review.current.position, duration));
  }

  function returnToSharedTimeAndFocus() {
    returnToSharedTime();
    requestAnimationFrame(() => {
      sharedSliderRef.current?.scrollIntoView({ block: 'center', inline: 'nearest' });
      sharedSliderRef.current?.focus({ preventScroll: true });
    });
  }

  function moveToNoteTime(positionMs: number, exportId?: string) {
    if (!duration) return;
    const seconds = positionMs / 1000;
    if (seconds <= duration || !exportId) {
      moveBoth(Math.min(seconds, duration));
      return;
    }
    const side = exportId === left.id ? 'a' : 'b';
    moveToTail({ side, seconds }, duration);
  }

  function moveToTail(position: TailPosition, sharedDuration: number) {
    const first = leftRef.current;
    const second = rightRef.current;
    if (!first || !second) return;
    const { seconds, side } = position;
    tail.current = position;
    setTailSide(side);
    first.currentTime = Math.min(seconds, Math.max(0, first.duration - 0.001));
    second.currentTime = Math.min(seconds, Math.max(0, second.duration - 0.001));
    setTime(sharedDuration);
    review.current.position = sharedDuration;
    persistReview();
  }

  function jumpToNote(note: StoryboardExportNote) {
    if (!duration) return;
    pause();
    setRequestedReview(undefined);
    focusAssignedReview.current = false;
    setReviewNotice('');
    setMomentNotice('');
    leaveScene();
    selectNote(note.id);
    moveToNoteTime(note.position_ms, note.export_id);
  }

  function keepReviewPosition() {
    if (requestedReview) {
      setRequestedReview(undefined);
      focusAssignedReview.current = false;
    }
    const target = review.current.target;
    if (target?.kind === 'note' && !target.keepPosition) {
      review.current.target = { kind: 'note', id: target.id, keepPosition: true };
      persistReview();
    }
  }

  function reviewNextNote(note: StoryboardExportNote) {
    const request = { noteId: note.id, positionMs: note.position_ms, exportId: note.export_id,
      sceneId: note.scene_id ?? undefined, assignedSceneId: note.scene_id ?? null };
    pause();
    leaveScene();
    setReviewNotice('');
    setMomentNotice('');
    setActiveNoteId(note.id);
    setRequestedReview(request);
    review.current.target = { kind: 'note', id: note.id, sceneReview: request };
    persistReview();
  }

  function showNoteMoment(note: StoryboardExportNote) {
    pause();
    focusAssignedReview.current = false;
    setMomentNotice('');
    setRequestedReview({ noteId: note.id, positionMs: note.position_ms, exportId: note.export_id,
      sceneId: note.scene_id ?? undefined, assignedSceneId: note.scene_id ?? null, moment: true });
  }

  function syncReviewedNote(notes: StoryboardExportNote[]) {
    const target = review.current.target;
    const noteId = target?.kind === 'scene' ? target.noteId : target?.sceneReview?.noteId;
    if (!target || !noteId || !duration) return;
    const note = notes.find(item => item.id === noteId);
    if (!note) return;
    const assignment = note.scene_id ?? null;
    const previous = target.kind === 'scene' ? target.assignedSceneId : target.sceneReview?.assignedSceneId;
    const sceneId = target.kind === 'scene' ? target.scene.id : target.sceneReview?.sceneId;
    if (previous !== undefined) {
      if (assignment !== previous) reviewNextNote(note);
      return;
    }
    if (assignment !== null && assignment !== sceneId) {
      reviewNextNote(note);
    } else if (target.kind === 'scene' && assignment !== null) {
      review.current.target = { ...target, assignedSceneId: assignment };
      persistReview();
    } else if (target.kind === 'scene' && !requestedReview && canMatchMoments) {
      // A legacy checkpoint can only distinguish an old override from an
      // automatic assignment once the note's export timeline is available.
      setRequestedReview({ noteId, positionMs: note.position_ms, exportId: note.export_id,
        assignedSceneId: null, restoreLegacy: true });
    }
  }

  function openRequestedScene({ id, jump, omittedSide, moment, timeOutsideScene }: RequestedReviewScene) {
    if (!requestedReview) return;
    const { restoreLegacy, ...request } = requestedReview;
    setRequestedReview(undefined);
    if (restoreLegacy) {
      const target = review.current.target;
      if (target?.kind !== 'scene' || target.noteId !== request.noteId || id === undefined) return;
      if (target.scene.id === id) {
        review.current.target = { ...target, assignedSceneId: null };
        persistReview();
        return;
      }
      leaveScene();
      review.current.target = { kind: 'note', id: request.noteId, sceneReview: request };
    }
    pause();
    if (request.moment) {
      if (moment?.kind === 'matched' && jump && applyScene(jump, moment, request)) {
        setActiveNoteId(request.noteId);
        setReviewNotice('');
        setMomentNotice(`Moment uwagi · A ${formatTime(moment.a)} · B ${formatTime(moment.b)}`);
      } else if (timeOutsideScene) {
        setMomentNotice('Czas uwagi wypada poza przypisaną sceną.');
      } else if (moment?.kind === 'trimmed') {
        setMomentNotice('Przycięcie usunęło moment uwagi z drugiej wersji.');
      } else if (moment?.kind === 'replaced') {
        setMomentNotice('Wersje używają różnych klipów. Nie można dopasować momentu uwagi.');
      } else {
        setMomentNotice('Nie można ustalić wspólnego momentu tej uwagi na podstawie kopii montażu.');
      }
      return;
    }
    if (jump && applyScene(jump, jump, request)) return;
    if (omittedSide === 'b') setReviewNotice(`Scena ${id} jest pominięta w nowym eksporcie.`);
    else if (omittedSide === 'a') setReviewNotice(`Scena ${id} jest pominięta w wersji A.`);
    else setReviewNotice(id === undefined ? 'Nie udało się przypisać uwagi do sceny.' :
      `Nie udało się ustalić czasu sceny ${id} w obu wersjach.`);
    moveToNoteTime(request.positionMs, request.exportId);
  }

  function focusSection(el: HTMLElement | null) {
    if (!el) return;
    el.scrollIntoView({ block: 'start', inline: 'nearest' });
    el.focus({ preventScroll: true });
  }

  function focusPlayers() {
    focusSection(playersRef.current);
  }

  function focusChanges() {
    if (!changesOpen) {
      setChangesOpen(true);
      requestAnimationFrame(() => focusSection(changesRef.current));
    } else {
      focusSection(changesRef.current);
    }
  }

  function focusNotes() {
    focusSection(notesRef.current);
  }

  function renderAudioSelect(compact = false) {
    return (
      <label className={compact ? 'text-xs' : 'text-sm'}>
        Dźwięk{' '}
        <select
          name={compact ? 'comparison-audio-scene' : 'comparison-audio'}
          className={
            compact
              ? 'min-h-9 rounded-md border border-slate-300 bg-white px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 dark:border-zinc-700 dark:bg-zinc-900'
              : 'min-h-10 rounded-md border bg-transparent px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600'
          }
          value={audio}
          onChange={event => setAudio(event.target.value as typeof audio)}
        >
          <option value="a">{leftLabel}</option>
          <option value="b">{rightLabel}</option>
          <option value="muted">Wycisz</option>
        </select>
      </label>
    );
  }

  function renderControls(timelineNotes: React.ReactNode) {
    return <div className="space-y-2">
      <label className="block text-sm">
        <span className="flex justify-between gap-2"><span>Wspólny suwak odtwarzania</span><span className="tabular-nums">{formatTime(time)} / {formatTime(duration)}</span></span>
        <input ref={sharedSliderRef} name="sharedTimeline" aria-label="Wspólny suwak odtwarzania" aria-valuetext={formatTime(time)} type="range" min={0} max={duration || 1}
          step="any" value={time} disabled={duration <= 0} onChange={event => { keepReviewPosition(); seek(Number(event.target.value)); }}
          className="w-full accent-violet-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600" />
      </label>
      {timelineNotes}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={duration <= 0} onClick={() => { keepReviewPosition(); if (playing) pause(); else void play(); }}
          className="min-h-10 rounded-lg border px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
          {playing ? 'Wstrzymaj porównanie' : 'Odtwórz obie wersje'}
        </button>
        {renderAudioSelect(false)}
      </div>
      <fieldset className="space-y-2 rounded-lg border p-2 text-sm" disabled={duration <= 0 || fragmentEnd !== undefined}>
        <legend className="px-1 font-semibold">Pętla A/B</legend>
        <label className="flex items-center gap-2"><input name="abLoop" type="checkbox" checked={looping} disabled={!canLoop}
          onChange={event => {
            const enabled = event.target.checked;
            setLoop(current => ({ ...current, enabled }));
            if (enabled && (time < loop.start || time >= loopEnd)) moveBoth(loop.start);
          }} /> Odtwarzaj w pętli</label>
        <p className="tabular-nums">Zakres {formatTime(loop.start)} – {formatTime(loopEnd)}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={loopEnd - time < minimumLoopLength}
            onClick={() => setLoop(current => ({ ...current, start: time }))}
            className="min-h-10 rounded-md border px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">Ustaw początek tutaj</button>
          <button type="button" disabled={time - loop.start < minimumLoopLength}
            onClick={() => setLoop(current => ({ ...current, end: time }))}
            className="min-h-10 rounded-md border px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">Ustaw koniec tutaj</button>
        </div>
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    </div>;
  }

  const portrait = left.metadata.aspectRatio === '9:16' && right.metadata.aspectRatio === '9:16';
  const videoClass = 'max-h-[56vh] w-full rounded-lg bg-black object-contain ' + (portrait ? 'aspect-[9/16]' : 'aspect-video');
  const navButtonClass = 'min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800';
  return <>
    <nav aria-label="Sekcje porównania" className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-zinc-800 dark:bg-zinc-900/60">
      <button type="button" onClick={focusPlayers} className={navButtonClass}>Odtwarzacze</button>
      {showSourceChanges && <button type="button" onClick={focusChanges} className={navButtonClass}>Lista zmian</button>}
      <button type="button" onClick={focusNotes} className={navButtonClass}>Uwagi</button>
    </nav>
    <div ref={playersRef} tabIndex={-1} className="scroll-mt-24 scroll-mb-24 space-y-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-600">
      <div className="grid grid-cols-2 gap-2 sm:gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-semibold text-slate-800 dark:text-zinc-200">
            <span>{leftLabel}</span>
            {sceneJump && <span className="tabular-nums text-amber-800 dark:text-amber-300">Scena {sceneJump.id}: {formatTime(sceneJump.a)}</span>}
          </div>
          <video ref={leftRef} aria-label="Podgląd wersji A" src={renewedUrls?.a ?? left.result_url ?? undefined} muted={audio !== 'a'} playsInline
            preload="auto" className={videoClass} onLoadedMetadata={measureDuration} onCanPlay={finishLinkRecovery} onTimeUpdate={updateTime}
            onEnded={finish} onWaiting={waitForVideo} onError={fail} />
        </div>
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-semibold text-slate-800 dark:text-zinc-200">
            <span>{rightLabel}</span>
            {sceneJump && <span className="tabular-nums text-amber-800 dark:text-amber-300">Scena {sceneJump.id}: {formatTime(sceneJump.b)}</span>}
          </div>
          <video ref={rightRef} aria-label="Podgląd wersji B" src={renewedUrls?.b ?? right.result_url ?? undefined} muted={audio !== 'b'} playsInline
            preload="auto" className={videoClass} onLoadedMetadata={measureDuration} onCanPlay={finishLinkRecovery} onTimeUpdate={trackScene}
            onEnded={finish} onWaiting={waitForVideo} onError={fail} />
        </div>
      </div>
      {linkStatus === 'loading' && <p role="status" className="text-sm">Odnawiam linki do filmów…</p>}
      {reviewNotice && <p ref={reviewNoticeRef} role="status" tabIndex={-1} className="text-sm">{reviewNotice}</p>}
      {momentNotice && <p ref={momentStatusRef} tabIndex={-1} role="status" className="scroll-mt-24 text-sm">{momentNotice}</p>}
      {tailSide && <p role="status" className="text-sm">Uwaga w {tailSide === 'a' ? leftLabel : rightLabel} jest poza wspólnym zakresem. Krótszy film pokazuje ostatnią klatkę.</p>}
      {linkStatus === 'failed' && <div className="space-y-1 text-sm">
        <p role="alert">Nie udało się wczytać jednej z wersji filmu.</p>
        <button type="button" className="underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600" onClick={() => void reloadComparison()}>Ponów wczytywanie porównania</button>
      </div>}
      {sceneJump && (
        <div ref={scenePanelRef} tabIndex={-1} role="region" aria-label={`Osobne czasy dla sceny ${sceneJump.id}`}
          className="scroll-mt-24 scroll-mb-24 space-y-2 rounded-lg border-2 border-amber-400 bg-amber-50 p-3 text-sm text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 dark:border-amber-600 dark:bg-amber-950/40 dark:text-zinc-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">Osobne czasy odtwarzania · Scena {sceneJump.id}</p>
            <span className="tabular-nums text-xs font-semibold">
              {leftLabel}: {formatTime(sceneJump.a)} · {rightLabel}: {formatTime(sceneJump.b)}
            </span>
          </div>
          <p className="text-xs text-slate-700 dark:text-zinc-300">
            Filmy mają teraz osobne czasy dla wybranej sceny — wspólny suwak jest wstrzymany.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={!sceneJump.duration || !duration} onClick={playScene}
              className="min-h-9 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
              {playing ? 'Wstrzymaj scenę' : 'Odtwórz tę scenę w obu wersjach'}
            </button>
            {renderAudioSelect(true)}
            <button type="button" onClick={returnToSharedTimeAndFocus}
              className="min-h-9 rounded-md border border-amber-500 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 dark:border-amber-500 dark:bg-zinc-900 dark:text-amber-100">
              Wróć do wspólnego suwaka
            </button>
            <button type="button" onClick={focusNotes}
              className="min-h-9 rounded-md px-2 py-1 text-xs font-semibold text-violet-700 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 dark:text-violet-300">
              Przejdź do uwag
            </button>
          </div>
          {!sceneJump.duration && <p className="text-xs">Nie udało się ustalić długości sceny w obu wersjach.</p>}
          {error && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{error}</p>}
        </div>
      )}
    </div>
    <StoryboardComparisonNotes
      userId={userId}
      leftId={left.id}
      rightId={right.id}
      leftLabel={leftLabel}
      rightLabel={rightLabel}
      time={time}
      duration={duration}
      mediaDurations={mediaDurations}
      playing={playing}
      initialFilter={initialReview?.filter ?? 'all'}
      initialNoteId={initialNoteId}
      activeNoteId={activeNoteId}
      showActiveNotePreview={Boolean(sceneJump || reviewNotice)}
      canApproveScene={Boolean(sceneJump && duration > 0)}
      onShowNoteMoment={canMatchMoments ? showNoteMoment : undefined}
      onOpenAssignedScene={canMatchMoments ? note => { focusAssignedReview.current = true; reviewNextNote(note); } : undefined}
      noteAssignmentRevision={noteAssignmentRevision}
      findingNoteMoment={Boolean(requestedReview?.moment)}
      onReviewNextNote={showSourceChanges ? reviewNextNote : undefined}
      onActiveNoteChange={selectNote}
      onFilterChange={filter => { review.current.filter = filter; flushPosition(leftRef.current, rightRef.current); }}
      onJump={jumpToNote}
      onNotesLoaded={syncReviewedNote}
      onRestoreNote={note => {
        const target = review.current.target;
        if (target?.kind === 'note' && target.id === note.id && !target.keepPosition) jumpToNote(note);
      }}
      onPause={pause}
      onPlayFragment={playNoteFragment}
      onNotesChanged={onNotesChanged}
      openSceneByExport={openSceneByExport}
      openingMontage={openingMontage}
      copyTargets={copyTargets}
      renderControls={renderControls}
      controlsHidden={Boolean(sceneJump)}
      scenePositions={sceneJump && !linkStatus ? scenePositions : undefined}
      sectionRef={notesRef}
      onReturnToSharedTime={returnToSharedTimeAndFocus}
      betweenControlsAndNotes={showSourceChanges || canMatchMoments ? (
        <div hidden={!showSourceChanges}><StoryboardSourceChanges
          userId={userId}
          left={left}
          right={right}
          ready={duration > 0}
          onJump={jumpToScene}
          open={Boolean(showSourceChanges && changesOpen)}
          onOpenChange={setChangesOpen}
          sectionRef={changesRef}
          leftLabel={leftLabel}
          rightLabel={rightLabel}
          activeSceneId={sceneJump?.id}
          requestedReview={requestedReview}
          onRequestedScene={openRequestedScene}
          onJumpToPlayers={focusPlayers}
          onJumpToNotes={focusNotes}
        /></div>
      ) : undefined}
      navigationActions={
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={focusPlayers}
            className="min-h-8 rounded-md px-2 py-1 text-xs font-semibold text-violet-700 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 dark:text-violet-300">
            Do odtwarzaczy
          </button>
          {showSourceChanges && (
            <button type="button" onClick={focusChanges}
              className="min-h-8 rounded-md px-2 py-1 text-xs font-semibold text-violet-700 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 dark:text-violet-300">
              Do listy zmian
            </button>
          )}
        </div>
      }
    />
  </>;
}

export function StoryboardVersionComparison({ versions, names, primary, userId, storyboardId, reviewStorageKey, showSourceChanges, openNoteCounts, onNotesChanged, onOpenMontage, openingMontage, sceneReview, noteAssignmentRevision }: {
  versions: VideoLibraryAsset[];
  userId: string;
  storyboardId?: string;
  reviewStorageKey?: string;
  showSourceChanges?: boolean;
  names: Record<string, string>;
  openNoteCounts: Readonly<Partial<Record<string, number>>>;
  onNotesChanged: () => void;
  onOpenMontage?: OpenStoryboardMontage;
  openingMontage?: boolean;
  sceneReview?: SceneReviewRequest;
  noteAssignmentRevision?: number;
  primary?: { id?: string; savingId?: string; disabled: boolean; choose: (asset: VideoLibraryAsset) => void };
}) {
  const storageKey = reviewStorageKey ?? (storyboardId ? JSON.stringify(['storyboard-comparison-v1', userId, storyboardId]) : undefined);
  const [selection, setSelection] = useState<Partial<ComparisonReview>>(() => (!sceneReview && readComparisonReview(storageKey)) || {
    leftId: versions[0]?.id, rightId: versions[1]?.id,
  });
  const savedRight = versions.find(asset => asset.id === selection.rightId);
  const left = versions.find(asset => asset.id === selection.leftId) ?? versions.find(asset => asset.id !== savedRight?.id);
  const right = savedRight && savedRight.id !== left?.id ? savedRight : versions.find(asset => asset.id !== left?.id);
  if (!left || !right) return null;
  const { filter, position, target, tail } = selection;
  const initialReview = left.id === selection.leftId && right.id === selection.rightId && filter !== undefined && position !== undefined
    ? { leftId: left.id, rightId: right.id, filter, position, target, tail }
    : undefined;
  const leftIsSource = Boolean(
    showSourceChanges &&
    (right.metadata.sourceVersion?.id === left.id ||
      (left.metadata.sourceVersion?.id !== right.id && versions[0]?.id === left.id))
  );
  const rightIsSource = Boolean(showSourceChanges && left.metadata.sourceVersion?.id === right.id);
  const leftLabel = showSourceChanges ? (leftIsSource ? 'A — źródło' : 'A — poprawka') : 'Wersja A';
  const rightLabel = showSourceChanges ? (rightIsSource ? 'B — źródło' : 'B — poprawka') : 'Wersja B';
  const copyTargets: StoryboardNoteCopyTarget[] = storyboardId ? versions.flatMap((asset, index) => {
    if (asset.metadata.storyboardId !== storyboardId || asset.metadata.assetKind !== 'remotion-export' ||
      asset.metadata.createdBy !== 'storyboard-montage' || asset.user_id !== userId) return [];
    const createdAt = Date.parse(asset.created_at ?? '');
    const sourceIds = [left, right].filter(source =>
      source.id !== asset.id && source.metadata.storyboardId === storyboardId && Date.parse(source.created_at ?? '') < createdAt
    ).map(source => source.id);
    return sourceIds.length ? [{ asset, label: optionLabel(asset, index, names[asset.id]), sourceIds }] : [];
  }) : [];
  if (showSourceChanges && right.metadata.sourceVersion?.id === left.id && left.user_id === userId && right.user_id === userId) {
    copyTargets.push({ asset: right, label: optionLabel(right, 1, names[right.id]), sourceIds: [left.id], linkedSource: left });
  }
  const openSceneByExport: React.ComponentProps<typeof StoryboardComparisonNotes>['openSceneByExport'] = {};
  if (onOpenMontage) {
    for (const asset of [left, right]) {
      if (asset.metadata.hasMontageBackup && asset.user_id === userId) {
        openSceneByExport[asset.id] = note => onOpenMontage(asset, names[asset.id], note);
      }
    }
  }
  return <section aria-label="Porównanie wersji" className="space-y-3 p-1 sm:p-3">
    <div className="grid grid-cols-2 gap-2 sm:gap-4">
      {([
        { side: 'A', label: leftLabel, selected: left, other: right, select: (id: string) => setSelection({ leftId: id, rightId: right.id }) },
        { side: 'B', label: rightLabel, selected: right, other: left, select: (id: string) => setSelection({ leftId: left.id, rightId: id }) },
      ] as const).map(({ side, label, selected, other, select }) => {
        const count = openNoteCounts[selected.id];
        return (
          <div key={side} className="min-w-0 space-y-2 text-sm">
            <label className="block font-semibold text-slate-900 dark:text-zinc-100">{label}
              <select name={`comparison-select-${side.toLowerCase()}`} value={selected.id} onChange={event => select(event.target.value)} className="mt-1 block min-h-10 w-full rounded-md border bg-transparent px-2 font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600">
                {versions.map((asset, index) => <option key={asset.id} value={asset.id} disabled={asset.id === other.id}>{optionLabel(asset, index, names[asset.id])}</option>)}
              </select>
            </label>
            {count !== undefined && <p role="status" aria-label={`Otwarte notatki w wersji ${side}`}>Otwarte notatki: {count}</p>}
            {primary?.id === selected.id && <p role="status" className="font-semibold text-violet-700 dark:text-violet-300">Wersja główna</p>}
            {primary && primary.id !== selected.id && selected.metadata.privateVideoPath && (
              <button type="button" disabled={primary.disabled} onClick={() => primary.choose(selected)}
                className="min-h-10 rounded-md border border-violet-300 px-2 text-sm font-semibold text-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50 dark:text-violet-300">
                {primary.savingId === selected.id ? 'Zapisuję wybór…' : `Ustaw ${side} jako główną`}
              </button>
            )}
          </div>
        );
      })}
    </div>
    <ComparisonPlayer key={JSON.stringify([userId, left.id, right.id])} left={left} right={right} leftLabel={leftLabel} rightLabel={rightLabel} userId={userId}
      storageKey={storageKey} initialReview={initialReview} onNotesChanged={onNotesChanged} copyTargets={copyTargets} showSourceChanges={showSourceChanges}
      openSceneByExport={openSceneByExport} openingMontage={openingMontage} sceneReview={sceneReview}
      noteAssignmentRevision={noteAssignmentRevision} />
  </section>;
}
