'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Player, type PlayerRef } from '@remotion/player';
import { Download, ImagePlus, Loader2, X } from 'lucide-react';
import type { GenerationResult } from '../../types';
import type { BrandVoiceSettings } from '../../types/brand';
import { videoBrand } from './postVideoBrand';
import { PostVideoStoryboard, type PendingStoryboard } from './PostVideoStoryboard';
import { applyVideoTemplate, VIDEO_ICONS, VIDEO_TEMPLATES, type VideoTemplate, type VideoIcon, type VideoSceneLayout } from './postVideoVisuals';
import { measureVideoTextLayout, type VideoTextLayout } from './postVideoLayout';
import { PostVideoComposition } from './PostVideoComposition';
import { PostVideoTracks } from './PostVideoTracks';
import { mp4RenderOptions, useMp4RenderSupport } from './useMp4RenderSupport';
import { legacyExportId, readVideoExport, writeVideoExport, withLocalVideoDeadline, type StoredVideoExport } from './postVideoExportStorage';
import { useAuth } from '@/contexts/AuthContext';
import { saveRemotionExport } from '@/services/videoLibraryService';
import { listRecoverablePostVideoDraftCopies, loadPostVideoDraft, postVideoDraftKey, readPostVideoDraftCopy, savePostVideoDraft, type PostVideoDraft, type VideoDraftSession } from './postVideoDraft';
import {
  buildPostVideoSlides,
  estimateSceneSeconds,
  splitSceneText,
  getPostVideoDimensions,
  getPostVideoDuration,
  captionHasFrame,
  fitCaptionToFrame,
  POST_VIDEO_FPS,
  POST_VIDEO_MAX_CAPTIONS,
  postVideoRenderError,
  parseSubtitleFile,
  type PostVideoCaption,
  type PostVideoAspectRatio,
  type PostVideoSlide,
} from './postVideoModel';

interface PostVideoModalProps {
  post: Pick<GenerationResult, 'id' | 'postText' | 'callToAction' | 'imageUrl'>;
  initialBrandName?: string;
  initialBrandSettings?: Partial<BrandVoiceSettings>;
  initialBackgroundVideoUrl?: string;
  initialBackgroundVideoPath?: string;
  initialAspectRatio?: PostVideoAspectRatio;
  onLibrarySaved?: () => void;
  onClose: () => void;
}

async function imageToDataUrl(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Nie udało się pobrać grafiki.');
  const blob = await response.blob();
  if (!blob.type.startsWith('image/') || blob.size > 10 * 1024 * 1024) {
    throw new Error('Grafika musi być obrazem o rozmiarze do 10 MB.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Nie udało się odczytać grafiki.'));
    reader.readAsDataURL(blob);
  });
}

export default function PostVideoModal(props: PostVideoModalProps) {
  const { user, authLoading } = useAuth();
  const source = JSON.stringify([props.post.id, props.post.postText, props.post.callToAction, props.post.imageUrl,
    props.initialAspectRatio ?? '9:16', props.initialBackgroundVideoPath ?? props.initialBackgroundVideoUrl]);
  const draftKey = postVideoDraftKey(user?.id, source);
  if (typeof document === 'undefined') return null;
  if (authLoading) return <div role="status">Wczytuję konto i szkic wideo…</div>;
  // Escape transformed/overflow-clipped result panels and their stacking contexts.
  return createPortal(<PostVideoDraftEditor key={`${user?.id ?? 'anonymous'}:${source}`} {...props} draftKey={draftKey} />, document.body);
}

type DraftEditorProps = PostVideoModalProps & { draftKey: string | null };

function PostVideoDraftEditor(props: DraftEditorProps) {
  const [selection, setSelection] = useState({ key: props.draftKey, attempt: 0 });
  return <PostVideoDraftLoader key={selection.attempt} {...props} selectedDraftKey={selection.key}
    onSelectDraft={key => setSelection(previous => ({ key, attempt: previous.attempt + 1 }))} />;
}

type SelectedDraftProps = DraftEditorProps & { selectedDraftKey: string | null; onSelectDraft: (key: string) => void };
type DraftRecovery = { draft: PostVideoDraft | null; raw: string | null; failed: boolean };

function PostVideoDraftLoader(props: SelectedDraftProps) {
  const key = props.selectedDraftKey;
  type LoadResult = { copy: Awaited<ReturnType<typeof loadPostVideoDraft>>; failed: boolean };
  const [restored, setRestored] = useState<LoadResult | null>(() => {
    if (!key) return { copy: null, failed: false };
    // Inline drafts also work on browsers without IndexedDB.
    if (typeof indexedDB !== 'undefined') return null;
    try {
      const copy = readPostVideoDraftCopy(key);
      return copy?.draft.durableId ? null : { copy, failed: key !== props.draftKey && !copy };
    } catch { return { copy: null, failed: true }; }
  });
  const [attempt, setAttempt] = useState(0);
  const [readFailed, setReadFailed] = useState(false);
  useEffect(() => {
    if (!key || restored) return;
    let active = true;
    void loadPostVideoDraft(key).then(copy => {
      if (active) setRestored({ copy, failed: key !== props.draftKey && !copy });
    }, () => { if (active) setReadFailed(true); });
    return () => { active = false; };
  }, [key, props.draftKey, restored, attempt]);
  if (!restored) return (
    <div className="fixed inset-0 z-[110] grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Odzyskiwanie szkicu wideo">
      <div className="space-y-3 rounded-xl bg-white p-5 text-violet-950">
        <p role="status">{readFailed ? 'Nie udało się odczytać pełnego szkicu wideo.' : 'Wczytuję szkic wideo z grafikami…'}</p>
        {readFailed && <button type="button" className="min-h-11 px-3 underline" onClick={() => { setReadFailed(false); setAttempt(value => value + 1); }}>Ponów odczyt</button>}
        <button type="button" className="min-h-11 px-3 underline" onClick={props.onClose}>Zamknij</button>
      </div>
    </div>
  );
  return <PostVideoEditor {...props} recovery={{ draft: restored.copy?.draft ?? null, raw: restored.copy?.raw ?? null, failed: restored.failed }} />;
}

function isPrivateBackground(url: string | null | undefined, path?: string) {
  if (!url || !path) return false;
  try { return decodeURIComponent(new URL(url).pathname).endsWith(`/object/sign/private-post-videos/${path}`); }
  catch { return false; }
}

