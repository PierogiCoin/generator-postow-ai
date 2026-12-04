"use client";

import React, { useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Player } from '@remotion/player';
import type { StoryboardSourceVersion } from '@/shared/storyboardSourceVersion';
import type { Scene } from '@/types';
import { getPrivateVideoPlaybackUrl, hasSavedRemotionExport, MONTAGE_BACKUP_LIMIT, MP4_LIBRARY_LIMIT, saveRemotionExport, storyboardDownloadName, VEO_LIBRARY_CLIP_KINDS, type VideoLibraryAsset } from '@/services/videoLibraryService';
import { legacyExportId } from '../postVideo/postVideoExportStorage';
import { getPostVideoDimensions, POST_VIDEO_FPS as fps, type PostVideoAspectRatio } from '../postVideo/postVideoModel';
import { readRecovery, readyVeoTake, writeRecovery, type ArchivedVeoTake, type VeoAttempt } from './veoRecovery';
import { mediaMetadata, montageTimeline, narrationKey, readRecording, saveRecording, type MontageScene } from './montageTimeline';
import { sceneNarration } from './sceneNarration';
import { CREDIT_COSTS } from '@/shared/config/creditCosts';
import { StoryboardFilm, type FilmProps, type PreviewAudioMode } from './StoryboardFilm';

import { SCENE_SPEECH_MAX_CHARS } from '@/shared/storyboardSpeech';
import { clipAudioGain, clipRange, defaultClipAudio, editNarration, montageDraft, needsSceneVoice, replacementClip, scriptProblem, selectedVideo, videoFromVeoTake, type ClipAudio, type ClipEnding, type ClipRange, type Cut, type Draft } from './montageDraft';
import { emptyMontageHistory, montageHistoryLimit, montageSlot, readMontageRecovery, writeMontageRecovery, type HistoryStep, type MontageHistory } from './montageRecovery';
import { useRecordingAvailability } from './recordingAvailability';
import { applyCaptionStarts, captionBottom, captionMeasure, readCaptionBottom, speechSpans } from './captionTiming';
import { decodeNarration, voiceNormalizationGain } from './narrationAudio';
import { createMontageBackup, montageBackupExtension } from './montageBackup';
import { CaptionTimingEditor } from './CaptionTimingEditor';
import { useMontageExport } from './useMontageExport';
import { matchesMontageExport, montageClipKeys, montageExportChanges, montageExportFingerprint, montageFingerprint } from './montageExportChanges';
import { defaultFraming, readFraming, type SceneFraming } from './sceneFraming';
import { SceneFramingEditor } from './SceneFramingEditor';
import { StoryboardClipPicker } from './StoryboardClipPicker';
import { SceneTrimEditor } from './SceneTrimEditor';
import { StoryboardSceneStrip } from './StoryboardSceneStrip';
import { StoryboardAudioLevels } from './StoryboardAudioLevels';
import { RecordingPlayer } from './RecordingPlayer';
import type { MontageNoteContext } from './montageBackup';
import type { SceneReviewRequest } from './StoryboardSourceChanges';
import { StoryboardMontageNotes } from './StoryboardMontageNotes';
import { mp4RenderOptions, useMp4RenderSupport } from '../postVideo/useMp4RenderSupport';

type PreparedScene = FilmProps['timeline'][number];
type OpenedClip = { key: string; url: string; duration: number; picture: NonNullable<PreparedScene['picture']> };
const previewAudioModes = [
  { value: 'mix', label: 'Miks' },
  { value: 'voice', label: 'Lektor' },
  { value: 'clip', label: 'Dźwięk klipu' },
  { value: 'music', label: 'Muzyka' },
] as const;
type LibrarySaveStatus = 'ready' | 'saving' | 'saved' | 'retry' | 'unverified';
const stopLibraryWait = Symbol('stopLibraryWait');
export type StoryboardExportApproval = { fingerprint: string; speechCredits: number };

const formatDuration = (seconds: number) => seconds.toLocaleString('pl-PL', { maximumFractionDigits: 2 });