function PostVideoEditor({ post, initialBrandName = '', initialBrandSettings, initialBackgroundVideoUrl, initialBackgroundVideoPath, initialAspectRatio = '9:16', onLibrarySaved, onClose, draftKey, selectedDraftKey, onSelectDraft, recovery }: SelectedDraftProps & { recovery: DraftRecovery }) {
  const previewRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<PlayerRef>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<VideoTemplate | null>(null);
  const { user } = useAuth();
  const draftSession = useRef<VideoDraftSession | null>(selectedDraftKey ? { key: selectedDraftKey, expected: recovery.raw, materialized: recovery.draft ? JSON.stringify(recovery.draft) : undefined } : null);
  const [slides, setSlides] = useState<PostVideoSlide[]>(() => recovery.draft?.slides ?? buildPostVideoSlides(post));
  const [pendingStoryboard, setPendingStoryboard] = useState<PendingStoryboard | null>(recovery.draft?.pendingStoryboard ?? null);
  const [beforeStoryboard, setBeforeStoryboard] = useState<PostVideoSlide[] | null>(null);
  const [captions, setCaptions] = useState<PostVideoCaption[]>(recovery.draft?.captions ?? []);
  const [captionsBeforeImport, setCaptionsBeforeImport] = useState(recovery.draft?.captionsBeforeImport);
  const [pendingCaptionImport, setPendingCaptionImport] = useState<{ name: string; captions: PostVideoCaption[] } | null>(null);
  const [aspectRatio, setAspectRatio] = useState(recovery.draft?.aspectRatio ?? initialAspectRatio);
  const captionImportRequest = useRef(0);
  const [brandName, setBrandName] = useState(recovery.draft?.brandName ?? initialBrandName);
  const [brand, setBrand] = useState(() => recovery.draft?.brand ?? videoBrand(initialBrandSettings));
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(recovery.draft?.imageDataUrl ?? null);
  const [backgroundVideoUrl, setBackgroundVideoUrl] = useState<string | null>(() => {
    const recoveredUrl = recovery.draft?.backgroundVideoUrl;
    if (!recovery.draft || isPrivateBackground(recoveredUrl, initialBackgroundVideoPath)) return initialBackgroundVideoUrl ?? null;
    return recoveredUrl ?? null;
  });
  const mediaReads = useRef(new Map<string, symbol>());
  const [imageLoading, setImageLoading] = useState(!recovery.draft && Boolean(post.imageUrl));
  const [draftMessage, setDraftMessage] = useState<string | null>(null);
  const [draftSaveFailed, setDraftSaveFailed] = useState(false);
  const [draftSavePending, setDraftSavePending] = useState(false);
  const draftSaveTask = useRef<Promise<void> | null>(null);
  const [draftSaveRevision, setDraftSaveRevision] = useState(0);
  const [confirmClose, setConfirmClose] = useState(false);
  const [draftCopies, setDraftCopies] = useState<Awaited<ReturnType<typeof listRecoverablePostVideoDraftCopies>>>([]);
  const [activeDraftKey, setActiveDraftKey] = useState(selectedDraftKey);
  const [imageMessage, setImageMessage] = useState<string | null>(null);
  const [captionMessage, setCaptionMessage] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [exportStale, setExportStale] = useState(false);
  const [downloadBytes, setDownloadBytes] = useState(0);
  const [recoveredExport, setRecoveredExport] = useState<StoredVideoExport | null>(null);
  const [localCopy, setLocalCopy] = useState<{ blob: Blob; fingerprint: string; id: string } | null>(null);
  const [localSaveState, setLocalSaveState] = useState<'idle' | 'saving' | 'error'>('idle');
  const localSaveRunning = useRef(false);
  const [playhead, setPlayhead] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [localVideoMessage, setLocalVideoMessage] = useState<string | null>(null);
  const [libraryStatus, setLibraryStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [pendingExport, setPendingExport] = useState<{ file: Blob; id: string; details: { postText: string; brandName: string; backgroundVideoUrl: string | null; captions: PostVideoCaption[] } } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const captionFileRef = useRef<HTMLInputElement>(null);
  const renderController = useRef<AbortController | null>(null);
  const libraryController = useRef<AbortController | null>(null);
  const draggedScene = useRef<string | null>(null);
  const mounted = useRef(true);
  const exportAttempt = useRef(0);
  const videoRevision = useRef<number | null>(null);
  const initialVideoRead = useRef<Promise<StoredVideoExport | null> | null>(null);
  const videoReadFailed = useRef(false);
  const captionsValid = captions.every((caption) => Number.isFinite(caption.startMs) && Number.isFinite(caption.endMs) && caption.startMs >= 0 && caption.endMs > caption.startMs && caption.text.trim().length > 0);
  const durationInFrames = getPostVideoDuration(slides, captions);
  const hasContent = slides.some((slide) => slide.text.trim()) && captionsValid;
  const dimensions = getPostVideoDimensions(aspectRatio);
  const mp4Support = useMp4RenderSupport(dimensions.width, dimensions.height, true);
  const baseProps = useMemo(() => ({ slides: slides.filter((slide) => slide.text.trim()), imageDataUrl, backgroundVideoUrl, brand, brandName: brandName.trim(), aspectRatio, captions: captions.filter((caption) => caption.text.trim() && caption.endMs > caption.startMs) }), [slides, imageDataUrl, backgroundVideoUrl, brand, brandName, aspectRatio, captions]);
  const videoFingerprint = JSON.stringify(baseProps);
  const latestVideoFingerprint = useRef(videoFingerprint);
  useEffect(() => { latestVideoFingerprint.current = videoFingerprint; }, [videoFingerprint]);
  useEffect(() => {
    if (!draftKey) return;
    let active = true;
    const attemptAtStart = exportAttempt.current;
    const read = withLocalVideoDeadline(() => readVideoExport(draftKey)); initialVideoRead.current = read;
    read.then(saved => {
      if (!active) return;
      videoRevision.current = saved?.revision ?? null;
      if (saved && exportAttempt.current === attemptAtStart) {
        setRecoveredExport(saved);
        setDownloadUrl(URL.createObjectURL(saved.blob)); setDownloadBytes(saved.blob.size);
        setExportStale(saved.fingerprint !== latestVideoFingerprint.current);
        setLocalVideoMessage('Odzyskano ostatni film zapisany na tym urządzeniu.');
      }
    }, () => { if (active) { videoReadFailed.current = true; setLocalVideoMessage('Nie udało się odczytać lokalnego filmu. Istniejąca kopia nie będzie nadpisana.'); } });
    return () => { active = false; };
  }, [draftKey]);
  const layoutInput = useMemo(() => ({ slides: baseProps.slides, captions: baseProps.captions, aspectRatio, brandName: baseProps.brandName, fontFamily: brand.fontFamily, hasLogo: Boolean(brand.logoDataUrl) }), [baseProps.slides, baseProps.captions, aspectRatio, baseProps.brandName, brand.fontFamily, brand.logoDataUrl]);
  const [layoutRevision, setLayoutRevision] = useState(0);
  const layoutKey = `${JSON.stringify(layoutInput)}:${layoutRevision}`;
  const [measured, setMeasured] = useState<{ key: string; layout?: VideoTextLayout; error?: string } | null>(null);
  const currentMeasurement = measured?.key === layoutKey ? measured : null;
  const compositionProps = { ...baseProps, textLayout: currentMeasurement?.layout };
  const effectiveDuration = getPostVideoDuration(compositionProps.slides, compositionProps.captions);
  const validationError = postVideoRenderError(slides, captions) ?? currentMeasurement?.error ?? currentMeasurement?.layout?.error ?? null;
  const usingExportPreview = Boolean(downloadUrl && !exportStale);
  const hasMeasuredLayout = Boolean(currentMeasurement?.layout);
  useEffect(() => {
    const player = playerRef.current;
    if (!player?.addEventListener) return;
    const onFrame = (event: { detail: { frame: number } }) => setPlayhead(event.detail.frame * 1000 / POST_VIDEO_FPS);
    player.addEventListener('frameupdate', onFrame);
    return () => player.removeEventListener('frameupdate', onFrame);
  }, [usingExportPreview, hasMeasuredLayout, validationError]);

  const seekPreview = (ms: number) => {
    const frame = Math.min(effectiveDuration - 1, Math.floor(ms * POST_VIDEO_FPS / 1000));
    if (frame < 0) return;
    const video = videoRef.current;
    if (video && Number.isFinite(video.duration)) video.currentTime = Math.min(video.duration, ms / 1000);
    else playerRef.current?.seekTo(frame);
    setPlayhead(ms);
  };

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    if (postVideoRenderError(slides, captions)) return;
    measureVideoTextLayout(layoutInput, controller.signal).then((layout) => { if (active) setMeasured({ key: layoutKey, layout }); }, (cause) => {
      if (active) setMeasured({ key: layoutKey, error: cause instanceof Error ? cause.message : 'Nie udało się sprawdzić układu tekstu.' });
    });
    return () => { active = false; controller.abort(); };
  }, [layoutInput, layoutKey, slides, captions]);

  useEffect(() => {
    if (!draftKey) return;
    let active = true;
    const refresh = () => {
      void listRecoverablePostVideoDraftCopies(draftKey).then(copies => {
        if (active) setDraftCopies(copies);
      }).catch(() => { /* Saving reports storage errors separately. */ });
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(`${draftKey}:conflict:`)) refresh();
    };
    refresh();
    window.addEventListener('storage', onStorage);
    return () => { active = false; window.removeEventListener('storage', onStorage); };
  }, [draftKey]);

  useEffect(() => {
    const session = draftSession.current;
    if (!draftKey || !session || recovery.failed) return;
    let active = true;
    setDraftSavePending(true);
    setDraftMessage('Zapisuję szkic na tym urządzeniu…');
    const draft = { version: 1 as const, slides, captions, captionsBeforeImport, aspectRatio, brandName, brand, imageDataUrl, backgroundVideoUrl, pendingStoryboard };
    const save = async () => {
      try {
        const isCopy = await savePostVideoDraft(draftKey, session, draft);
        if (!active) return;
        setActiveDraftKey(session.key);
        setDraftMessage(isCopy ? 'Zmiany zapisano w osobnej kopii szkicu. Aktualny szkic jest nadal dostępny.' : 'Szkic zapisany na tym urządzeniu. Przy kolejnym otwarciu tego samego posta zostanie przywrócony.');
        setDraftSaveFailed(false);
        if (isCopy) void listRecoverablePostVideoDraftCopies(draftKey).then(copies => {
          if (active) setDraftCopies(copies);
        }).catch(() => {});
      } catch {
        if (!active) return;
        setDraftSaveFailed(true);
        setDraftMessage('Nie udało się zapisać szkicu lokalnie. Nie zamykaj okna, jeśli chcesz zachować edycję. Sprawdź wolne miejsce lub zmniejsz grafikę.');
      } finally {
        if (active) setDraftSavePending(false);
      }
    };
    draftSaveTask.current = save();
    return () => { active = false; };
  }, [draftKey, recovery.failed, slides, captions, captionsBeforeImport, aspectRatio, brandName, brand, imageDataUrl, backgroundVideoUrl, pendingStoryboard, draftSaveRevision]);

  const stopLibrarySave = useCallback(() => {
    libraryController.current?.abort();
    libraryController.current = null;
  }, []);

  useEffect(() => {
    mounted.current = true;
    const reads = mediaReads.current;
    return () => { mounted.current = false; reads.clear(); renderController.current?.abort(); stopLibrarySave(); };
  }, [stopLibrarySave]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  const invalidateExport = useCallback(() => {
    stopLibrarySave();
    setExportStale(true);
    setPendingExport(null);
    setLibraryStatus('idle');
    setLibraryError(null);
  }, [stopLibrarySave]);

  const saveLocal = async (copy: NonNullable<typeof localCopy>) => {
    if (!draftKey || localSaveRunning.current) return;
    localSaveRunning.current = true;
    setLocalSaveState('saving');
    setLocalVideoMessage('Zapisuję kopię na tym urządzeniu…');
    try {
      await initialVideoRead.current?.catch(() => {});
      if (videoReadFailed.current) {
        const existing = await withLocalVideoDeadline(() => readVideoExport(draftKey));
        if (existing) throw new Error('Istniejąca kopia jest chroniona przed nadpisaniem.');
        videoReadFailed.current = false;
      }
      videoRevision.current = await withLocalVideoDeadline(signal =>
        writeVideoExport(draftKey, copy.blob, copy.fingerprint, videoRevision.current, { exportId: copy.id, signal }));
      if (mounted.current) {
        setLocalSaveState('idle');
        setLocalVideoMessage('Film zapisany na tym urządzeniu. Możesz go odzyskać po ponownym otwarciu tego posta.');
      }
    } catch {
      if (mounted.current) {
        setLocalSaveState('error');
        setLocalVideoMessage('Nie potwierdzono lokalnego zapisu filmu. Gotowy plik nadal możesz pobrać w tym oknie.');
      }
    } finally {
      localSaveRunning.current = false;
    }
  };

  const recoveredCurrent = recoveredExport?.fingerprint === videoFingerprint && !exportStale ? recoveredExport : null;
  const persistExport = async () => {
    const exportToSave = pendingExport;
    const recovered = recoveredCurrent;
    if (libraryController.current || renderController.current || (!exportToSave && !recovered)) return;
    if (!user?.id) {
      setLibraryStatus('error');
      setLibraryError('Zaloguj się, aby zapisać gotowy film w bibliotece. Plik nadal możesz pobrać.');
      return;
    }
    const controller = new AbortController();
    libraryController.current = controller;
    setLibraryStatus('saving');
    setLibraryError(null);
    try {
      const details = exportToSave?.details ?? {
        postText: baseProps.slides.map(slide => slide.text).join('\n\n'),
        brandName: baseProps.brandName,
        backgroundVideoUrl: baseProps.backgroundVideoUrl,
        captions: baseProps.captions,
      };
      const exportId = exportToSave?.id ?? recovered!.exportId ?? await legacyExportId(recovered!.blob, recovered!.key);
      controller.signal.throwIfAborted();
      await saveRemotionExport({
        userId: user.id,
        exportId,
        file: exportToSave?.file ?? recovered!.blob,
        aspectRatio,
        postText: details.postText,
        brandName: details.brandName,
        sourceVideoUrl: isPrivateBackground(details.backgroundVideoUrl, initialBackgroundVideoPath) ? null : details.backgroundVideoUrl,
        captions: details.captions,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setLibraryStatus('saved');
      onLibrarySaved?.();
    } catch (cause) {
      if (controller.signal.aborted) return;
      setLibraryStatus('error');
      setLibraryError(cause instanceof Error ? cause.message : 'Nie udało się zapisać filmu w bibliotece. Możesz ponowić zapis bez ponownego renderowania.');
    } finally {
      if (libraryController.current === controller) libraryController.current = null;
    }
  };

  const stopWaitingForLibrarySave = () => {
    stopLibrarySave();
    setLibraryStatus('error');
    setLibraryError('Przerwano oczekiwanie. Możesz ponowić zapis tego samego MP4.');
  };

  const unsavedDraft = draftSavePending || draftSaveFailed || recovery.failed || imageLoading;
  const requestClose = useCallback(() => {
    if (renderController.current) return;
    if (unsavedDraft) setConfirmClose(true);
    else onClose();
  }, [onClose, unsavedDraft]);
  useEffect(() => { closeRef.current?.focus(); }, []);
  useEffect(() => {
    if (!unsavedDraft) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsavedDraft]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (confirmClose) setConfirmClose(false);
        else requestClose();
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], video[controls]') ?? []);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [requestClose, confirmClose]);

  const cancelMediaRead = (slot: string) => {
    mediaReads.current.delete(slot);
    setImageLoading(mediaReads.current.size > 0);
  };
  const loadMedia = useCallback(async (slot: string, source: string | File, apply: (data: string) => void, fail: (error: unknown) => void) => {
    if (renderController.current) return;
    const token = Symbol();
    mediaReads.current.set(slot, token);
    setImageLoading(true);
    const isCurrent = () => mounted.current && mediaReads.current.get(slot) === token;
    let objectUrl: string | undefined;
    try {
      const url = typeof source === 'string' ? source : (objectUrl = URL.createObjectURL(source));
      const data = await imageToDataUrl(url);
      if (isCurrent()) { apply(data); invalidateExport(); }
    } catch (error) {
      if (isCurrent()) fail(error);
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (isCurrent()) {
        mediaReads.current.delete(slot);
        setImageLoading(mediaReads.current.size > 0);
      }
    }
  }, [invalidateExport]);
  useEffect(() => {
    const url = post.imageUrl;
    if (!url || recovery.draft) return;
    let active = true;
    queueMicrotask(() => {
      if (active) void loadMedia('background', url, setImageDataUrl, () =>
        setImageMessage('Nie można użyć grafiki z posta w eksporcie. Możesz dodać plik z komputera albo pobrać wideo bez grafiki.'));
    });
    return () => { active = false; };
  }, [post.imageUrl, recovery.draft, loadMedia]);
  useEffect(() => () => { if (downloadUrl) URL.revokeObjectURL(downloadUrl); }, [downloadUrl]);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    setImageMessage(null);
    void loadMedia('background', file, setImageDataUrl, error =>
      setImageMessage(error instanceof Error ? error.message : 'Nie udało się dodać grafiki.'));
  };

  const handleCaptionFile = async (file: File) => {
    const request = ++captionImportRequest.current;
    const current = () => mounted.current && request === captionImportRequest.current;
    setPendingCaptionImport(null);
    setCaptionMessage('Odczytuję plik napisów…');
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Plik napisów może mieć maksymalnie 2 MB.');
      const parsed = parseSubtitleFile(await file.text());
      if (parsed.length > POST_VIDEO_MAX_CAPTIONS) throw new Error(`Możesz wczytać maksymalnie ${POST_VIDEO_MAX_CAPTIONS} napisów.`);
      const longCaption = parsed.findIndex(caption => caption.text.length > 300);
      if (longCaption >= 0) throw new Error(`Napis nr ${longCaption + 1} przekracza limit 300 znaków.`);
      if (!current()) return;
      setPendingCaptionImport({ name: file.name, captions: parsed });
      setCaptionMessage(null);
    } catch (cause) {
      if (current()) setCaptionMessage(cause instanceof Error ? cause.message : 'Nie udało się wczytać napisów. Użyj pliku SRT lub WebVTT.');
    }
  };

  const applyCaptionImport = () => {
    if (!pendingCaptionImport || renderController.current) return;
    setCaptionsBeforeImport(captions);
    setCaptions(pendingCaptionImport.captions);
    setCaptionMessage(`Wczytano ${pendingCaptionImport.captions.length} napisów. Możesz poprawić tekst i czasy przed eksportem.`);
    setPendingCaptionImport(null);
    invalidateExport();
  };

  const undoCaptionImport = () => {
    if (!captionsBeforeImport || renderController.current) return;
    setCaptions(captionsBeforeImport);
    setCaptionsBeforeImport(undefined);
    setCaptionMessage('Cofnięto import napisów.');
    invalidateExport();
  };

  const editCaptions = (update: (current: PostVideoCaption[]) => PostVideoCaption[]) => {
    setCaptionsBeforeImport(undefined);
    setCaptions(update);
    invalidateExport();
  };

  const addCaption = () => {
    if (captions.length >= POST_VIDEO_MAX_CAPTIONS) {
      setCaptionMessage(`Film może mieć maksymalnie ${POST_VIDEO_MAX_CAPTIONS} napisów.`);
      return;
    }
    const startMs = captions.reduce((latest, caption) => Math.max(latest, caption.endMs), 0);
    const newCaption = { id: crypto.randomUUID(), startMs, endMs: startMs + 2000, text: '' };
    editCaptions(current => [...current, newCaption]);
    setCaptionMessage(null);
  };

  const handleDownload = async () => {
    if (mp4Support === 'unsupported' || validationError || rendering || imageLoading || mediaReads.current.size || renderController.current || localSaveRunning.current) return;
    const controller = new AbortController();
    exportAttempt.current++;
    renderController.current = controller;
    setError(null);
    setProgress(0);
    // Keep the last rendered file until the replacement is successfully ready.
    // Library status/retry data still belong to the old attempt.
    stopLibrarySave();
    setPendingExport(null);
    setLibraryStatus('idle');
    setLibraryError(null);
    setRendering(true);
    try {
      // Give the current edit time to commit before the renderer starts.
      await draftSaveTask.current;
      controller.signal.throwIfAborted();
      // Recheck at click time after font readiness; never render a stale/estimated layout.
      const textLayout = await measureVideoTextLayout(layoutInput, controller.signal);
      controller.signal.throwIfAborted();
      if (textLayout.error) throw new Error(textLayout.error);
      const renderProps = { ...compositionProps, textLayout };
      const { canRenderMediaOnWeb, renderMediaOnWeb } = await import('@remotion/web-renderer');
      controller.signal.throwIfAborted();
      const support = await canRenderMediaOnWeb({
        ...mp4RenderOptions(true), width: dimensions.width, height: dimensions.height,
      });
      controller.signal.throwIfAborted();
      if (!support.canRender) {
        throw new Error('Ta przeglądarka nie obsługuje eksportu MP4. Spróbuj w aktualnym Chrome lub Firefox.');
      }
      const lastFrameTimestamp = Math.round((effectiveDuration - 1) / POST_VIDEO_FPS * 1_000_000);
      const lastFrameDuration = Math.round(effectiveDuration / POST_VIDEO_FPS * 1_000_000) - lastFrameTimestamp;
      const result = await renderMediaOnWeb({
        composition: {
          id: 'PostVideo',
          component: PostVideoComposition,
          fps: POST_VIDEO_FPS,
          width: dimensions.width,
          height: dimensions.height,
          durationInFrames: effectiveDuration,
          defaultProps: renderProps,
        },
        inputProps: renderProps,
        container: 'mp4',
        videoCodec: 'h264',
        muted: true,
        // The MP4 muxer infers earlier durations from the next timestamp.
        // The final frame has no successor, so supply its duration explicitly.
        onFrame: frame => frame.timestamp === lastFrameTimestamp && frame.duration !== lastFrameDuration
          ? new VideoFrame(frame, { timestamp: frame.timestamp, duration: lastFrameDuration })
          : frame,
        signal: controller.signal,
        onProgress: ({ progress: value }) => { if (mounted.current && !controller.signal.aborted) setProgress(Math.round(value * 100)); },
      });
      const blob = await result.getBlob();
      controller.signal.throwIfAborted();
      if (blob.size === 0 || await blob.slice(4, 8).text() !== 'ftyp') {
        throw new Error('Eksport nie utworzył poprawnego pliku MP4. Spróbuj ponownie.');
      }
      controller.signal.throwIfAborted();
      if (!mounted.current) return;
      setDownloadBytes(blob.size);
      setDownloadUrl(URL.createObjectURL(blob));
      setExportStale(false);
      const nextExport = {
        file: blob,
        id: crypto.randomUUID(),
        details: {
          postText: compositionProps.slides.map((slide) => slide.text).join('\n\n'),
          brandName: compositionProps.brandName,
          backgroundVideoUrl: compositionProps.backgroundVideoUrl,
          captions: compositionProps.captions,
        },
      };
      setPendingExport(nextExport);
      setRecoveredExport(null);
      if (draftKey) {
        const copy = { blob: new Blob([blob], { type: 'video/mp4' }), fingerprint: videoFingerprint, id: nextExport.id };
        setLocalCopy(copy);
        void saveLocal(copy);
      }
    } catch (cause) {
      if (mounted.current) setError(controller.signal.aborted ? 'Render anulowany. Szkic pozostał bez zmian.' : cause instanceof Error ? cause.message : 'Nie udało się wyeksportować wideo.');
    } finally {
      renderController.current = null;
      if (mounted.current) setRendering(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-[#161126]/80 p-3 backdrop-blur-sm sm:p-6" role="presentation">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="post-video-title" className="flex max-h-[calc(100dvh-24px)] w-full max-w-5xl flex-col overflow-hidden rounded-[28px] border border-violet-200 bg-[#fcfaff] shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-violet-100 px-5 py-4 sm:px-7">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#7046d5]">Wideo z posta</p>
            <h2 id="post-video-title" className="mt-1 text-xl font-bold text-[#21183a] sm:text-2xl">Zamień treść w krótki film</h2>
            <p className="mt-1 text-sm text-[#655d79]">Edytuj sceny, obejrzyj podgląd i pobierz MP4. Bez generowania nowych grafik i bez pobierania kredytów.</p>
          </div>
          <button ref={closeRef} type="button" onClick={requestClose} disabled={rendering} aria-label="Zamknij tworzenie wideo" className="rounded-xl p-2 text-[#655d79] hover:bg-violet-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5] disabled:opacity-50"><X size={20} /></button>
        </div>

        <div className="grid min-h-0 flex-1 gap-6 overflow-y-auto p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(280px,400px)]">
          <div className="min-w-0 space-y-5">
            <div>
              <h3 className="font-semibold text-[#21183a]">Sceny filmu</h3>
              <p className="mt-1 text-xs text-[#655d79]">Treść podzielono bez skracania. Czas nowych scen oszacowano według tempa czytania; możesz go poprawić. Limit filmu: 60 s.</p>
              <p role="status" className="mt-2 text-xs text-[#655d79]">{recovery.failed ? 'Nie udało się odczytać szkicu. Poprzedni zapis nie zostanie nadpisany.' : !draftKey ? 'Zaloguj się, aby włączyć lokalne odzyskiwanie szkicu.' : draftMessage}</p>
              {draftSaveFailed && <button type="button" className="mt-1 min-h-11 px-2 text-sm underline" onClick={() => setDraftSaveRevision(value => value + 1)}>Ponów zapis szkicu</button>}
              {recovery.draft && <p className="mt-1 text-xs text-[#7046d5]">Przywrócono zapisany szkic.</p>}
              {draftKey && draftCopies.length > 0 && <section aria-label="Wersje szkicu filmu" className="mt-3 rounded-xl border border-violet-200 p-3 text-sm">
                <p className="font-semibold">Kopie szkicu</p>
                <ul className="mt-1 space-y-1">
                  {draftCopies.map((copy, index) => <li key={copy.key}>
                    <button type="button" disabled={rendering || draftSavePending || draftSaveFailed || copy.key === activeDraftKey}
                      onClick={() => onSelectDraft(copy.key)} className="min-h-11 text-violet-800 underline disabled:opacity-60">
                      Otwórz kopię konfliktu {index + 1}
                    </button>
                    <p className="break-words text-xs text-[#655d79]">{(copy.draft.captions.find(cue => cue.text.trim())?.text || copy.draft.slides[0]?.text || '').slice(0, 100)}</p>
                  </li>)}
                </ul>
                {activeDraftKey !== draftKey && <button type="button" disabled={rendering || draftSavePending || draftSaveFailed}
                  onClick={() => onSelectDraft(draftKey)} className="mt-1 min-h-11 text-violet-800 underline disabled:opacity-60">Otwórz aktualny szkic</button>}
              </section>}

            </div>
            <PostVideoStoryboard slides={slides} initialPlan={pendingStoryboard} onPlanChange={setPendingStoryboard} disabled={rendering || imageLoading} onApply={(next) => { setBeforeStoryboard(slides); setSlides(next); invalidateExport(); }} />
            {beforeStoryboard && <button type="button" disabled={rendering} className="min-h-11 rounded-lg border border-violet-300 px-3 text-sm text-violet-800" onClick={() => { setSlides(beforeStoryboard); setBeforeStoryboard(null); invalidateExport(); }}>Cofnij zastosowanie storyboardu</button>}
            <label className="block text-sm font-semibold text-[#342953]">
              Nazwa marki w filmie
              <input value={brandName} onChange={(event) => { setBrandName(event.target.value); invalidateExport(); }} maxLength={36} disabled={rendering} className="mt-2 w-full rounded-2xl border border-violet-200 bg-white p-3 font-normal text-[#21183a] outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5] disabled:opacity-60" />
            </label>
            <fieldset disabled={rendering} className="flex min-w-0 flex-wrap gap-3 rounded-xl border border-violet-200 bg-white p-3 text-sm text-[#342953] [&_input]:text-[#342953] [&_select]:bg-white [&_select]:text-[#342953]">
              <legend>Wygląd filmu · bez AI</legend>
              <label className="flex items-center gap-2">Proporcje filmu
                <select value={aspectRatio} disabled={rendering} onChange={event => {
                  const next = event.target.value as PostVideoAspectRatio;
                  if (next === aspectRatio || renderController.current) return;
                  setAspectRatio(next);
                  invalidateExport();
                }} className="min-h-11 rounded-lg border border-violet-200 px-2">
                  <option value="9:16">Pion 9:16</option>
                  <option value="16:9">Poziom 16:9</option>
                </select>
              </label>
              <label>Tło <input type="color" aria-label="Kolor tła filmu" value={brand.background} onChange={(e) => { setBrand({ ...brand, background: e.target.value }); invalidateExport(); }} /></label>
              <label>Akcent <input type="color" aria-label="Kolor akcentu filmu" value={brand.accent} onChange={(e) => { setBrand({ ...brand, accent: e.target.value }); invalidateExport(); }} /></label>
              <label>Krój pisma <select value={brand.fontFamily} onChange={(e) => { setBrand({ ...brand, fontFamily: e.target.value as typeof brand.fontFamily }); invalidateExport(); }}>{(['Arial', 'Georgia', 'Verdana'] as const).map((font) => <option key={font}>{font}</option>)}</select></label>
              <label>Logo filmu <input type="file" accept="image/*" onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (!file) return;
                setError(null);
                void loadMedia('logo', file, data => setBrand(current => ({ ...current, logoDataUrl: data })), () => setError('Nie udało się wczytać logo. Wybierz obraz do 10 MB.'));
              }} /></label>
              {initialBrandSettings?.logoUrl && <button type="button" onClick={() => {
                setError(null);
                void loadMedia('logo', initialBrandSettings.logoUrl!, data => setBrand(current => ({ ...current, logoDataUrl: data })), () => setError('Nie udało się pobrać logo marki. Wgraj plik ręcznie.'));
              }}>Wczytaj logo z Brand Voice</button>}
              {brand.logoDataUrl && <button type="button" onClick={() => { cancelMediaRead('logo'); setBrand(current => ({ ...current, logoDataUrl: null })); invalidateExport(); }}>Usuń logo filmu</button>}
            </fieldset>
            <fieldset disabled={rendering} className="rounded-xl border border-violet-200 bg-white p-3 text-sm text-[#342953]">
              <legend>Szablony scen · bez AI</legend>
              <p>Zmieniają układ i ikony, nie tekst ani czas. Zdjęcia dodajesz samodzielnie.</p>
              <div className="mt-2 flex flex-wrap gap-2">{Object.entries(VIDEO_TEMPLATES).map(([key, title]) => <button type="button" key={key} aria-pressed={selectedTemplate === key} className={`min-h-11 rounded-lg border px-3 ${selectedTemplate === key ? 'border-violet-700 bg-violet-100 text-violet-900' : 'border-violet-200'}`} onClick={() => { setSelectedTemplate(key as VideoTemplate); setSlides((current) => applyVideoTemplate(current, key as VideoTemplate)); invalidateExport(); }}>{title}{selectedTemplate === key ? ' ✓' : ''}</button>)}</div>
            </fieldset>
            {slides.map((slide, index) => (
              <div key={slide.id} className="block text-sm font-semibold text-[#342953]">
                <fieldset disabled={rendering} className="mb-2 flex min-w-0 flex-wrap gap-3 rounded-xl border border-violet-200 bg-white p-3 [&_select]:bg-white [&_select]:text-[#342953]">
                  <legend>Obraz i ikona sceny {index + 1}</legend>
                  <button type="button" className="min-h-11 rounded-lg border border-violet-200 px-3 text-violet-800" onClick={() => { playerRef.current?.seekTo(slides.slice(0, index).filter((item) => item.text.trim()).reduce((frames, item) => frames + Math.round((item.durationSeconds ?? 4) * POST_VIDEO_FPS), 0) + 24); previewRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' }); previewRef.current?.focus({ preventScroll: true }); }}>Podgląd sceny {index + 1}</button>
                  <label>Układ sceny {index + 1}<select value={slide.layout ?? 'classic'} onChange={(e) => { setSlides((current) => current.map((item) => item.id === slide.id ? { ...item, layout: e.target.value as VideoSceneLayout } : item)); invalidateExport(); }}><option value="classic">Tekst i ikona</option><option value="background">Zdjęcie w tle</option><option value="split">Zdjęcie obok tekstu</option></select></label>
                  <label>Ikona sceny {index + 1}<select value={slide.icon ?? 'none'} onChange={(e) => { setSlides((current) => current.map((item) => item.id === slide.id ? { ...item, icon: e.target.value as VideoIcon } : item)); invalidateExport(); }}>{Object.entries(VIDEO_ICONS).map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select></label>
                  <label>Zdjęcie sceny {index + 1}<input type="file" accept="image/*" onChange={event => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = '';
                    if (!file) return;
                    setError(null);
                    void loadMedia(`scene:${slide.id}`, file, data => setSlides(current => current.map(item => item.id === slide.id ? { ...item, imageDataUrl: data } : item)), () => setError('Nie udało się wczytać zdjęcia sceny. Wybierz obraz do 10 MB.'));
                  }} /></label>
                  {slide.imageDataUrl && <button type="button" onClick={() => { cancelMediaRead(`scene:${slide.id}`); setSlides(current => current.map(item => item.id === slide.id ? { ...item, imageDataUrl: null } : item)); invalidateExport(); }}>Usuń zdjęcie sceny {index + 1}</button>}
                  {slide.layout === 'split' && !slide.imageDataUrl && <p className="w-full text-xs">Dodaj zdjęcie tej sceny, aby włączyć podział kadru. Do tego czasu tekst zajmuje cały obszar.</p>}
                </fieldset>
                <label>
                {index + 1}. {slide.label}
                <textarea
                  value={slide.text}
                  onChange={(event) => { setSlides((current) => current.map((item) => item.id === slide.id ? { ...item, text: event.target.value } : item)); invalidateExport(); }}
                  maxLength={220}
                  rows={3}
                  disabled={rendering}
                  className="mt-2 w-full resize-y rounded-2xl border border-violet-200 bg-white p-3 font-normal text-[#21183a] outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5] disabled:opacity-60"
                />
                </label>
                {slide.visualBrief && <p className="mt-2 text-xs font-normal">Plan obrazu: {slide.visualBrief}</p>}
                {slide.originalText && <details className="mt-2 text-xs font-normal"><summary>Oryginalna treść sprzed storyboardu</summary><p className="whitespace-pre-wrap">{slide.originalText}</p></details>}
                <label className="mt-2 block text-xs">Czas sceny {index + 1} (sekundy)
                  <input type="number" min={2} max={15} step={0.5} value={slide.durationSeconds ?? 4} disabled={rendering} onChange={(e) => { setSlides((current) => current.map((item) => item.id === slide.id ? { ...item, durationSeconds: Number(e.target.value) } : item)); invalidateExport(); }} className="ml-2 w-20 rounded border border-violet-200 bg-white p-2 text-[#342953]" />
                </label>
                <button type="button" disabled={rendering} onClick={() => { setSlides((current) => current.map((item) => item.id === slide.id ? { ...item, durationSeconds: estimateSceneSeconds(item.text) } : item)); invalidateExport(); }} className="mt-1 text-xs text-violet-700">Dopasuj czas do tekstu</button>
                {slide.text.length > 140 && <button type="button" disabled={rendering} onClick={() => { setSlides((current) => current.flatMap((item) => item.id === slide.id ? splitSceneText(item.text).map((text, part) => ({ ...item, id: `${item.id}-${crypto.randomUUID()}-${part}`, text, durationSeconds: estimateSceneSeconds(text) })) : [item])); invalidateExport(); }} className="ml-3 text-xs text-violet-700">Podziel długą scenę</button>}
              </div>
            ))}
            <section className="rounded-2xl border border-violet-200 bg-white p-4" aria-label="Oś czasu filmu">
              <h3 className="font-semibold text-[#21183a]">Oś czasu</h3>
              <p className="mt-1 text-xs text-[#655d79]">Przeciągnij scenę, aby zmienić kolejność, albo użyj strzałek. Suwaki zmieniają czas i długość; przycisk przenosi podgląd.</p>
              <PostVideoTracks slides={baseProps.slides} captions={captions} disabled={rendering} playheadMs={playhead} seekDisabled={!usingExportPreview && (!currentMeasurement?.layout || Boolean(validationError))} onSeek={seekPreview} onCaptionChange={(id, startMs, endMs) => { editCaptions(current => current.map(item => item.id === id ? { ...item, startMs, endMs } : item)); }} />
              <div role="group" aria-label="Sceny na osi czasu" className="mt-3 flex gap-2 overflow-x-auto pb-2">
                {baseProps.slides.map((slide, index) => <div key={slide.id} draggable={!rendering} onDragStart={() => { draggedScene.current = slide.id; }} onDragEnd={() => { draggedScene.current = null; }} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); const id = draggedScene.current; draggedScene.current = null; if (!id || id === slide.id || rendering) return; setSlides(current => { const from = current.findIndex(item => item.id === id), to = current.findIndex(item => item.id === slide.id); if (from < 0 || to < 0) return current; const copy = [...current]; const [moved] = copy.splice(from, 1); copy.splice(to, 0, moved); return copy; }); invalidateExport(); }} className="w-44 shrink-0 rounded-lg border border-violet-200 p-2 text-xs text-[#342953]">
                  <button type="button" disabled={rendering || !currentMeasurement?.layout} onClick={() => playerRef.current?.seekTo(baseProps.slides.slice(0, index).reduce((sum, item) => sum + Math.round((item.durationSeconds ?? 4) * POST_VIDEO_FPS), 0))} className="min-h-11 w-full">Scena {index + 1} · {slide.durationSeconds ?? 4} s</button>
                  <div className="flex gap-2">{([-1, 1] as const).map(direction => <button key={direction} type="button" aria-label={`${direction < 0 ? 'Przesuń wcześniej' : 'Przesuń później'} scenę ${index + 1}`} disabled={rendering || !baseProps.slides[index + direction]} onClick={() => { const target = baseProps.slides[index + direction]; if (!target) return; setSlides(current => { const from = current.findIndex(item => item.id === slide.id), to = current.findIndex(item => item.id === target.id); if (from < 0 || to < 0) return current; const copy = [...current]; [copy[from], copy[to]] = [copy[to], copy[from]]; return copy; }); invalidateExport(); }} className="min-h-11 min-w-11 rounded border border-violet-200">{direction < 0 ? '←' : '→'}</button>)}</div>
                  <label className="block">Długość <input aria-label={`Długość sceny ${index + 1} na osi`} type="range" min="2" max="15" step="0.5" value={slide.durationSeconds ?? 4} disabled={rendering} onChange={event => { const value = Number(event.target.value); setSlides(current => current.map(item => item.id === slide.id ? { ...item, durationSeconds: value } : item)); invalidateExport(); }} className="w-full" /></label>
                </div>)}
              </div>
              {captions.length > 0 && <div role="group" aria-label="Napisy na osi czasu" className="mt-1 flex gap-2 overflow-x-auto pb-2">{captions.map((cue, index) => <div key={cue.id} className="w-48 shrink-0 rounded-lg border border-violet-200 bg-violet-50 p-2 text-xs text-[#342953]">
                <button type="button" disabled={rendering || !currentMeasurement?.layout || !Number.isFinite(cue.startMs) || cue.startMs < 0} onClick={() => playerRef.current?.seekTo(Math.floor(cue.startMs / 1000 * POST_VIDEO_FPS))} className="min-h-11 w-full">Napis {index + 1} · {cue.startMs / 1000} s</button>
                <label className="block">Początek <input aria-label={`Początek napisu ${index + 1} na osi`} type="range" min="0" max={Math.max(0, 60 - (cue.endMs - cue.startMs) / 1000)} step="0.1" value={cue.startMs / 1000} disabled={rendering || cue.endMs <= cue.startMs || cue.endMs > 60000} onChange={event => { const start = Number(event.target.value) * 1000; editCaptions(current => current.map(item => item.id === cue.id ? { ...item, startMs: start, endMs: start + item.endMs - item.startMs } : item)); }} className="w-full" /></label>
                <label className="block">Koniec <input aria-label={`Koniec napisu ${index + 1} na osi`} type="range" min={Math.min(60, cue.startMs / 1000 + 0.1)} max="60" step="0.1" value={cue.endMs / 1000} disabled={rendering || cue.startMs < 0 || cue.startMs >= 60000} onChange={event => { const end = Number(event.target.value) * 1000; editCaptions(current => current.map(item => item.id === cue.id ? { ...item, endMs: end } : item)); }} className="w-full" /></label>
              </div>)}</div>}
            </section>
            <section className="rounded-2xl border border-violet-200 bg-white p-4" aria-labelledby="post-video-captions-title">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 id="post-video-captions-title" className="font-semibold text-[#21183a]">Napisy · opcjonalnie</h3>
                  <p className="mt-1 text-xs text-[#655d79]">Importuj SRT/WebVTT albo dodaj i ustaw napisy ręcznie. Tekst pozostaje edytowalny.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input ref={captionFileRef} type="file" accept=".srt,.vtt,application/x-subrip,text/vtt" className="sr-only" aria-label="Wybierz plik napisów SRT lub WebVTT" disabled={rendering} onChange={event => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = '';
                    if (file) void handleCaptionFile(file);
                  }} />
                  <button type="button" onClick={() => captionFileRef.current?.click()} disabled={rendering} className="min-h-10 rounded-xl border border-violet-300 px-3 text-xs font-semibold text-[#7046d5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5] disabled:opacity-50">Importuj SRT/VTT</button>
                  <button type="button" onClick={addCaption} disabled={rendering} className="min-h-10 rounded-xl bg-[#f4f0ff] px-3 text-xs font-semibold text-[#7046d5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5] disabled:opacity-50">Dodaj napis</button>
                </div>
              </div>
              {captionMessage && <p className="mt-3 text-xs text-[#655d79]" role="status">{captionMessage}</p>}
              {pendingCaptionImport && <div role="region" aria-label="Podgląd importu napisów" className="mt-3 space-y-2 rounded-xl border border-violet-200 p-3 text-sm">
                <p className="break-words font-semibold">{pendingCaptionImport.name}</p>
                <p>Nowe napisy: {pendingCaptionImport.captions.length}. Do zastąpienia: {captions.length}.</p>
                <ul className="space-y-1 text-xs text-[#655d79]">
                  {pendingCaptionImport.captions.slice(0, 2).map(cue => <li key={cue.id} className="whitespace-pre-line break-words">{cue.startMs / 1000}–{cue.endMs / 1000} s · {cue.text}</li>)}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={rendering} onClick={applyCaptionImport} className="min-h-11 rounded-xl bg-violet-700 px-3 font-semibold text-white disabled:opacity-50">Zastosuj import</button>
                  <button type="button" disabled={rendering} onClick={() => setPendingCaptionImport(null)} className="min-h-11 rounded-xl border border-violet-200 px-3">Anuluj import</button>
                </div>
              </div>}
              {captionsBeforeImport && <button type="button" disabled={rendering} onClick={undoCaptionImport} className="mt-2 min-h-11 px-2 text-sm font-semibold text-violet-700 underline disabled:opacity-50">Cofnij import</button>}

              {captions.length > 0 && <div className="mt-3 space-y-3">
                {captions.map((caption, index) => (
                  <div key={caption.id} className="grid gap-2 rounded-xl border border-violet-100 bg-[#fcfaff] p-3 sm:grid-cols-[minmax(0,1fr)_88px_88px_auto] sm:items-end">
                    <label className="text-xs font-semibold text-[#342953]">Napisy {index + 1}
                      <textarea value={caption.text} rows={2} maxLength={300} disabled={rendering} onChange={(event) => { editCaptions(current => current.map((item) => item.id === caption.id ? { ...item, text: event.target.value } : item)); }} className="mt-1 w-full resize-y rounded-lg border border-violet-200 bg-white p-2 text-sm font-normal text-[#21183a] outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5]" />
                    </label>
                    <label className="text-xs font-semibold text-[#342953]">Od (s)
                      <input type="number" min="0" step="0.1" value={caption.startMs / 1000} disabled={rendering} onChange={(event) => { editCaptions(current => current.map((item) => item.id === caption.id ? { ...item, startMs: Number(event.target.value) * 1000 } : item)); }} className="mt-1 w-full rounded-lg border border-violet-200 bg-white p-2 text-sm font-normal text-[#21183a] outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5]" />
                    </label>
                    <label className="text-xs font-semibold text-[#342953]">Do (s)
                      <input type="number" min="0" step="0.1" value={caption.endMs / 1000} disabled={rendering} onChange={(event) => { editCaptions(current => current.map((item) => item.id === caption.id ? { ...item, endMs: Number(event.target.value) * 1000 } : item)); }} className="mt-1 w-full rounded-lg border border-violet-200 bg-white p-2 text-sm font-normal text-[#21183a] outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5]" />
                    </label>
                    {caption.endMs > caption.startMs && caption.startMs >= 0 && caption.endMs <= 60000 && !captionHasFrame(caption) && <button type="button" disabled={rendering}
                      onClick={() => editCaptions(current => current.map(item => item.id === caption.id ? fitCaptionToFrame(item) : item))}
                      className="min-h-11 px-2 text-sm text-violet-800 underline">Dopasuj napis {index + 1} do klatki</button>}
                    <button type="button" onClick={() => { editCaptions(current => current.filter((item) => item.id !== caption.id)); }} disabled={rendering} aria-label={`Usuń napis ${index + 1}`} className="min-h-10 rounded-lg px-2 text-xs font-semibold text-[#655d79] underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5]">Usuń</button>
                  </div>
                ))}
                {!captionsValid && <p role="alert" className="text-xs text-red-700">Każdy napis musi mieć treść i prawidłowy czas końcowy późniejszy niż początkowy.</p>}
              </div>}
            </section>
            <div className="rounded-2xl border border-violet-200 bg-[#f4f0ff] p-4">
              {backgroundVideoUrl && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-white px-3 py-2 text-sm text-[#342953]">
                  <span className="inline-flex items-center gap-2"><span aria-hidden="true">▶</span> Kadr Veo jest tłem filmu</span>
                  <button type="button" onClick={() => { setBackgroundVideoUrl(null); invalidateExport(); }} disabled={rendering} className="min-h-9 rounded-lg px-2 text-xs font-semibold text-[#7046d5] underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5]">Usuń tło wideo</button>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <input ref={fileRef} type="file" accept="image/*" className="sr-only" aria-label="Wybierz grafikę do wideo" onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; handleFile(file); }} />
                <button type="button" onClick={() => fileRef.current?.click()} disabled={rendering} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#7046d5] bg-white px-4 text-sm font-bold text-[#7046d5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5] disabled:opacity-50"><ImagePlus size={17} /> {imageDataUrl ? 'Zmień grafikę' : 'Dodaj grafikę'}</button>
                {imageDataUrl && <button type="button" onClick={() => { cancelMediaRead('background'); setImageDataUrl(null); invalidateExport(); }} disabled={rendering} className="min-h-11 px-2 text-sm text-[#655d79] underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5]">Usuń grafikę</button>}
              </div>
              {imageLoading && <p className="mt-2 text-xs text-[#655d79]" role="status">Przygotowuję grafikę…</p>}
              {imageMessage && <p className="mt-2 text-xs text-amber-800" role="status">{imageMessage}</p>}
            </div>
          </div>

          <div ref={previewRef} tabIndex={-1} className="min-w-0 scroll-mt-4 outline-none">
            <h3 className="mb-3 font-semibold text-[#21183a]">Podgląd · {aspectRatio} · {Math.round(effectiveDuration / POST_VIDEO_FPS)} s</h3>
            <div className={`mx-auto w-full overflow-hidden rounded-[24px] border-4 border-[#281f45] bg-[#281f45] shadow-xl ${aspectRatio === '16:9' ? 'max-w-[480px]' : 'max-w-[320px]'}`}>
              {downloadUrl && !exportStale && <video ref={videoRef} onTimeUpdate={event => setPlayhead(event.currentTarget.currentTime * 1000)} src={downloadUrl} controls className="w-full" style={{ aspectRatio: `${dimensions.width} / ${dimensions.height}` }} aria-label="Podgląd gotowego pliku MP4" />}
              {hasContent && !validationError && !currentMeasurement && (!downloadUrl || exportStale) && <p role="status" className="p-4 text-sm text-[#655d79]">Mierzę tekst i sprawdzam bezpieczne obszary napisów…</p>}
              {hasContent && !validationError && currentMeasurement?.layout && (!downloadUrl || exportStale) && (
                <Player
                  ref={playerRef}
                  component={PostVideoComposition}
                  inputProps={compositionProps}
                  durationInFrames={effectiveDuration}
                  fps={POST_VIDEO_FPS}
                  compositionWidth={dimensions.width}
                  compositionHeight={dimensions.height}
                  controls
                  style={{ width: '100%', aspectRatio: `${dimensions.width} / ${dimensions.height}` }}
                />
              )}
              {(!hasContent || validationError) && (!downloadUrl || exportStale) && <div className="flex items-center justify-center bg-violet-100 p-6 text-center text-sm text-[#655d79]" style={{ aspectRatio: `${dimensions.width} / ${dimensions.height}` }}>{validationError || 'Wpisz tekst przynajmniej jednej sceny.'}</div>}
            </div>
            <p className="mt-3 text-center text-xs text-[#655d79]">{backgroundVideoUrl ? 'Klip Veo jest przyciętym do kadru, wyciszonym tłem. Tekst i animacje pozostają edytowalne.' : 'To animowany film z treści i grafiki, nie nowe ujęcie wygenerowane przez AI.'} Eksport jest bez dźwięku.</p>
          </div>
        </div>

        <div className="shrink-0 border-t border-violet-100 bg-white px-5 py-4 sm:px-7">
          {confirmClose && <div role="alert" className="mb-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            <p>Szkic może zawierać niezapisane zmiany.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="min-h-11 px-3 font-semibold" onClick={() => setConfirmClose(false)}>Wróć do edycji</button>
              <button type="button" className="min-h-11 px-3 underline" onClick={onClose}>Zamknij mimo to</button>
            </div>
          </div>}
          {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
          {localVideoMessage && <p role="status" className="mb-3 text-sm text-[#655d79]">{localVideoMessage}</p>}
          {localSaveState === 'error' && localCopy && <button type="button" onClick={() => void saveLocal(localCopy)} disabled={rendering} className="mb-3 min-h-11 px-2 text-sm font-semibold text-violet-700">Ponów zapis lokalny</button>}
          {validationError && <p role="alert" className="mb-3 text-sm text-red-700">{validationError}</p>}
          {mp4Support === 'unsupported' && <p role="status" className="mb-3 text-sm text-amber-800">
            Ta przeglądarka nie obsługuje eksportu MP4 w tym formacie. Zmień format lub otwórz edytor w aktualnym Chrome.
          </p>}
          {currentMeasurement?.error && <button type="button" disabled={rendering} onClick={() => setLayoutRevision((revision) => revision + 1)} className="mb-3 text-sm font-semibold text-violet-700">Ponów pomiar tekstu · bez AI</button>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#655d79]">Render w przeglądarce · {dimensions.width} × {dimensions.height} px</p>
            <div className="flex flex-wrap items-center gap-2">
              {rendering && libraryStatus !== 'saving' && <button type="button" onClick={() => renderController.current?.abort()} className="min-h-11 rounded-xl border border-[#7046d5] px-4 font-semibold text-[#7046d5]">Anuluj render</button>}
              {downloadUrl && <a href={downloadUrl} download={`wideo-z-posta-${post.id}.mp4`} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#7046d5] px-5 font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5] focus-visible:ring-offset-2"><Download size={18} /> {exportStale ? 'Poprzedni MP4 — pobierz' : 'MP4 gotowe — pobierz'} ({(downloadBytes / 1024 / 1024).toFixed(1)} MB)</a>}
              {downloadUrl && exportStale && <p role="status" className="text-xs text-amber-800">Poprzedni plik nie zawiera ostatnich zmian.</p>}
              {(pendingExport || recoveredCurrent) && user?.id && libraryStatus === 'idle' && <button type="button" onClick={() => void persistExport()} className="min-h-11 rounded-xl border border-[#7046d5] px-4 font-semibold text-[#7046d5]">Zapisz w bibliotece</button>}
              <button type="button" onClick={() => void handleDownload()} disabled={mp4Support === 'unsupported' || Boolean(validationError) || !hasContent || imageLoading || rendering || localSaveState === 'saving' || durationInFrames === 0} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${downloadUrl ? 'border border-[#7046d5] bg-white text-[#7046d5]' : 'bg-[#7046d5] text-white hover:bg-[#5f38c4]'}`}>
                {rendering ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
                {rendering ? `Tworzę MP4 · ${progress}%` : downloadUrl ? 'Utwórz ponownie' : 'Utwórz wideo MP4'}
              </button>
            </div>
          </div>
          {pendingExport && libraryStatus === 'idle' && <p className="mt-2 text-xs text-[#655d79]">Film pozostaje w przeglądarce. Zapis wyśle go do prywatnej biblioteki; podgląd korzysta z czasowego linku. Starsze filmy mogły zostać zapisane publicznie.</p>}
          {libraryStatus === 'saving' && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-[#655d79]">
            <p role="status">Zapisuję film w Twojej bibliotece…</p>
            <button type="button" onClick={stopWaitingForLibrarySave}
              className="min-h-9 rounded-lg px-3 font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5]">
              Przerwij oczekiwanie
            </button>
          </div>}
          {libraryStatus === 'saved' && <p role="status" className="mt-3 text-sm font-medium text-emerald-700">Film zapisany w bibliotece. Możesz go pobrać ponownie bez renderowania.</p>}
          {libraryStatus === 'error' && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"><span role="status">{libraryError}</span>{(pendingExport || recoveredCurrent) && user?.id && <button type="button" onClick={() => void persistExport()} className="min-h-9 rounded-lg px-3 font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7046d5]">Ponów zapis</button>}</div>}
          {rendering && <div className="mt-3 h-2 overflow-hidden rounded-full bg-violet-100" role="progressbar" aria-label="Postęp eksportu wideo" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-[#7046d5]" style={{ width: `${progress}%` }} /></div>}
        </div>
      </div>
    </div>
  );
}