export default function StoryboardMontage({ owner, project, projectTitle, scenes, attempts, archivedTakes, ratio, sourceVersion, noteContext, onViewSource, onCompareSource, notesRevision = 0, onLibrarySaved, onNoteAssignmentChanged, onDraftChanged, exportApproval, onAutoExportFinished }: {
  owner: string; project: string; scenes: Scene[]; attempts: Record<number, VeoAttempt | undefined>; ratio: PostVideoAspectRatio;
  projectTitle?: string;
  archivedTakes?: ArchivedVeoTake[];
  sourceVersion?: StoryboardSourceVersion;
  noteContext?: MontageNoteContext;
  onViewSource?: (id: string) => void;
  onCompareSource?: (sourceId: string, revisionId: string, sceneReview: SceneReviewRequest) => void;
  notesRevision?: number;
  onLibrarySaved?: () => void;
  onNoteAssignmentChanged?: () => void;
  onDraftChanged?: () => void;
  exportApproval?: StoryboardExportApproval;
  onAutoExportFinished?: (approval: StoryboardExportApproval) => void;
}) {
  const key = montageSlot(owner, project);
  const [initial] = useState(() => {
    try { return { ...readMontageRecovery(key, scenes, ratio), failed: false }; }
    catch { return { draft: montageDraft(scenes, ratio), history: emptyMontageHistory, failed: true, historyFailed: false }; }
  });
  const [draft, setDraft] = useState(initial.draft);
  const [history, setHistory] = useState(initial.history);
  const historyRef = useRef(initial.history);
  const [historyFailed, setHistoryFailed] = useState(Boolean(initial.historyFailed));
  const inputBatch = useRef<{ target: EventTarget; token: object } | null>(null);
  const [showCaptionGuides, setShowCaptionGuides] = useState(false);
  const [previewAudioMode, setPreviewAudioMode] = useState<PreviewAudioMode>('mix');
  const [selectedSceneId, setSelectedSceneId] = useState(noteContext?.sceneId);
  const [chosenNote, setChosenNote] = useState<{ context?: MontageNoteContext; note?: MontageNoteContext }>();
  const activeNote = chosenNote && chosenNote.context === noteContext ? chosenNote.note : noteContext;
  const [clipPickerScene, setClipPickerScene] = useState<number>();
  const trimPanel = useRef<HTMLDivElement>(null);
  const focusTrimAfterPrepare = useRef<number | undefined>(undefined);
  const [film, setFilm] = useState<FilmProps | null>(null);
  const currentFilm = useRef<FilmProps | null>(null);
  const currentDraft = useRef(draft);
  const preparedScenes = useRef(new Map<number, PreparedScene>());
  const preparedMusic = useRef<{ key: string; src: string } | undefined>(undefined);
  const liveLoads = useRef(new Map<number, AbortController>());
  const lastExport = useMontageExport(key);
  const download = lastExport.download;
  const signedIn = owner !== 'guest' && owner !== 'guest_user_demo';
  const libraryLimitMessage = download && (download.blob.size > MP4_LIBRARY_LIMIT
    ? 'MP4 przekracza limit biblioteki (150 MB). Możesz pobrać gotowy film.'
    : download.montageBackupOverLimit || (download.montageBackup?.size ?? 0) > MONTAGE_BACKUP_LIMIT
      ? 'Kopia montażu przekracza limit biblioteki (150 MB). Możesz pobrać MP4 i osobno pobrać kopię bieżącego montażu.'
      : undefined);
  const attemptSlot = JSON.stringify(['storyboard-library-attempt', owner, project]);
  const savedSlot = JSON.stringify(['storyboard-library-saved', owner, project]);
  const [libraryCheckAttempt, setLibraryCheckAttempt] = useState(0);
  const [librarySave, setLibrarySave] = useState<{
    download: NonNullable<typeof download>;
    exportId?: string;
    status: LibrarySaveStatus;
  }>();
  const libraryState = librarySave?.download === download ? librarySave : undefined;
  const refreshSavedLibrary = useEffectEvent(() => onLibrarySaved?.());

  function checkLibraryAgain() {
    setLibrarySave(undefined);
    setLibraryCheckAttempt(value => value + 1);
  }

  const syncSavedExport = useEffectEvent((event: StorageEvent) => {
    const exportId = libraryState?.exportId ?? download?.exportId;
    if (signedIn && !libraryLimitMessage && event.key === savedSlot && exportId && event.newValue === exportId &&
        libraryState?.status !== 'saved' && libraryState?.status !== 'saving') checkLibraryAgain();
  });
  useEffect(() => {
    function onStorage(event: StorageEvent) { syncSavedExport(event); }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!signedIn || !download || libraryLimitMessage) return;
    const controller = new AbortController();
    async function check() {
      if (!download) return;
      let exportId = download.exportId;
      try {
        exportId ??= await legacyExportId(download.blob, download.key);
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
        const saved = await hasSavedRemotionExport(owner, exportId, signal);
        if (controller.signal.aborted) return;
        let attempted = false;
        try { attempted = readRecovery<string>(attemptSlot) === exportId; }
        catch { /* Save remains available if local storage is unavailable. */ }
        setLibrarySave({ download, exportId, status: saved ? 'saved' : attempted ? 'retry' : 'ready' });
        if (saved && libraryCheckAttempt > 0) refreshSavedLibrary();
      } catch {
        if (!controller.signal.aborted) setLibrarySave({ download, exportId, status: 'unverified' });
      }
    }
    void check();
    return () => controller.abort();
  }, [attemptSlot, download, libraryCheckAttempt, libraryLimitMessage, owner, signedIn]);
  const fullHd = draft.ratio === '9:16' && draft.portraitFullHd === true;
  const exportChanges = useMemo(() => {
    if (!download) return [];
    const clips = montageClipKeys(draft, attempts);
    if (matchesMontageExport(download.fingerprint, draft, clips)) return [];
    return montageExportChanges(download.fingerprint, draft, scenes, clips);
  }, [attempts, download, draft, scenes]);
  const downloadLink = useRef<HTMLAnchorElement>(null);
  const captions = useRef(new Map<number, HTMLTextAreaElement>());
  const scripts = useRef(new Map<number, HTMLTextAreaElement>());
  const sceneCards = useRef(new Map<number, HTMLFieldSetElement>());
  const [error, setError] = useState('');
  const [clipReads, setClipReads] = useState<Partial<Record<number, { key: string; available: boolean }>>>({});
  const [audioReads, setAudioReads] = useState<Partial<Record<number, { key: string; available: boolean }>>>({});
  const inputId = useId();
  const [job, setJob] = useState('');
  const [percent, setPercent] = useState(0);
  const active = useRef<AbortController | null>(null);
  const sources = useRef<string[]>([]);
  const preview = useRef<import('@remotion/player').PlayerRef>(null);
  const seekAfterEdit = useRef<{ frame: number; resume: boolean } | null>(null);
  useLayoutEffect(() => {
    const position = seekAfterEdit.current;
    seekAfterEdit.current = null;
    const player = preview.current;
    if (film?.timeline.length && position && player) {
      if (player.getCurrentFrame() !== position.frame) player.seekTo(position.frame);
      if (position.resume && !player.isPlaying()) player.play();
    }
    const trimTarget = focusTrimAfterPrepare.current;
    focusTrimAfterPrepare.current = undefined;
    const sceneToOpen = trimTarget === undefined ? undefined : film?.timeline.find(scene => scene.id === trimTarget);
    if (sceneToOpen && trimPanel.current) {
      player?.pause();
      player?.seekTo(sceneToOpen.from);
      trimPanel.current.focus();
      trimPanel.current.scrollIntoView({ block: 'nearest' });
    }
    if (film) {
      const inUse = new Set(Array.from(preparedScenes.current.values()).flatMap(scene => [scene.video, scene.audio]));
      sources.current = sources.current.filter(url => {
        if (inUse.has(url)) return true;
        URL.revokeObjectURL(url);
        return false;
      });
    }
  }, [film]);
  const dims = getPostVideoDimensions(draft.ratio);
  const expectsExportAudio = Boolean(draft.music?.volume) || (film ? film.timeline.some(scene => scene.audio || scene.clipGain) :
    draft.cuts.some(cut => !cut.omitted && (needsSceneVoice(cut, draft.voice) || clipAudioGain(cut.clipAudio))));
  const mp4Support = useMp4RenderSupport(fullHd ? 1080 : dims.width, fullHd ? 1920 : dims.height, !expectsExportAudio, !initial.failed);
  const resolutionControl = useRef<HTMLSelectElement>(null);
  const frames = film?.timeline.reduce((total, scene) => total + scene.frames, 0) ?? 0;

  const assets = draft.cuts.map(cut => ({
    cut, video: selectedVideo(cut, attempts[cut.id]),
    audioKey: cut.audio?.key ?? narrationKey(owner, project, cut.id, cut.narrationText),
  }));
  const availability = useRecordingAvailability(assets.filter(({ cut }) => !cut.omitted).flatMap(({ cut, video, audioKey }) => [
    ...(video && !video.url && !video.privateVideoPath ? [video.key] : []), ...(draft.voice && !cut.noVoice ? [audioKey] : []),
  ]));
  const present = availability?.present;
  const rows = assets.map(asset => {
    const { cut, video, audioKey } = asset;
    const lastAudioRead = audioReads[cut.id];
    const hasAudio = lastAudioRead?.key === audioKey ? lastAudioRead.available : present?.has(audioKey);
    const missingAudio = needsSceneVoice(cut, draft.voice) && hasAudio === false;
    const prepared = film?.timeline.find(scene => scene.id === cut.id);
    const captionTooLong = Boolean(prepared && prepared.caption !== cut.caption);
    const lastRead = clipReads[cut.id];
    const checked = lastRead && lastRead.key === video?.key ? lastRead.available : undefined;
    const missingVideo = !video || checked === false ||
      (checked !== true && !video.url && !video.privateVideoPath && present?.has(video.key) === false);
    const hasVideo = !missingVideo && Boolean(checked || video?.url || video?.privateVideoPath || (video && present?.has(video.key)));
    const sourceFrames = video?.durationSeconds ? Math.ceil(video.durationSeconds * fps) : undefined;
    const shortened = sourceFrames && cut.trim && cut.trim.sourceKey === video?.key && cut.trim.end > sourceFrames
      ? { requested: cut.trim, applied: clipRange(cut.trim, sourceFrames) } : undefined;
    const problem = cut.noVoice ? '' : cut.audio
      ? (hasAudio === false ? 'Wybierz ponownie plik lektora lub przełącz na głos z tekstu.' : '')
      : scriptProblem(cut.narrationText);
    const take = readyVeoTake(attempts[cut.id]);
    const previousTake = attempts[cut.id]?.previousTake;
    const savedTakes = archivedTakes?.filter(item => item.sceneNumber === cut.id &&
      item.privateVideoPath !== video?.privateVideoPath && item.privateVideoPath !== take?.video.privateVideoPath &&
      item.privateVideoPath !== previousTake?.video.privateVideoPath);
    return { ...asset, missingVideo, hasVideo, shortened, hasAudio, missingAudio, captionTooLong, problem,
      needsSpeech: !cut.noVoice && hasAudio === false && !cut.audio && !problem,
      currentTake: take?.key === attempts[cut.id]?.key && take?.key !== video?.key ? take : undefined,
      previousTake: previousTake?.key !== video?.key ? previousTake : undefined, savedTakes };
  });
  const includedRows = rows.filter(({ cut }) => !cut.omitted);
  const pending = draft.voice ? includedRows.filter(row => row.needsSpeech) : [];
  const invalid = includedRows.filter(row => row.problem);
  const clipGaps = includedRows.filter(row => row.missingVideo).map(row => row.cut.id);
  const cost = CREDIT_COSTS.generateSpeech;
  const canNarrateAndExport = signedIn && Boolean(present) && draft.voice && pending.length > 0 && !invalid.length &&
    includedRows.every(({ cut, hasVideo, hasAudio, needsSpeech, captionTooLong }) => hasVideo && !captionTooLong &&
      (!needsSceneVoice(cut, draft.voice) || hasAudio || needsSpeech));

  async function generateNarrations(cuts: Cut[], repair = false) {
    if ((!repair && !present) || !cuts.length ||
        cuts.some(cut => cut.omitted || cut.noVoice || (!repair && cut.audio) || scriptProblem(cut.narrationText))) return;
    await run('Generowanie lektora', signal => writeNarrations(cuts, signal, repair));
  }

  async function writeNarrations(cuts: Cut[], signal: AbortSignal, repair = false, refresh = true) {
    for (const cut of cuts) {
      signal.throwIfAborted();
      setJob(`Generowanie lektora · scena ${cut.id}`);
      try {
        const generated = narrationKey(owner, project, cut.id, cut.narrationText);
        const checked = audioReads[cut.id];
        const validateCached = repair || (checked?.key === generated && !checked.available);
        await sceneNarration(owner, project, cut.id, cut.narrationText, validateCached ? signal : undefined);
        signal.throwIfAborted();
        setAudioReads(current => ({ ...current, [cut.id]: { key: generated, available: true } }));
        if (repair && cut.audio) await commitMediaEdit(cut.id, { audio: undefined }, { label: 'wybór nagrania', scene: cut.id }, signal);
        else if (refresh && currentFilm.current) void refreshLiveScene(cut.id);
      } catch (cause) {
        signal.throwIfAborted();
        throw new Error(`Scena ${cut.id}: ${cause instanceof Error ? cause.message : 'Nie udało się wygenerować nagrania.'}`, { cause });
      }
    }
  }

  const stopLiveLoads = useCallback(() => {
    for (const load of liveLoads.current.values()) load.abort();
    liveLoads.current.clear();
  }, []);

  const release = useCallback(() => {
    stopLiveLoads();
    preparedScenes.current.clear();
    if (preparedMusic.current) URL.revokeObjectURL(preparedMusic.current.src);
    preparedMusic.current = undefined;
    for (const url of sources.current) URL.revokeObjectURL(url);
    sources.current = [];
  }, [stopLiveLoads]);
  useEffect(() => () => { active.current?.abort(); release(); }, [release]);

  function showFilm(next: Pick<FilmProps, 'timeline'> | null) {
    const music = currentDraft.current.music;
    const prepared = preparedMusic.current;
    const props = next && { ...next, music: music && prepared?.key === music.key
      ? { src: prepared.src, gain: music.volume / 100 } : undefined };
    currentFilm.current = props;
    setFilm(props);
  }

  function commitDraft(next: Draft, step?: HistoryStep, restoredHistory?: MontageHistory) {
    const { undo, redo } = historyRef.current;
    let nextHistory = restoredHistory ?? historyRef.current;
    if (step && montageFingerprint(next) !== montageFingerprint(currentDraft.current) &&
      (!step.batch || undo.at(-1)?.batch !== step.batch || redo.length > 0)) {
      nextHistory = { undo: [...undo.slice(1 - montageHistoryLimit), { ...step, draft: currentDraft.current }], redo: [] };
    }
    writeMontageRecovery(key, next, nextHistory);
    if (nextHistory !== historyRef.current) {
      historyRef.current = nextHistory;
      setHistory(nextHistory);
      setHistoryFailed(false);
    }
    currentDraft.current = next;
    setDraft(next);
    onDraftChanged?.();
  }

  function batchFor(target: EventTarget) {
    if (inputBatch.current?.target !== target) inputBatch.current = { target, token: {} };
    return inputBatch.current.token;
  }

  function endInputBatch() { inputBatch.current = null; }
  useEffect(() => {
    window.addEventListener('pointerup', endInputBatch);
    window.addEventListener('pointercancel', endInputBatch);
    window.addEventListener('blur', endInputBatch);
    return () => {
      window.removeEventListener('pointerup', endInputBatch);
      window.removeEventListener('pointercancel', endInputBatch);
      window.removeEventListener('blur', endInputBatch);
    };
  }, []);
  const rangeHistoryEvents = {
    onPointerDown: (event: React.PointerEvent<HTMLInputElement>) => { inputBatch.current = { target: event.currentTarget, token: {} }; },
    onKeyUp: endInputBatch,
    onBlur: endInputBatch,
  };

  function change(next: Draft, step?: HistoryStep, restoredHistory?: MontageHistory) {
    commitDraft(next, step, restoredHistory);
    seekAfterEdit.current = null;
    showFilm(null);
    setError('');
    release();
  }
  function edit(next: Draft, step?: HistoryStep, restoredHistory?: MontageHistory) {
    try { change(next, step, restoredHistory); return true; }
    catch { setError('Nie udało się zapisać zmian montażu w tej przeglądarce.'); return false; }
  }
  function replaceCut(id: number, values: Partial<Cut>) {
    return { ...draft, cuts: draft.cuts.map(cut => cut.id === id ? { ...cut, ...values } : cut) };
  }
  function updateClipAudio(cut: Cut, values: Partial<ClipAudio>, batch?: object) {
    if (active.current) return;
    const clipAudio = { ...(cut.clipAudio ?? defaultClipAudio), ...values };
    const next = replaceCut(cut.id, { clipAudio });
    const prepared = preparedScenes.current.get(cut.id);
    try { commitDraft(next, { label: 'miks dźwięku', scene: cut.id, batch }); }
    catch { setError('Nie udało się zapisać głośności klipu.'); return; }
    setError('');
    if (prepared) {
      preparedScenes.current.set(cut.id, { ...prepared, clipGain: clipAudioGain(clipAudio) });
      publishLivePreview(next);
    }
  }

  function moveCut(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (active.current || target < 0 || target >= draft.cuts.length) return;
    const cuts = [...draft.cuts];
    [cuts[index], cuts[target]] = [cuts[target], cuts[index]];
    editLive({ ...draft, cuts }, undefined, { label: 'przesunięcie', scene: draft.cuts[index].id });
  }

  function setSceneOmitted(cut: Cut, omitted: Cut['omitted']) {
    if (cut.omitted !== omitted) editLive(replaceCut(cut.id, { omitted }), cut.id,
      { label: omitted ? 'pominięcie' : 'przywrócenie', scene: cut.id });
  }

  async function run(label: string, work: (signal: AbortSignal) => Promise<void>) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setJob(label); setError(''); setPercent(0);
    try { await work(controller.signal); }
    catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Operacja montażu nie powiodła się.');
    } finally {
      if (active.current === controller) { active.current = null; setJob(''); }
    }
  }

  async function downloadBackup() {
    await run('Przygotowanie kopii montażu', async signal => {
      const file = await createMontageBackup({
        owner, project: { id: project, topic: projectTitle ?? '', scenes, sourceVersion, archivedTakes },
        draft: currentDraft.current, history: historyRef.current, attempts, signal,
      });
      signal.throwIfAborted();
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'montaz-storyboardu' + montageBackupExtension;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    });
  }

  async function commitMediaEdit(id: number, values: Partial<Cut>, step: HistoryStep, signal: AbortSignal, openedClip?: OpenedClip) {
    const next = replaceCut(id, values);
    if (!currentFilm.current) { change(next, step); return; }
    commitDraft(next, step);
    await refreshLiveScene(id, signal, openedClip);
    if (signal.aborted && preparedScenes.current.delete(id)) publishLivePreview(currentDraft.current);
  }

  async function upload(cut: Cut, kind: 'video' | 'audio', input: File) {
    await run('Zapis pliku', async signal => {
      const url = URL.createObjectURL(input);
      const metadata = await mediaMetadata(url, kind, signal).finally(() => URL.revokeObjectURL(url));
      const assetKey = JSON.stringify([key, cut.id, kind, crypto.randomUUID()]);
      await saveRecording(assetKey, input);
      signal.throwIfAborted();
      const recording = { key: assetKey, name: input.name };
      const values = kind === 'video' ? replacementClip(cut, selectedVideo(cut, attempts[cut.id]), recording, metadata.duration)
        : { audio: recording };
      await commitMediaEdit(cut.id, values, { label: kind === 'video' ? 'wybór klipu' : 'wybór nagrania', scene: cut.id }, signal);
    });
  }

  async function uploadMusic(input: File) {
    await run('Zapisywanie podkładu muzycznego', async signal => {
      const src = URL.createObjectURL(input);
      try {
        await mediaMetadata(src, 'audio', signal);
        const assetKey = JSON.stringify([key, 'music', crypto.randomUUID()]);
        await saveRecording(assetKey, input);
        signal.throwIfAborted();
        const current = currentDraft.current;
        const music = { key: assetKey, name: input.name, volume: current.music?.volume ?? 15 };
        commitDraft({ ...current, music }, { label: 'podkład muzyczny' });
        if (preparedMusic.current) URL.revokeObjectURL(preparedMusic.current.src);
        preparedMusic.current = { key: assetKey, src };
        if (currentFilm.current) publishLivePreview(currentDraft.current);
      } finally {
        if (preparedMusic.current?.src !== src) URL.revokeObjectURL(src);
      }
    });
  }

  async function replaceRemoteClip(cut: Cut, video: NonNullable<Cut['video']>) {
    await run(`Odczyt klipu · scena ${cut.id}`, async signal => {
      const url = video.privateVideoPath ? await getPrivateVideoPlaybackUrl(owner, video.privateVideoPath, signal) : video.url;
      if (!url) throw new Error('Nie można odczytać wybranego klipu.');
      const { duration, picture } = await mediaMetadata(url, 'video', signal);
      signal.throwIfAborted();
      await commitMediaEdit(cut.id, replacementClip(cut, selectedVideo(cut, attempts[cut.id]), video, duration),
        { label: 'wybór klipu', scene: cut.id }, signal, { key: video.key, url, duration, picture });
      setClipPickerScene(undefined);
    });
  }

  async function replaceFromLibrary(cut: Cut, asset: VideoLibraryAsset) {
    if (asset.user_id !== owner || !VEO_LIBRARY_CLIP_KINDS.some(kind => kind === asset.metadata.assetKind)) return;
    const path = asset.metadata.privateVideoPath;
    await replaceRemoteClip(cut, { key: asset.id, name: asset.metadata.title || asset.prompt || 'Klip Veo',
      ...(path ? { privateVideoPath: path } : { url: asset.result_url ?? undefined }) });
  }

  async function readSceneVideo(cut: Cut, urls: string[], signal: AbortSignal, prepared?: PreparedScene, openedClip?: OpenedClip) {
    const source = selectedVideo(cut, attempts[cut.id]);
    if (!source) throw new Error(`Scena ${cut.id}: wygeneruj klip lub wybierz plik wideo.`);
    const cached = prepared?.sourceKey === source.key ? prepared : undefined;
    try {
      if (openedClip?.key === source.key) {
        signal.throwIfAborted();
        setClipReads(current => ({ ...current, [cut.id]: { key: source.key, available: true } }));
        return { source, video: openedClip.url, videoSeconds: openedClip.duration, picture: openedClip.picture, cached };
      }
      const videoFile = !cached && !source.url && !source.privateVideoPath ? await readRecording(source.key) : undefined;
      signal.throwIfAborted();
      const localVideo = videoFile ? URL.createObjectURL(videoFile) : undefined;
      if (localVideo) urls.push(localVideo);
      const video = source.privateVideoPath
        ? await getPrivateVideoPlaybackUrl(owner, source.privateVideoPath, signal)
        : cached?.video ?? source.url ?? localVideo;
      if (!video) throw new Error('Plik jest niedostępny.');
      const { duration: videoSeconds, picture } = cached?.picture
        ? { duration: cached.sourceVideoSeconds, picture: cached.picture }
        : await mediaMetadata(video, 'video', signal);
      setClipReads(current => ({ ...current, [cut.id]: { key: source.key, available: true } }));
      return { source, video, videoSeconds, picture, cached };
    } catch (cause) {
      signal.throwIfAborted();
      setClipReads(current => ({ ...current, [cut.id]: { key: source.key, available: false } }));
      throw new Error(`Scena ${cut.id}: nie udało się odczytać klipu.`, { cause });
    }
  }

  async function retrySceneVideo(cut: Cut) {
    await run(`Odczyt klipu · scena ${cut.id}`, async signal => {
      if (currentFilm.current) { await refreshLiveScene(cut.id, signal); return; }
      const urls: string[] = [];
      try { await readSceneVideo(cut, urls, signal); }
      finally { for (const url of urls) URL.revokeObjectURL(url); }
    });
  }

  async function readSceneNarration(cut: Cut, audioKey: string, signal: AbortSignal, urls: string[]) {
    const recording = await readRecording(audioKey);
    signal.throwIfAborted();
    if (!recording) throw new Error('Brak pliku lektora.');
    const url = URL.createObjectURL(recording);
    urls.push(url);
    const { duration } = await mediaMetadata(url, 'audio', signal);
    setAudioReads(current => ({ ...current, [cut.id]: { key: audioKey, available: true } }));
    return { recording, url, duration };
  }

  async function retryNarration(cut: Cut, audioKey: string) {
    await run(`Odczyt lektora · scena ${cut.id}`, async signal => {
      if (currentFilm.current?.timeline.some(scene => scene.id === cut.id)) {
        await refreshLiveScene(cut.id, signal);
        return;
      }
      const urls: string[] = [];
      try { await readSceneNarration(cut, audioKey, signal, urls); }
      catch (cause) {
        signal.throwIfAborted();
        setAudioReads(current => ({ ...current, [cut.id]: { key: audioKey, available: false } }));
        throw new Error(`Scena ${cut.id}: nie udało się odczytać nagrania lektora.`, { cause });
      } finally { for (const url of urls) URL.revokeObjectURL(url); }
    });
  }

  async function loadScene(cut: Cut, settings: Draft, urls: string[], signal: AbortSignal, prepared?: PreparedScene, openedClip?: OpenedClip) {
    const { source, video, videoSeconds, picture, cached } = await readSceneVideo(cut, urls, signal, prepared, openedClip);

    const audioKey = cut.audio?.key ?? narrationKey(owner, project, cut.id, cut.narrationText);
    const wantedAudio = needsSceneVoice(cut, settings.voice);
    const reuseAudio = wantedAudio && cached?.audio && cached.timingAsset === audioKey;
    let audio = reuseAudio ? cached?.audio : undefined;
    let audioSeconds = reuseAudio ? cached?.audioSeconds : undefined;
    let voiceGain = reuseAudio ? cached?.voiceGain : undefined;
    let speech = reuseAudio ? cached?.speech : undefined;
    if (wantedAudio && !reuseAudio) {
      try {
        const { recording, url, duration } = await readSceneNarration(cut, audioKey, signal, urls);
        audioSeconds = duration;
        audio = url;
        const decoded = await decodeNarration(recording, signal);
        speech = decoded ? speechSpans(decoded) : undefined;
        voiceGain = decoded && settings.normalizeVoice ? voiceNormalizationGain(decoded) : undefined;
      } catch {
        signal.throwIfAborted();
        setAudioReads(current => ({ ...current, [cut.id]: { key: audioKey, available: false } }));
        audio = undefined;
        audioSeconds = undefined;
      }
    }

    const trim = cut.trim?.sourceKey === source.key ? cut.trim : undefined;
    const clip: MontageScene = {
      id: cut.id, video, sourceKey: source.key, trim, audio, videoSeconds, audioSeconds, picture, voiceGain,
      clipGain: clipAudioGain(cut.clipAudio),
      framing: readFraming(cut.framing?.[settings.ratio]), ending: cut.ending, caption: cut.caption,
      timingAsset: audio ? audioKey : source.key, timing: cut.captionTiming, speech,
    };
    return { clip, cut: { ...cut, video: source, trim } };
  }

  async function prepareFilm(settings: Draft, signal: AbortSignal) {
    stopLiveLoads();
    const urls: string[] = [];
    const cuts: Cut[] = [];
    const prepared: PreparedScene[] = [];
    let music: { key: string; src: string } | undefined;
    try {
      if (settings.music) {
        const recording = await readRecording(settings.music.key);
        signal.throwIfAborted();
        if (!recording) throw new Error('Brak pliku podkładu. Wybierz go ponownie lub usuń podkład.');
        music = { key: settings.music.key, src: URL.createObjectURL(recording) };
        try { await mediaMetadata(music.src, 'audio', signal); }
        catch (cause) {
          signal.throwIfAborted();
          throw new Error('Nie udało się odczytać podkładu. Wybierz inny plik lub usuń podkład.', { cause });
        }
      }
      for (const cut of settings.cuts) {
        if (cut.omitted) {
          cuts.push(cut);
          continue;
        }
        const sceneUrls: string[] = [];
        try {
          const loaded = await loadScene(cut, settings, sceneUrls, signal);
          prepared.push(prepareLiveClip(loaded.clip));
          cuts.push(loaded.cut);
          urls.push(...sceneUrls.splice(0));
        } catch {
          signal.throwIfAborted();
          cuts.push(cut);
        } finally {
          for (const url of sceneUrls) URL.revokeObjectURL(url);
        }
      }
      signal.throwIfAborted();
      const preparedDraft = { ...settings, cuts };
      commitDraft(preparedDraft);
      release();
      preparedMusic.current = music;
      sources.current = urls.splice(0);
      for (const scene of prepared) preparedScenes.current.set(scene.id, scene);
      return { timeline: publishLivePreview(preparedDraft), settings: preparedDraft };
    } finally {
      if (music && music !== preparedMusic.current) URL.revokeObjectURL(music.src);
      for (const url of urls) URL.revokeObjectURL(url);
    }
  }

  async function prepare() {
    if (!includedRows.length) return;
    await run('Przygotowanie podglądu', async signal => {
      await prepareFilm(currentDraft.current, signal);
    });
  }

  function publishLivePreview(settings: Draft) {
    const player = preview.current;
    const previous = currentFilm.current?.timeline ?? [];
    const queued = seekAfterEdit.current;
    const frame = queued?.frame ?? player?.getCurrentFrame() ?? 0;
    const previousIndex = previous.findIndex(scene => frame >= scene.from && frame < scene.from + scene.frames);
    const viewed = previous[previousIndex];
    let from = 0;
    const timeline: PreparedScene[] = [];
    for (const cut of settings.cuts) {
      const scene = preparedScenes.current.get(cut.id);
      if (cut.omitted || !scene) continue;
      timeline.push({ ...scene, from });
      from += scene.frames;
    }
    const positions = new Map(timeline.map(scene => [scene.id, scene]));
    const kept = viewed && positions.get(viewed.id);
    const next = kept ?? previous.slice(previousIndex + 1).map(scene => positions.get(scene.id)).find(Boolean)
      ?? previous.slice(0, Math.max(0, previousIndex)).reverse().map(scene => positions.get(scene.id)).find(Boolean)
      ?? timeline[0];
    seekAfterEdit.current = next ? {
      frame: kept && viewed ? kept.from + Math.min(frame - viewed.from, kept.frames - 1) : next.from,
      resume: queued?.resume ?? player?.isPlaying() ?? false,
    } : null;
    showFilm({ timeline });
    return timeline;
  }

  function prepareLiveClip(clip: MontageScene) {
    const measure = captionMeasure();
    try { return montageTimeline([clip], measure)[0]; }
    catch {
      // An unfinished caption can temporarily exceed the available frames while typing.
      return montageTimeline([{ ...clip, caption: '' }], measure)[0];
    }
  }

  async function refreshLiveScene(id: number, retrySignal?: AbortSignal, openedClip?: OpenedClip) {
    liveLoads.current.get(id)?.abort();
    const settings = currentDraft.current;
    const cut = settings.cuts.find(item => item.id === id);
    if (!cut || cut.omitted) return;
    const controller = new AbortController();
    liveLoads.current.set(id, controller);
    const signal = retrySignal ? AbortSignal.any([controller.signal, retrySignal]) : controller.signal;
    const urls: string[] = [];
    try {
      const cached = retrySignal ? undefined : preparedScenes.current.get(id);
      const { clip, cut: loadedCut } = await loadScene(cut, settings, urls, signal, cached, openedClip);
      const latest = currentDraft.current;
      const latestCut = latest.cuts.find(item => item.id === id);
      if (signal.aborted || !latestCut || latestCut.omitted) return;
      // Framing, trimming and caption timing can change while the recording is loading.
      const video = loadedCut.video?.key === latestCut.video?.key && loadedCut.video?.url === latestCut.video?.url
        ? latestCut.video : loadedCut.video;
      const trim = latestCut.trim?.sourceKey === video?.key ? latestCut.trim : undefined;
      const updated = prepareLiveClip({
        ...clip, trim, caption: latestCut.caption, timing: latestCut.captionTiming,
        ending: latestCut.ending, framing: readFraming(latestCut.framing?.[latest.ratio]), clipGain: clipAudioGain(latestCut.clipAudio),
      });
      if (video !== latestCut.video || trim !== latestCut.trim) {
        const next = { ...latest, cuts: latest.cuts.map(item => item.id === id ? { ...item, video, trim } : item) };
        commitDraft(next);
      }
      preparedScenes.current.set(id, updated);
      sources.current.push(...urls.splice(0));
      publishLivePreview(currentDraft.current);
    } catch (cause) {
      if (!signal.aborted) {
        if (preparedScenes.current.delete(id)) publishLivePreview(currentDraft.current);
        setError(cause instanceof Error ? cause.message : `Nie udało się odświeżyć sceny ${id}.`);
      }
    } finally {
      if (liveLoads.current.get(id) === controller) liveLoads.current.delete(id);
      for (const url of urls) URL.revokeObjectURL(url);
    }
  }

  function editLive(next: Draft, changedId?: number, step?: HistoryStep, restoredHistory?: MontageHistory): boolean {
    if (active.current) return false;
    if (!currentFilm.current || next.ratio !== currentDraft.current.ratio ||
        (next.music && next.music.key !== preparedMusic.current?.key)) return edit(next, step, restoredHistory);
    const touched = restoredHistory ? next.cuts : next.cuts.filter(cut => cut.id === changedId);
    const loadIds: number[] = [];
    const updates = new Map<number, PreparedScene>();
    try {
      for (const cut of touched) {
        if (cut.omitted) continue;
        const source = selectedVideo(cut, attempts[cut.id]);
        const cached = preparedScenes.current.get(cut.id);
        const matchingClip = cached?.sourceKey === source?.key ? cached : undefined;
        const wantedAudio = needsSceneVoice(cut, next.voice);
        const audioKey = cut.audio?.key ?? narrationKey(owner, project, cut.id, cut.narrationText);
        const reuseAudio = wantedAudio && matchingClip?.timingAsset === audioKey && Boolean(matchingClip.audio)
          && next.normalizeVoice === currentDraft.current.normalizeVoice;
        if (matchingClip) updates.set(cut.id, prepareLiveClip({
          ...matchingClip, videoSeconds: matchingClip.sourceVideoSeconds, caption: cut.caption, timing: cut.captionTiming,
          trim: cut.trim?.sourceKey === source?.key ? cut.trim : undefined, ending: cut.ending,
          framing: readFraming(cut.framing?.[next.ratio]), clipGain: clipAudioGain(cut.clipAudio),
          ...(!reuseAudio && { audio: undefined, audioSeconds: undefined, voiceGain: undefined,
            timingAsset: source?.key, speech: undefined }),
        }));
        if (source && (!matchingClip || (wantedAudio && !reuseAudio))) loadIds.push(cut.id);
      }
      commitDraft(next, step, restoredHistory);
      for (const cut of touched) {
        liveLoads.current.get(cut.id)?.abort();
        if (cut.omitted) continue;
        const updated = updates.get(cut.id);
        if (updated) preparedScenes.current.set(cut.id, updated);
        else preparedScenes.current.delete(cut.id);
      }
      setError('');
      publishLivePreview(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nie udało się zapisać zmian montażu w tej przeglądarce.');
      return false;
    }
    for (const id of loadIds) void refreshLiveScene(id);
    return true;
  }

  function savePreparedEdit(next: Draft, timeline: FilmProps['timeline'], seekFrame: number, step?: HistoryStep) {
    try { commitDraft(next, step); }
    catch { setError('Nie udało się zapisać zmiany w montażu.'); return false; }
    preview.current?.pause();
    seekAfterEdit.current = { frame: seekFrame, resume: false };
    for (const scene of timeline) preparedScenes.current.set(scene.id, scene);
    showFilm({ timeline });
    setError('');
    return true;
  }

  const editedScene = film?.timeline.find(scene => scene.id === selectedSceneId) ?? film?.timeline[0];

  const selectEditedScene = useCallback((id: number) => {
    const scene = currentFilm.current?.timeline.find(item => item.id === id);
    if (!scene || active.current) return;
    setSelectedSceneId(id);
    preview.current?.pause();
    preview.current?.seekTo(scene.from);
  }, []);

  const openSceneSettings = useCallback((id: number) => {
    const card = sceneCards.current.get(id);
    if (card) {
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: 'nearest' });
    }
  }, []);

  useEffect(() => {
    if (!activeNote) return;
    const frame = requestAnimationFrame(() => {
      selectEditedScene(activeNote.sceneId);
      openSceneSettings(activeNote.sceneId);
    });
    return () => cancelAnimationFrame(frame);
  }, [activeNote, openSceneSettings, selectEditedScene]);

  function openTrim(id: number) {
    if (film?.timeline.some(scene => scene.id === id)) {
      selectEditedScene(id);
      trimPanel.current?.focus();
      trimPanel.current?.scrollIntoView({ block: 'nearest' });
      return;
    }
    void run('Przygotowanie podglądu', async signal => {
      setSelectedSceneId(id);
      focusTrimAfterPrepare.current = id;
      try { await prepareFilm(currentDraft.current, signal); }
      catch (cause) { focusTrimAfterPrepare.current = undefined; throw cause; }
    });
  }

  function selectSceneFromStrip(id: number) {
    if (film?.timeline.some(scene => scene.id === id)) selectEditedScene(id);
    else openSceneSettings(id);
  }

  function updateFraming(values: Partial<SceneFraming>, slider?: HTMLInputElement) {
    if (!film || !editedScene || active.current) return;
    const cut = draft.cuts.find(item => item.id === editedScene.id)!;
    const framing = readFraming({ ...(editedScene.framing ?? defaultFraming), ...values });
    const next = replaceCut(cut.id, { framing: { ...cut.framing, [draft.ratio]: framing } });
    const frame = preview.current?.getCurrentFrame() ?? editedScene.from;
    const inScene = frame >= editedScene.from && frame < editedScene.from + editedScene.frames;
    savePreparedEdit(next, film.timeline.map(scene => scene.id === cut.id ? { ...scene, framing } : scene),
      inScene ? frame : editedScene.from, { label: 'kadrowanie', scene: cut.id, batch: slider && batchFor(slider) });
  }

  function previewTrimBoundary(boundary: 'start' | 'end') {
    if (!editedScene || active.current) return;
    preview.current?.pause();
    preview.current?.seekTo(editedScene.from + (boundary === 'end' ? editedScene.videoFrames - 1 : 0));
  }

  function updateTrim(range: ClipRange, boundary: 'start' | 'end', recordUndo: boolean): boolean {
    if (!editedScene || active.current) return false;
    const cut = draft.cuts.find(item => item.id === editedScene.id);
    if (!cut?.video) return false;
    const previousRange = clipRange(editedScene.trim, editedScene.sourceVideoFrames);
    if (range.start === previousRange.start && range.end === previousRange.end) return false;
    const trim = range.start === 0 && range.end === editedScene.sourceVideoFrames
      ? undefined : { ...range, sourceKey: cut.video.key };
    return applyTrim(cut, trim, boundary, recordUndo ? { label: 'przycięcie', scene: cut.id } : undefined);
  }

  function applyTrim(cut: Cut, trim: Cut['trim'], boundary: 'start' | 'end', step?: HistoryStep): boolean {
    const sceneToTrim = film?.timeline.find(scene => scene.id === cut.id);
    if (!film || !sceneToTrim) return editLive(replaceCut(cut.id, { trim }), cut.id, step);
    try {
      const [updated] = montageTimeline([{
        ...sceneToTrim, videoSeconds: sceneToTrim.sourceVideoSeconds, trim, timing: cut.captionTiming,
      }], captionMeasure());
      let captionTiming = cut.captionTiming;
      if (captionTiming?.source === sceneToTrim.timingSource && updated.timingSource !== sceneToTrim.timingSource) {
        captionTiming = { ...captionTiming, source: updated.timingSource };
        updated.captions = applyCaptionStarts(updated.captions, captionTiming.starts);
      }

      let from = 0;
      const timeline = film.timeline.map(scene => {
        const next = { ...(scene.id === updated.id ? updated : scene), from };
        from += next.frames;
        return next;
      });
      const frame = sceneToTrim.from + (boundary === 'end' ? updated.videoFrames - 1 : 0);
      return savePreparedEdit(replaceCut(cut.id, { trim, captionTiming }), timeline, frame, step);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nie udało się przyciąć ujęcia.');
      return false;
    }
  }

  function restoreHistory(direction: 'undo' | 'redo') {
    const previous = historyRef.current;
    const entry = previous[direction].at(-1);
    if (!entry || active.current) return;
    endInputBatch();
    const opposite = direction === 'undo' ? 'redo' : 'undo';
    const { draft: snapshot, label, scene } = entry;
    const current = currentDraft.current;
    editLive(snapshot, undefined, undefined, {
      ...previous, [direction]: previous[direction].slice(0, -1),
      [opposite]: [...previous[opposite], { draft: current, label, scene }],
    });
  }

  function updateEnding(id: number, ending: ClipEnding) {
    if (!film || active.current) return;
    const scene = film.timeline.find(item => item.id === id)!;
    savePreparedEdit(replaceCut(id, { ending }),
      film.timeline.map(item => item.id === id ? { ...item, ending } : item), scene.from + Math.min(scene.frames - 1, scene.videoFrames + Math.round(fps / 2)),
      { label: 'zakończenie ujęcia', scene: id });
  }

  function updateTiming(sceneId: number, index: number, frame: number | null, slider?: HTMLInputElement) {
    if (!film || active.current) return;
    const scene = film.timeline.find(item => item.id === sceneId)!;
    const cut = draft.cuts.find(item => item.id === sceneId)!;
    const starts = { ...(cut.captionTiming?.source === scene.timingSource ? cut.captionTiming.starts : {}) };
    if (frame === null) delete starts[index];
    else starts[index] = frame;
    const captions = applyCaptionStarts(scene.captions, starts);
    const next = replaceCut(sceneId, { captionTiming: { source: scene.timingSource, starts } });
    savePreparedEdit(next, film.timeline.map(item => item.id === sceneId ? { ...item, captions } : item),
      scene.from + captions[index].start, { label: 'czas napisów', scene: sceneId, batch: slider && batchFor(slider) });
  }

  const captionBottomPercent = draft.ratio === '9:16' ? readCaptionBottom(draft.portraitCaptionBottom) : captionBottom.default;
  const filmProps = film && { ...film, captionBottomPercent };
  const audioMode = previewAudioMode === 'music' && !film?.music ? 'mix' : previewAudioMode;
  const showCaptionControls = draft.ratio === '9:16' && film?.timeline.some(scene => scene.captions.length > 0);

  function updateCaptionBottom(value: number, batch?: object) {
    if (!film || active.current) return;
    const bottom = readCaptionBottom(value);
    const next = { ...draft, portraitCaptionBottom: bottom === captionBottom.default ? undefined : bottom };
    try { commitDraft(next, { label: 'położenie napisów', batch }); }
    catch { setError('Nie udało się zapisać położenia napisów.'); return; }
    setError('');
    const player = preview.current;
    if (!player || player.isPlaying()) return;
    const frame = player.getCurrentFrame();
    const scene = film.timeline.find(item => frame >= item.from && frame < item.from + item.frames);
    if (scene?.captions.some(cue => scene.from + cue.start <= frame && frame < scene.from + cue.end)) return;
    const target = scene?.captions.length ? scene : film.timeline.find(item => item.captions.length > 0);
    if (target) player.seekTo(target.from + target.captions[0].start);
  }

  function updateExportResolution(useFullHd: boolean) {
    if (active.current) return;
    const next: Draft = { ...draft, portraitFullHd: useFullHd ? true : undefined };
    try { commitDraft(next, { label: 'rozdzielczość eksportu' }); }
    catch { setError('Nie udało się zapisać rozdzielczości eksportu.'); return; }
    setError('');
  }

  const sceneStrip = rows.map(({ cut, missingVideo, hasAudio }) => {
    const scene = film?.timeline.find(item => item.id === cut.id);
    const issues: string[] = [];
    const expectsAudio = needsSceneVoice(cut, draft.voice);
    if (!cut.omitted) {
      if (missingVideo) issues.push('Brak klipu');
      else if (film && !scene) issues.push('Scena poza podglądem');
      if (expectsAudio && (scene ? !scene.audio : hasAudio === false)) issues.push('Brak aktualnego lektora');
      if (scene && scene.caption !== cut.caption) issues.push('Napisy za długie dla sceny');
    }
    return { id: cut.id, omitted: cut.omitted === true, frames: scene?.frames, issues,
      captionSeconds: scene && scene.caption !== cut.caption ? (scene.audioSeconds ?? scene.videoFrames / fps) : undefined };
  });

  const undo = history.undo.at(-1);
  const redo = history.redo.at(-1);

  const exportBlockers = sceneStrip.filter(scene => scene.issues.length > 0);
  const exportIsBlocked = !includedRows.length || exportBlockers.length > 0;
  const readyToExport = includedRows.every(({ cut, hasVideo, hasAudio }) =>
    hasVideo && (!needsSceneVoice(cut, draft.voice) || hasAudio === true));

  async function renderFilm(withNarration = false) {
    if (mp4Support === 'unsupported' || (withNarration ? !canNarrateAndExport : exportIsBlocked || !readyToExport)) return;
    preview.current?.pause();
    await run(withNarration || !currentFilm.current ? 'Przygotowanie filmu do eksportu' : 'Eksport MP4', async signal => {
      const choice = currentDraft.current;
      const fullHd = choice.ratio === '9:16' && choice.portraitFullHd === true;
      const exportDimensions = fullHd ? { width: 1080, height: 1920 } : getPostVideoDimensions(choice.ratio);
      const { canRenderMediaOnWeb, renderMediaOnWeb } = await import('@remotion/web-renderer');
      async function verifyCodec(options: ReturnType<typeof mp4RenderOptions>) {
        const support = await canRenderMediaOnWeb({ ...options, ...exportDimensions });
        signal.throwIfAborted();
        if (!support.canRender) throw new Error(fullHd
          ? 'W tej przeglądarce eksport MP4 w rozdzielczości 1080 × 1920 jest niedostępny. Wybierz 720 × 1280.'
          : 'Ta przeglądarka nie obsługuje wybranego eksportu MP4. Spróbuj w Chrome.');
      }
      if (withNarration) {
        await verifyCodec(mp4RenderOptions(false));
        const checked = await prepareFilm(choice, signal);
        if (checked.timeline.length !== includedRows.length) throw new Error('Uzupełnij brakujące klipy przed wygenerowaniem lektora.');
        await writeNarrations(pending.map(row => row.cut), signal, false, false);
        setJob('Przygotowanie filmu do eksportu');
      }
      const currentSettings = currentDraft.current;
      const cached = currentFilm.current?.timeline;
      const clipKeys = new Map(montageClipKeys(currentSettings, attempts));
      const prepared = cached && !withNarration && cached.every(scene => scene.sourceKey === clipKeys.get(scene.id))
        ? { timeline: cached, settings: currentSettings }
        : await prepareFilm(currentSettings, signal);
      const { timeline, settings } = prepared;
      const scenesById = new Map(timeline.map(scene => [scene.id, scene]));
      if (settings.cuts.some(cut => {
        if (cut.omitted) return false;
        const scene = scenesById.get(cut.id);
        const needsAudio = needsSceneVoice(cut, settings.voice);
        return !scene || scene.caption !== cut.caption || (needsAudio && !scene.audio);
      })) {
        throw new Error('Uzupełnij brakujące materiały lub pomiń sceny przed eksportem MP4.');
      }
      const frames = timeline.reduce((total, scene) => total + scene.frames, 0);
      if (!frames) return;
      setJob('Eksport MP4');
      const music = currentFilm.current?.music;
      if (settings.music && !music) throw new Error('Nie można odczytać podkładu muzycznego.');
      const filmProps = { timeline, music, captionBottomPercent: settings.ratio === '9:16' ? readCaptionBottom(settings.portraitCaptionBottom) : captionBottom.default };
      const options = mp4RenderOptions(!music?.gain && !timeline.some(scene => scene.audio || scene.clipGain));
      if (!withNarration) await verifyCodec(options);
      signal.throwIfAborted();
      const renderedMedia = new Map<string, string>();
      if (settings.music && music) renderedMedia.set(settings.music.key, music.src);
      for (const scene of timeline) {
        const cut = settings.cuts.find(cut => cut.id === scene.id);
        if (scene.sourceKey && !cut?.video?.privateVideoPath) renderedMedia.set(scene.sourceKey, scene.video);
        if (scene.audio && scene.timingAsset) renderedMedia.set(scene.timingAsset, scene.audio);
      }
      const montageBackup = await createMontageBackup({
        owner, project: { id: project, topic: projectTitle ?? '', scenes, sourceVersion, archivedTakes },
        draft: settings, history: emptyMontageHistory, attempts, signal, renderedMedia,
        timeline: { fps, scenes: timeline.map(({ id, from, frames, trim, videoFrames }) => ({
          id, from, frames, clipStart: trim?.start ?? 0, clipFrames: videoFrames,
        })) },
      });
      const rendered = await renderMediaOnWeb({ ...options, inputProps: filmProps, signal,
        composition: { id: 'StoryboardFilm', component: StoryboardFilm, defaultProps: filmProps, durationInFrames: frames, fps, ...exportDimensions },
        onProgress: state => { if (!signal.aborted) setPercent(Math.round(state.progress * 100)); },
        onFrame: frame => {
          const end = Math.round(frames * 1e6 / fps);
          const last = Math.round((frames - 1) * 1e6 / fps);
          return frame.timestamp === last && frame.duration !== end - last ? new VideoFrame(frame, { timestamp: last, duration: end - last }) : frame;
        },
      });
      const blob = await rendered.getBlob();
      signal.throwIfAborted();
      if (!blob.size) throw new Error('Eksport zwrócił pusty plik.');
      setJob('Zapisywanie MP4');
      const fingerprint = montageExportFingerprint(settings, timeline.map(scene => [scene.id, scene.sourceKey ?? null]));
      await lastExport.save(blob.type === 'video/mp4' ? blob : blob.slice(0, blob.size, 'video/mp4'), fingerprint, signal, {
        ...exportDimensions, durationSeconds: frames / fps,
      }, montageBackup);
    });
  }

  const consumedApproval = useRef<StoryboardExportApproval>(undefined);
  const exportApprovedFilm = useEffectEvent(async (approval: StoryboardExportApproval) => {
    try {
      if (initial.failed || lastExport.load?.failed || !present) throw new Error('Nie udało się odczytać montażu lub poprzedniego filmu.');
      const current = montageFingerprint(currentDraft.current);
      const stored = montageFingerprint(readMontageRecovery(key, scenes, ratio).draft);
      if (current !== approval.fingerprint || stored !== approval.fingerprint) throw new Error('Montaż zmienił się po zatwierdzeniu. Sprawdź ustawienia przed eksportem.');
      const clips = montageClipKeys(currentDraft.current, attempts);
      if (download && matchesMontageExport(download.fingerprint, currentDraft.current, clips)) {
        downloadLink.current?.focus();
        return;
      }
      const withNarration = pending.length > 0;
      if (mp4Support === 'unsupported' || pending.length * cost > approval.speechCredits ||
          (withNarration ? !canNarrateAndExport : exportIsBlocked || !readyToExport)) {
        throw new Error('Sprawdź materiały i ustawienia montażu przed wznowieniem eksportu.');
      }
      await renderFilm(withNarration);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nie udało się dokończyć Video Story.');
    } finally {
      onAutoExportFinished?.(approval);
    }
  });
  useEffect(() => {
    if (!exportApproval || consumedApproval.current === exportApproval || job || mp4Support === 'checking' ||
        (!initial.failed && (!availability || !lastExport.load))) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      consumedApproval.current = exportApproval;
      void exportApprovedFilm(exportApproval);
    });
    return () => { cancelled = true; };
  }, [availability, exportApproval, initial.failed, job, lastExport.load, mp4Support]);

  async function saveToLibrary() {
    if (!signedIn || !download || libraryLimitMessage || !libraryState || libraryState.status === 'saved' || libraryState.status === 'saving') return;
    await run('Zapisywanie w bibliotece', async signal => {
      let exportId = libraryState.exportId;
      setLibrarySave({ download, exportId, status: 'saving' });
      try {
        // Use the draft captured at export time, including when saving an older local copy.
        const exported = JSON.parse(download.fingerprint) as Pick<Draft, 'ratio' | 'cuts'>;
        if ((exported.ratio !== '9:16' && exported.ratio !== '16:9') || !Array.isArray(exported.cuts)) {
          throw new Error('Nie udało się odczytać opisu ostatniego eksportu.');
        }
        exportId ??= download.exportId ?? await legacyExportId(download.blob, download.key);
        signal.throwIfAborted();
        try { writeRecovery(attemptSlot, exportId); }
        catch { /* The current tab can still retry with the same export ID. */ }
        const legacyMedia = download.videoDetails ? undefined : await mediaMetadata(download.url, 'video', signal).catch(() => undefined);
        const videoDetails = download.videoDetails ?? (legacyMedia && {
          ...legacyMedia.picture, durationSeconds: legacyMedia.duration,
        });
        signal.throwIfAborted();
        await saveRemotionExport({
          userId: owner, exportId, file: download.blob, aspectRatio: exported.ratio,
          postText: exported.cuts.filter(cut => !cut.omitted).map(cut => cut.caption).filter(Boolean).join('\n'),
          brandName: '', sourceVideoUrl: null, createdBy: 'storyboard-montage',
          title: projectTitle, storyboardId: project, videoDetails, montageBackup: download.montageBackup, sourceVersion, signal,
        });
      } catch (cause) {
        if (!signal.aborted || signal.reason === stopLibraryWait) setLibrarySave({ download, exportId, status: 'retry' });
        const message = cause instanceof Error && cause.message.includes('150 MB')
          ? cause.message : 'Nie udało się zapisać MP4 i kopii montażu. Ponów zapis bez ponownego eksportu.';
        throw new Error(message, { cause });
      }
      if (!signal.aborted) {
        setLibrarySave({ download, exportId, status: 'saved' });
        try { localStorage.setItem(savedSlot, exportId); }
        catch { /* The current tab still has the confirmed result. */ }
        onLibrarySaved?.();
      }
    });
  }

  const unmatchedVoice = draft.normalizeVoice
    ? film?.timeline.filter(scene => scene.audio && scene.voiceGain === undefined).map(scene => scene.id) ?? []
    : [];
  const olderExport = Boolean(download && (exportChanges === null || exportChanges.length > 0));
  const savedExportId = libraryState?.status === 'saved' ? libraryState.exportId : undefined;
  const downloadPanel = <>
    {lastExport.download && <div className="space-y-2">
      <a ref={downloadLink} className="underline" href={lastExport.download.url} download={storyboardDownloadName(lastExport.download.videoDetails)}>
        {olderExport ? 'Pobierz ostatni wyeksportowany MP4' : 'Pobierz zmontowany MP4'}
      </a>
      {signedIn && (libraryLimitMessage ? <p role="status" className="text-sm">{libraryLimitMessage}</p> : <>
        {!libraryState && <p role="status" className="text-sm">Sprawdzam zapis w bibliotece…</p>}
        {libraryState?.status === 'saving' && <p role="status" className="text-sm">Zapisuję MP4 w bibliotece…</p>}
        {libraryState?.status === 'saved' && <p role="status" className="text-sm">Zapisano w bibliotece wideo.</p>}
        {savedExportId && lastExport.download.montageBackup && sourceVersion && activeNote && onCompareSource &&
          <button type="button" className="min-h-10 rounded-lg border border-violet-300 px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-violet-600"
            onClick={event => {
              event.currentTarget.focus();
              onCompareSource(sourceVersion.id, savedExportId, {
                sceneId: activeNote.sceneId, noteId: activeNote.id, positionMs: activeNote.position_ms,
                exportId: sourceVersion.id, assignedSceneId: activeNote.scene_id ?? null,
              });
            }}>Sprawdź poprawkę w A/B</button>}
        {libraryState?.status === 'unverified' && <p role="status" className="text-sm">Nie udało się sprawdzić stanu zapisu w bibliotece.</p>}
        {(libraryState?.status === 'unverified' || libraryState?.status === 'retry') &&
          <button type="button" className="block rounded-lg border px-3 py-2 disabled:opacity-50" disabled={Boolean(job)}
            onClick={checkLibraryAgain}>Sprawdź zapis ponownie</button>}
        {libraryState && libraryState.status !== 'saved' &&
          <button type="button" className="block rounded-lg border px-3 py-2 disabled:opacity-50"
            disabled={Boolean(job) && libraryState.status !== 'saving'}
            onClick={() => {
              if (libraryState.status === 'saving') active.current?.abort(stopLibraryWait);
              else void saveToLibrary();
            }}>
            {libraryState.status === 'saving' ? 'Przerwij oczekiwanie' : libraryState.status === 'retry' ? 'Ponów zapis' : 'Zapisz MP4 w bibliotece'}
          </button>}
      </>)}
      {olderExport && !initial.failed && <section aria-label="Zmiany od ostatniego eksportu" className="space-y-2 rounded-lg border border-amber-200 p-3 dark:border-amber-900">
        <h4 className="text-sm font-semibold">Zmiany od ostatniego eksportu</h4>
        {exportChanges
          ? <ul className="list-disc space-y-1 pl-5 text-sm">{exportChanges.map(change => <li key={change}>{change}</li>)}</ul>
          : <p className="text-sm">Nie można odczytać ustawień zapisanych z ostatnim plikiem.</p>}
        <button type="button" className="rounded-lg bg-violet-700 px-4 py-2 text-white disabled:opacity-50"
          disabled={Boolean(job) || exportIsBlocked || !readyToExport || mp4Support === 'unsupported'} onClick={() => void renderFilm()}>Eksportuj aktualną wersję</button>
      </section>}
    </div>}
    {lastExport.message && <p role="status" className="text-sm">{lastExport.message}</p>}
  </>;
  if (initial.failed) return <><p role="alert">Nie udało się odczytać szkicu montażu. Sprawdź pamięć przeglądarki i ponownie otwórz storyboard.</p>{downloadPanel}{job && job !== 'Zapisywanie w bibliotece' && <p role="status">{job}</p>}{error && <p role="alert">{error}</p>}</>;
  return <section aria-label="Montaż całego storyboardu" className="space-y-4 rounded-2xl border border-violet-200 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="text-lg font-bold">Montaż całego storyboardu</h3>
      <button type="button" disabled={Boolean(job)} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50"
        onClick={() => void downloadBackup()}>Pobierz kopię montażu</button>
    </div>
    {sourceVersion && <div className="flex flex-wrap items-center gap-3 text-sm">
      <p>Wersja źródłowa · {sourceVersion.label}</p>
      {onViewSource && <button type="button" className="underline"
        onClick={() => onViewSource(sourceVersion.id)}>Otwórz wersję źródłową</button>}
    </div>}
    {signedIn && sourceVersion && <StoryboardMontageNotes key={sourceVersion.id} owner={owner} sourceId={sourceVersion.id}
      sceneIds={draft.cuts.map(cut => cut.id)} activeNoteId={activeNote?.id} notesRevision={notesRevision}
      onOpen={note => setChosenNote({ context: noteContext, note })} onAssignmentChanged={onNoteAssignmentChanged} />}
    <fieldset disabled={Boolean(job)} className="space-y-4">
      <div className="flex flex-wrap gap-5">
        <label>Format filmu <select value={draft.ratio} onChange={e => edit({ ...draft, ratio: e.target.value as PostVideoAspectRatio }, { label: 'format filmu' })}><option>16:9</option><option>9:16</option></select></label>
        {draft.ratio === '9:16' && <label>Rozdzielczość eksportu <select ref={resolutionControl} className="rounded border px-2 py-1" value={fullHd ? '1080' : '720'}
          aria-describedby={mp4Support === 'unsupported' ? `${inputId}-mp4-support` : undefined}
          onChange={event => updateExportResolution(event.target.value === '1080')}>
          <option value="720">720 × 1280</option>
          <option value="1080">1080 × 1920</option>
        </select></label>}
        <label><input type="checkbox" checked={draft.voice} onChange={e => edit({ ...draft, voice: e.target.checked }, { label: 'miks dźwięku' })} /> Lektor w filmie</label>
      </div>
      {mp4Support === 'unsupported' && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 p-3 text-sm dark:border-amber-800">
        <p id={`${inputId}-mp4-support`} role="status">{fullHd ? 'Ta przeglądarka nie obsługuje eksportu MP4 w rozdzielczości 1080 × 1920.' :
          'Ta przeglądarka nie obsługuje eksportu MP4 w wybranych ustawieniach. Otwórz montaż w aktualnym Chrome.'}</p>
        {fullHd && <button type="button" onClick={() => { updateExportResolution(false); resolutionControl.current?.focus(); }}
          className="min-h-10 rounded-md border px-3 font-semibold focus-visible:ring-2 focus-visible:ring-violet-600">Wybierz 720 × 1280</button>}
      </div>}
      {draft.voice && <label className="block">
        <input type="checkbox" checked={draft.normalizeVoice === true}
          onChange={event => edit({ ...draft, normalizeVoice: event.target.checked ? true : undefined }, { label: 'miks dźwięku' })} /> Wyrównaj głośność lektora
      </label>}
      <fieldset className="min-w-0 space-y-2 rounded-lg border p-3">
        <legend className="px-1 font-semibold">Podkład muzyczny</legend>
        <label className="block text-sm">{draft.music ? 'Podmień plik muzyczny' : 'Wybierz plik muzyczny'}
          <input type="file" accept="audio/*" className="block max-w-full" onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void uploadMusic(file);
          }} />
        </label>
        {draft.music && <>
          <p className="break-words text-sm">{draft.music.name}</p>
          <p className="text-sm">Krótszy utwór będzie powtarzany do końca filmu.</p>
          <label className="block text-sm">Głośność podkładu <span aria-hidden="true">{draft.music.volume}%</span>
            <input {...rangeHistoryEvents} type="range" min={0} max={100} className="block w-full"
              value={draft.music.volume} aria-valuetext={draft.music.volume + '%'} onChange={event => {
                const music = draft.music;
                if (music) editLive({ ...draft, music: { ...music, volume: Number(event.target.value) } }, undefined,
                  { label: 'głośność podkładu', batch: batchFor(event.currentTarget) });
              }} />
          </label>
          <button type="button" className="min-h-10 rounded-lg border px-3 text-sm"
            onClick={() => editLive({ ...draft, music: undefined }, undefined, { label: 'podkład muzyczny' })}>Usuń podkład</button>
        </>}
      </fieldset>
      {rows.map(({ cut, video, audioKey, hasAudio, hasVideo, missingVideo, shortened, missingAudio, captionTooLong, problem, currentTake, previousTake, savedTakes }, index) => <fieldset key={cut.id} tabIndex={-1}
        aria-describedby={activeNote?.sceneId === cut.id ? `${inputId}-comparison-note` : undefined}
        ref={node => { if (node) sceneCards.current.set(cut.id, node); else sceneCards.current.delete(cut.id); }}
        className="grid min-w-0 scroll-mt-24 gap-3 rounded-lg border p-3 focus-visible:ring-2 focus-visible:ring-violet-500 sm:grid-cols-2">
        <legend className="px-1 font-semibold">Scena {cut.id}</legend>
        {activeNote?.sceneId === cut.id && <aside aria-label="Uwaga z porównania A/B"
          className="min-w-0 rounded-md border border-violet-200 bg-violet-50 p-3 text-sm dark:border-violet-800 dark:bg-violet-950/30 sm:col-span-2">
          <p className="font-semibold">Uwaga z porównania A/B · {formatDuration(activeNote.position_ms / 1000)} s</p>
          <p id={`${inputId}-comparison-note`} className="whitespace-pre-wrap break-words">{activeNote.body}</p>
        </aside>}
        {cut.omitted && <p className="text-sm sm:col-span-2">Pominięta w montażu.</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-2">
          <button type="button" className="rounded-lg border px-3 py-2"
            onClick={() => setSceneOmitted(cut, cut.omitted ? undefined : true)}>
            {cut.omitted ? 'Przywróć scenę' : 'Pomiń scenę'}
          </button>
          <button type="button" className="underline disabled:opacity-50" disabled={index === 0}
            aria-label={`Przesuń scenę ${cut.id} wcześniej`} onClick={() => moveCut(index, -1)}>Przesuń wcześniej</button>
          <button type="button" className="underline disabled:opacity-50" disabled={index === draft.cuts.length - 1}
            aria-label={`Przesuń scenę ${cut.id} później`} onClick={() => moveCut(index, 1)}>Przesuń później</button>
        </div>
        {!cut.omitted && <>
          <div>
            <label htmlFor={`${inputId}-clip-${cut.id}`}>Klip sceny {cut.id}</label>
            <small className="block">{hasVideo ? video?.name : missingVideo ? 'Brak klipu do eksportu' : 'Sprawdzanie pliku…'}</small>
            <input id={`${inputId}-clip-${cut.id}`} className={missingVideo ? 'sr-only' : 'block max-w-full'}
              tabIndex={missingVideo ? -1 : undefined} type="file" accept="video/*"
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void upload(cut, 'video', file);
              }} />
            {missingVideo && <div className="flex flex-wrap gap-3 text-sm">
              <button type="button" className="underline disabled:opacity-50" disabled={!video}
                onClick={() => void retrySceneVideo(cut)}>Ponów odczyt</button>
              <button type="button" className="underline"
                onClick={() => document.getElementById(`${inputId}-clip-${cut.id}`)?.click()}>Podmień klip</button>
            </div>}
            {signedIn && <button type="button" className="text-sm underline" aria-expanded={clipPickerScene === cut.id}
              onClick={() => setClipPickerScene(current => current === cut.id ? undefined : cut.id)}>Wybierz klip z biblioteki</button>}
            {signedIn && clipPickerScene === cut.id && <StoryboardClipPicker owner={owner} currentKey={video?.key}
              onChoose={asset => void replaceFromLibrary(cut, asset)} onClose={() => setClipPickerScene(undefined)} />}
            {shortened && <div className="space-y-1 text-sm text-amber-800 dark:text-amber-300">
              <p role="status">Nowy klip jest za krótki dla ustawionego cięcia. Ustawiono {formatDuration(shortened.requested.start / fps)}–{formatDuration(shortened.requested.end / fps)} s.
                {' '}Film użyje {formatDuration(shortened.applied.start / fps)}–{formatDuration(shortened.applied.end / fps)} s.</p>
              <button type="button" className="underline" onClick={() => openTrim(cut.id)}>Przejdź do przycięcia</button>
            </div>}
          </div>
          {currentTake && <button type="button" className="justify-self-start underline" disabled={Boolean(job)}
            onClick={() => void replaceRemoteClip(cut, videoFromVeoTake(currentTake))}>Użyj aktualnego klipu Veo</button>}
          {previousTake && <button type="button" className="justify-self-start underline" disabled={Boolean(job)}
            onClick={() => void replaceRemoteClip(cut, videoFromVeoTake(previousTake, 'Poprzedni klip Veo'))}>Użyj poprzedniego klipu Veo</button>}
          {savedTakes?.map(({ key, name, privateVideoPath }) => <button key={privateVideoPath} type="button" className="justify-self-start underline"
            disabled={Boolean(job)} onClick={() => void replaceRemoteClip(cut, { key, name, privateVideoPath })}>Użyj ujęcia z kopii · {name}</button>)}
          <div className="space-y-2 sm:col-span-2">
            <label className="block">
              <input type="checkbox" checked={cut.clipAudio?.enabled ?? false}
                onChange={event => updateClipAudio(cut, { enabled: event.target.checked })} /> Oryginalny dźwięk klipu
            </label>
            {cut.clipAudio?.enabled && <label className="block">
              Głośność klipu <span>{cut.clipAudio.volume}%</span>
              <input {...rangeHistoryEvents} type="range" className="block w-full" min={0} max={100} value={cut.clipAudio.volume}
                aria-label={'Głośność klipu w scenie ' + cut.id} aria-valuetext={cut.clipAudio.volume + '%'}
                onChange={event => updateClipAudio(cut, { volume: Number(event.target.value) }, batchFor(event.currentTarget))} />
            </label>}
          </div>
          {draft.voice && <label className="sm:col-span-2">
            <input type="checkbox" checked={cut.noVoice === true}
              aria-label={`Bez lektora w tej scenie · scena ${cut.id}`}
              onChange={event => editLive(replaceCut(cut.id, { noVoice: event.target.checked ? true : undefined }), cut.id,
                { label: 'miks dźwięku', scene: cut.id })} /> Bez lektora w tej scenie
          </label>}
          {draft.voice && !cut.noVoice && <>
            <label>Własne nagranie (opcjonalne) <small>{cut.audio?.name}</small>
              <input id={`${inputId}-voice-${cut.id}`} tabIndex={missingAudio ? -1 : undefined}
                className={missingAudio ? 'sr-only' : 'block max-w-full'} type="file" accept="audio/*" aria-label={`Lektor sceny ${cut.id}`} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(cut, 'audio', f); }} /></label>
            <label className="sm:col-span-2">Tekst lektora sceny {cut.id}
              <textarea rows={2} ref={node => { if (node) scripts.current.set(cut.id, node); else scripts.current.delete(cut.id); }}
                className="block w-full rounded border p-2" aria-label={`Tekst lektora sceny ${cut.id}`}
                aria-invalid={!cut.audio && Boolean(problem)} value={cut.narrationText} onBlur={endInputBatch}
                onChange={e => editLive(replaceCut(cut.id, editNarration(cut, e.target.value)), cut.id,
                  { label: 'tekst lektora', scene: cut.id, batch: batchFor(e.currentTarget) })} />
              <small>{cut.narrationText.trim().length} / {SCENE_SPEECH_MAX_CHARS} znaków</small>
            </label>
            <div className="space-y-2 sm:col-span-2">
              {problem && <p className="text-sm font-medium">{problem}</p>}
              {cut.audio && !missingAudio && <button className="underline" type="button" onClick={() => editLive(replaceCut(cut.id, { audio: undefined }), cut.id,
                { label: 'wybór nagrania', scene: cut.id })}>Użyj lektora z tekstu</button>}
              {hasAudio && <>
                <p className="text-sm">{cut.audio ? 'Wybrane nagranie z pliku' : 'Gotowe nagranie tego tekstu'} · 0 kr.</p>
                <RecordingPlayer key={audioKey} assetKey={audioKey} scene={cut.id} />
              </>}
              {missingAudio && <>
                <p className="text-sm font-medium">Nagranie lektora jest niedostępne.</p>
                <div className="flex flex-wrap gap-3">
                  <button type="button" className="underline" onClick={() => void retryNarration(cut, audioKey)}>Ponów odczyt lektora</button>
                  <button type="button" className="underline"
                    onClick={() => document.getElementById(`${inputId}-voice-${cut.id}`)?.click()}>Podmień nagranie</button>
                  <button type="button" className="rounded border px-3 py-2 disabled:opacity-50"
                    disabled={!signedIn || Boolean(scriptProblem(cut.narrationText))}
                    onClick={() => void generateNarrations([cut], true)}>Wygeneruj z tekstu · do {cost} kr.</button>
                </div>
              </>}
            </div>
          </>}
          <div className="space-y-1 sm:col-span-2">
            <label><input type="checkbox" checked={cut.captionsLinked} aria-label={`Napisy z tekstu lektora sceny ${cut.id}`}
              onChange={e => editLive(replaceCut(cut.id, { captionsLinked: e.target.checked, caption: cut.narrationText }), cut.id,
                { label: 'powiązanie napisów', scene: cut.id })} /> Napisy z tekstu lektora</label>
            {(!cut.captionsLinked || !draft.voice || cut.noVoice || captionTooLong) && <label className="block">Napisy sceny {cut.id}<textarea rows={2} aria-label={`Napisy sceny ${cut.id}`}
              ref={node => { if (node) captions.current.set(cut.id, node); else captions.current.delete(cut.id); }}
              className="block w-full rounded border p-2" value={cut.caption} onBlur={endInputBatch}
              onChange={e => editLive(replaceCut(cut.id, { caption: e.target.value, captionsLinked: false }), cut.id,
                { label: 'napisy', scene: cut.id, batch: batchFor(e.currentTarget) })} /></label>}
          </div>
        </>}
      </fieldset>)}
      {availability && !present && <p role="alert">Nie udało się sprawdzić plików w tej przeglądarce. Otwórz montaż ponownie.</p>}
      {draft.voice && includedRows.length > 0 && <div aria-live="polite" className="space-y-2">
        {present && clipGaps.length > 0 && <p>Brak klipu w scenach: {clipGaps.join(', ')}. Możesz wygenerować głos przed dodaniem wideo.</p>}
        {invalid.length > 0 ? <p>Przed generowaniem całego lektora popraw sceny: {invalid.map(row => row.cut.id).join(', ')}.</p> :
          present && pending.length === 0 ? <p>Nagrania lektora są gotowe do montażu · 0 kr.</p> :
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!present} className="rounded-lg border px-4 py-2"
              onClick={() => void generateNarrations(pending.map(row => row.cut))}>
              {present ? `Wygeneruj polskiego lektora · ${pending.length} × ${cost} kr. = ${pending.length * cost} kr.` : 'Sprawdzanie nagrań…'}
            </button>
            {canNarrateAndExport && <button type="button" disabled={mp4Support === 'unsupported'}
              className="rounded-lg bg-violet-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
              onClick={() => void renderFilm(true)}>Wygeneruj lektora i eksportuj MP4 · do {pending.length * cost} kr.</button>}
          </div>}
      </div>}
      {includedRows.length === 0 && <p role="status">Przywróć co najmniej jedną scenę, aby przygotować film.</p>}
      {historyFailed && <p role="alert" className="text-sm">Nie udało się odczytać historii zmian. Szkic montażu został odzyskany.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded-lg border px-4 py-2 disabled:opacity-50" disabled={includedRows.length === 0}
          onClick={() => void prepare()}>Przygotuj podgląd filmu</button>
        {!film && !olderExport && !exportIsBlocked && readyToExport && <button type="button" disabled={mp4Support === 'unsupported'}
          className="rounded-lg bg-violet-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
          onClick={() => void renderFilm()}>Przygotuj i eksportuj MP4</button>}
        <button type="button" className="rounded-lg border px-4 py-2 disabled:opacity-50" disabled={!undo}
          onClick={() => restoreHistory('undo')}>Cofnij {undo?.label ?? 'zmianę'}{undo?.scene !== undefined ? ' · scena ' + undo.scene : ''}</button>
        <button type="button" className="rounded-lg border px-4 py-2 disabled:opacity-50" disabled={!redo}
          onClick={() => restoreHistory('redo')}>Ponów {redo?.label ?? 'zmianę'}{redo?.scene !== undefined ? ' · scena ' + redo.scene : ''}</button>
      </div>
    </fieldset>
    <div className={'grid items-start gap-4 ' + (frames > 0 ? 'md:grid-cols-[minmax(0,1fr)_minmax(240px,0.65fr)]' : '')}>
      <div className="min-w-0 space-y-3">
        {film && frames > 0 && filmProps && <div role="group" aria-label="Podgląd filmu" className="min-w-0 space-y-2">
          <div role="group" aria-label="Odsłuch podglądu" className="flex flex-wrap gap-2">
            {previewAudioModes.filter(({ value }) => value !== 'music' || film.music).map(({ value, label }) => (
              <button key={value} type="button" aria-pressed={audioMode === value}
                className="min-h-10 rounded-lg border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 aria-pressed:border-violet-700 aria-pressed:bg-violet-700 aria-pressed:text-white"
                onClick={() => setPreviewAudioMode(value)}>{label}</button>
            ))}
          </div>
          {audioMode === 'voice' && !film.timeline.some(scene => scene.audio) && <p role="status" className="text-sm">Brak lektora w montażu.</p>}
          {audioMode === 'clip' && !film.timeline.some(scene => scene.clipGain) && <p role="status" className="text-sm">Brak włączonego dźwięku klipów w montażu.</p>}
          <Player ref={preview} component={StoryboardFilm} inputProps={{ ...filmProps, previewAudioMode: audioMode, showCaptionGuides: Boolean(showCaptionControls && showCaptionGuides) }} durationInFrames={frames} fps={fps} compositionWidth={dims.width}
            compositionHeight={dims.height} controls style={{ width: '100%', maxHeight: '60vh', aspectRatio: dims.width / dims.height }} />
          <StoryboardAudioLevels timeline={film.timeline} music={film.music} playerRef={preview} />
        </div>}
        {film && film.timeline.length < includedRows.length && <p role="status" className="text-sm">
          {film.timeline.length ? `Podgląd roboczy · ${film.timeline.length} z ${includedRows.length} scen` : 'Nie ma scen gotowych do podglądu.'}
        </p>}
        <StoryboardSceneStrip scenes={sceneStrip} timeline={film?.timeline} playerRef={preview} disabled={Boolean(job)}
          onSelect={selectSceneFromStrip} onOpenSettings={openSceneSettings}
          onRestore={id => {
            const cut = draft.cuts.find(item => item.id === id);
            if (cut) setSceneOmitted(cut, undefined);
          }} />
      </div>
      {film && frames > 0 && filmProps && <div className="space-y-4">
        {showCaptionControls && <fieldset disabled={Boolean(job)} className="space-y-3 rounded-lg border p-3">
          <legend className="px-1 font-semibold">Położenie napisów</legend>
          <label className="block">Wysokość napisów <span>{captionBottomPercent}% od dołu</span>
            <input {...rangeHistoryEvents} type="range" min={captionBottom.min} max={captionBottom.max} value={captionBottomPercent}
              aria-label="Wysokość napisów" aria-valuetext={`${captionBottomPercent}% od dołu`}
              className="block w-full" onChange={event => updateCaptionBottom(Number(event.target.value), batchFor(event.currentTarget))} />
          </label>
          <label className="block">
            <input type="checkbox" checked={showCaptionGuides} onChange={event => setShowCaptionGuides(event.target.checked)} /> Pokaż orientacyjną ramkę
          </label>
          <button type="button" className="underline disabled:opacity-50" disabled={captionBottomPercent === captionBottom.default}
            onClick={() => updateCaptionBottom(captionBottom.default)}>Przywróć domyślną wysokość</button>
        </fieldset>}
        {editedScene && <>
          <label className="flex flex-wrap items-center gap-2">
            <span>Edytowana scena</span>
            <select className="rounded border px-2 py-1" disabled={Boolean(job)} value={editedScene.id}
              onChange={event => selectEditedScene(Number(event.target.value))}>
              {film.timeline.map(scene => <option key={scene.id} value={scene.id}>Scena {scene.id}</option>)}
            </select>
          </label>
          <div ref={trimPanel} tabIndex={-1} aria-label="Przycięcie ujęcia">
            <SceneTrimEditor key={editedScene.id} range={clipRange(editedScene.trim, editedScene.sourceVideoFrames)} sourceFrames={editedScene.sourceVideoFrames}
              disabled={Boolean(job)} onChange={updateTrim} onPreview={previewTrimBoundary} />
          </div>
          {editedScene.picture && <SceneFramingEditor picture={editedScene.picture} frame={dims}
            framing={editedScene.framing ?? defaultFraming} disabled={Boolean(job)} onChange={updateFraming} rangeEvents={rangeHistoryEvents} />}
        </>}
      </div>}
    </div>
    {unmatchedVoice.length > 0 && <p role="status" className="text-sm">
      Brak pomiaru głośności w scenach {unmatchedVoice.join(', ')}. W tych scenach odtworzysz oryginalny poziom dźwięku.
    </p>}
    {film?.timeline.filter(scene => scene.frames > scene.videoFrames && scene.audioSeconds).map(scene =>
      <fieldset key={scene.id} disabled={Boolean(job)} className="space-y-2 rounded-lg border p-3">
        <legend className="px-1 font-semibold">Zakończenie sceny {scene.id}</legend>
        <p>Klip {formatDuration(scene.videoSeconds)} s · lektor {formatDuration(scene.audioSeconds!)} s ·
          {' '}do wypełnienia {formatDuration(scene.audioSeconds! - scene.videoSeconds)} s</p>
        <label className="block">Po zakończeniu klipu <select aria-label={`Zakończenie klipu sceny ${scene.id}`}
          value={scene.ending} onChange={event => updateEnding(scene.id, event.target.value as ClipEnding)}>
          <option value="freeze">Zatrzymaj ostatnią klatkę</option>
          <option value="loop">Zapętl klip</option>
        </select></label>
        <button type="button" className="underline" onClick={() => {
          const input = scripts.current.get(scene.id);
          input?.focus(); input?.select();
        }}>Skróć tekst lektora sceny {scene.id}</button>
        {draft.cuts.find(cut => cut.id === scene.id)?.audio && <p className="text-sm">Aby zastąpić wgrane nagranie krótszym tekstem, wybierz „Użyj lektora z tekstu” w tej scenie.</p>}
      </fieldset>)}
    {film && frames > 0 && <CaptionTimingEditor timeline={film.timeline} disabled={Boolean(job)} onChange={updateTiming} rangeEvents={rangeHistoryEvents} />}
    {exportBlockers.length > 0 && <section aria-label="Blokady eksportu"
      className="rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
      <h4 className="font-semibold">Popraw sceny przed eksportem</h4>
      <ul className="mt-2 divide-y divide-amber-200 dark:divide-amber-900">
        {exportBlockers.map(scene => <li key={scene.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-sm">
          <div>
            <span className="font-medium">Scena {scene.id}</span>
            <span className="text-slate-700 dark:text-zinc-200"> · {scene.issues.join(', ')}</span>
          </div>
          {scene.captionSeconds !== undefined && <p>Dostępny czas na napisy · {formatDuration(scene.captionSeconds)} s</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={Boolean(job)} className="rounded px-2 py-1 font-medium underline focus-visible:ring-2 focus-visible:ring-amber-600 disabled:opacity-50"
              aria-label={'Przejdź do sceny ' + scene.id} onClick={() => openSceneSettings(scene.id)}>Przejdź do sceny</button>
            {scene.captionSeconds !== undefined && <button type="button" disabled={Boolean(job)} className="rounded px-2 py-1 font-medium underline"
              onClick={() => captions.current.get(scene.id)?.focus()}>Przejdź do napisów sceny {scene.id}</button>}
          </div>
        </li>)}
      </ul>
    </section>}
    {film && frames > 0 && !olderExport && <button type="button" className="rounded-lg bg-violet-700 px-4 py-2 text-white disabled:opacity-50"
      disabled={Boolean(job) || exportIsBlocked || !readyToExport || mp4Support === 'unsupported'} onClick={() => void renderFilm()}>Eksportuj cały storyboard do MP4</button>}
    {job && job !== 'Zapisywanie w bibliotece' && <p role="status">{job}{job === 'Eksport MP4' && ` · ${percent}%`} {job !== 'Zapisywanie MP4' && <button type="button" className="underline" onClick={() => active.current?.abort()}>{job.startsWith('Generowanie lektora') ? 'Zatrzymaj po tej scenie' : 'Anuluj'}</button>}</p>}
    {downloadPanel}
    {error && <p role="alert">{error}</p>}
  </section>;
}
