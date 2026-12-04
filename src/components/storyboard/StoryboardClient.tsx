"use client";

import React, { useState, useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { useNotifications } from '@/hooks/useNotifications';
import { storyboardSourceVersionLabel, type StoryboardSourceVersion } from '@/shared/storyboardSourceVersion';
import type { Scene } from '@/types';
import { NotificationType } from '@/types';
import {
  generateStoryboard,
  generateVideoFromText,
  getVideoOperationStatus,
  type VideoModel,
} from '@/services/geminiService';
import { isExpiredVideoRequest } from '@/services/videoOperationResult';
import { sceneNarration } from './sceneNarration';
import { RelatedStoryboardVersion, type RelatedVersionRequest } from './RelatedStoryboardVersion';
import { StoryboardLibraryCard } from './StoryboardLibraryCard';
import { CREDIT_COSTS } from '@/shared/config/creditCosts';
import { estimateVideoCredits } from '@/shared/config/videoCosts';
import { VideoPlayer } from '@/components/VideoPlayer';
import { downloadStoryboardMontage, fetchVideoLibrary, getPrivateVideoDownloadUrl, getPrivateVideoPlaybackUrl, groupStoryboardExports, saveStoryboardVideo, searchVideoLibrary, type VideoLibraryAsset, type VideoLibraryCursor, type VideoLibraryPage } from '@/services/videoLibraryService';
import { getPostVideoDimensions, type PostVideoAspectRatio, type VideoFileDetails } from '@/components/postVideo/postVideoModel';

import { listProjects, persistProject, readRecovery, readyVeoTake, recoverySlot, removeRecovery, storyboardPlanSlot, veoQueueSlot, writeRecovery, writeVeoAttempt, withStoryboardLock, type StoryboardPlanAttempt, type StoryboardProject, type VeoAttempt, type VeoQueueSettings } from './veoRecovery';
import type { MontageNote, MontageNoteContext, OpenStoryboardMontage } from './montageBackup';
import type { SceneReviewRequest } from './StoryboardSourceChanges';
import { clearStoryboardPostBrief, readStoryboardPostBrief } from './storyboardPostBrief';
import { montageSlot, readMontageRecovery } from './montageRecovery';
import { montageFingerprint } from './montageExportChanges';
import { guidedVideoMaterials } from './guidedVideoMaterials';
import { readRecordingAvailability, useRecordingAvailability } from './recordingAvailability';
import { mp4RenderOptions } from '../postVideo/useMp4RenderSupport';
import type { StoryboardExportApproval } from './StoryboardMontage';

const StoryboardMontage = dynamic(() => import('./StoryboardMontage'), { ssr: false });
const PostVideoModal = dynamic(() => import('@/components/postVideo/PostVideoModal'), { ssr: false });

// Benchmark sample scenes for instant showcase
const DEFAULT_MASTERCLASS_SCENES: Scene[] = [
  {
    sceneNumber: 1,
    veoPrompt: 'Macro establishing shot of a laptop screen in a dark, minimalist office with subtle emerald lighting. A slow anamorphic 35mm push-in reveals analytics charts rising on the screen.',
    visualDescription:
      'Cinematic establishing shot: zbliżenie makro na ekran laptopa w ciemnym, minimalistycznym biurze z delikatnym podświetleniem szmaragdowym. Kamera wykonuje powolny ruch anamorficzny (slow push-in, 35mm), ukazując wykresy analityczne rosnące w czasie rzeczywistym.',
    narrationText:
      'Większość marek tworzy treści, które znikają w ułamku sekundy. Prawdziwa uwaga nie jest dziełem przypadku — to precyzyjnie zaprojektowana architektura rezonansu.',
  },
  {
    sceneNumber: 2,
    veoPrompt: 'Quick cut to a split screen. On the left, a chaotic pile of notes and templates. On the right, a clean AI dashboard organizes the material in three seconds. High-contrast noir lighting.',
    visualDescription:
      'Szybkie cięcie dynamiczne: montaż split-screen ukazujący z jednej strony tradycyjny chaos setek notatek i szablonów, a z drugiej — ultraczysty kokpit AI porządkujący całą narrację w 3 sekundy. Oświetlenie o wysokim kontraście noir-tech.',
    narrationText:
      'Gdy inni marnują godziny na posty brzmiące jak szablon z generatora, ty przejmujesz kontrolę nad czasem i nasycasz każdy kadr unikalnym DNA marki.',
  },
  {
    sceneNumber: 3,
    veoPrompt: 'Wide closing shot of a creator silhouetted against a panoramic skyscraper window at dusk. A subtle brand mark appears at the center of the frame with a soft emerald glow.',
    visualDescription:
      'Finałowy kadr o wysokiej skali: sylwetka twórcy stojącego przed panoramicznym oknem wieżowca o zmierzchu. Na środku ekranu pojawia się subtelny, luksusowy logotyp marki ze szmaragdową poświatą neonową.',
    narrationText:
      'Przestań publikować przypadkowe słowa. Zbuduj autorytet, którego konkurencja nie jest w stanie skopiować.',
  },
];

const QUICK_PROMPT_PRESETS = [
  {
    label: 'Case Study B2B (Od 10k do 100k MRR)',
    topic: 'Jak systematyczna architektura treści B2B pozwoliła skalować przychody z 10k do 100k MRR w 6 miesięcy bez płatnych reklam.',
  },
  {
    label: 'Viral Reel: 3 Błędy Algorytmu',
    topic: '3 kardynalne błędy na TikToku i Instagram Reels, przez które algorytm obcina zasięgi w pierwszych 3 sekundach.',
  },
  {
    label: 'Wprowadzenie Nowego Produktu SaaS',
    topic: 'Futurystyczna prezentacja nowej platformy automatyzacji marketingu opartej o modele multimodalne.',
  },
  {
    label: 'Manifest Marki: Nowa Era Twórczości',
    topic: 'Dlaczego generatywny slop zalewa internet i dlaczego rzemiosło oraz autentyczny głos marki wygrają w 2026 roku.',
  },
];

const SCENE_STAGE_BADGES: Record<number, { title: string; color: string }> = {
  1: { title: 'HOOK • ESTABLISHING SHOT', color: 'text-emerald-600 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30' },
  2: { title: 'NAPIĘCIE • CORE CONFLICT', color: 'text-amber-600 dark:text-amber-400 bg-amber-100 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30' },
  3: { title: 'KULMINACJA • RESOLUTION & CTA', color: 'text-cyan-600 dark:text-cyan-400 bg-cyan-100 dark:bg-cyan-500/10 border-cyan-200 dark:border-cyan-500/30' },
};

interface SceneCardProps {
  scene: Scene;
  totalScenes: number;
  onGenerateVideo: (scene: Scene) => void;
  onPlayNarration: (scene: Scene) => void;
  onOpenRemotion: (scene: Scene, backgroundVideoUrl: string) => void;
  onRetrySave?: () => void;
  videoUrl?: string;
  renewVideoSource?: (signal: AbortSignal) => Promise<string>;
  backgroundVideoUrl?: string;
  isGeneratingVideo?: boolean;
  canResumeVideo?: boolean;
  videoCredits: number;
  showingPreviousTake?: boolean;
  terminalError?: string;
  onRecoverStored?: () => void;
  onNewTake?: () => void;
  isGeneratingAudio?: boolean;
  librarySaveError?: boolean;
  videoActionDisabled?: boolean;
}

const SceneCard: React.FC<SceneCardProps> = ({
  scene,
  totalScenes,
  onGenerateVideo,
  onPlayNarration,
  onOpenRemotion,
  onRetrySave,
  videoUrl,
  renewVideoSource,
  backgroundVideoUrl,
  isGeneratingVideo,
  canResumeVideo, videoCredits, showingPreviousTake, terminalError, onRecoverStored, onNewTake,
  isGeneratingAudio,
  librarySaveError,
  videoActionDisabled,
}) => {
  const [downloadError, setDownloadError] = useState('');
  async function downloadClip() {
    if (!videoUrl) return;
    setDownloadError('');
    try {
      const response = await fetch(videoUrl);
      if (!response.ok) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `scena-${scene.sceneNumber}.mp4`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch { setDownloadError('Nie udało się pobrać klipu. Ponów pobieranie.'); }
  }
  const stageBadge =
    SCENE_STAGE_BADGES[scene.sceneNumber] || {
      title: `SCENA ${scene.sceneNumber} • NARRACJA`,
      color: 'text-slate-600 dark:text-zinc-300 bg-slate-100 dark:bg-zinc-800 border-slate-200 dark:border-zinc-700',
    };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 lg:p-7 space-y-6 transition-all duration-200 hover:border-slate-300 dark:hover:border-zinc-700 shadow-xl relative overflow-hidden">
      {/* Top Bar with scene badge and actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-zinc-800">
        <div className="flex items-center gap-3">
          <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 flex items-center justify-center font-mono font-bold text-sm text-slate-900 dark:text-zinc-100">
            {String(scene.sceneNumber).padStart(2, '0')}
          </span>
          <div className="flex items-center gap-2">
            <span className={`px-2.5 py-1 text-[10px] font-mono font-semibold uppercase tracking-wider rounded-md border ${stageBadge.color}`}>
              {stageBadge.title}
            </span>
            <span className="text-xs text-slate-500 dark:text-zinc-500 font-mono">
              Scena {scene.sceneNumber} z {totalScenes}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href={`/generator?topic=${encodeURIComponent(`Scena ${scene.sceneNumber}: ${scene.narrationText.slice(0, 100)}...`)}`}
            className="text-xs font-mono text-slate-500 dark:text-zinc-400 hover:text-emerald-600 dark:hover:text-emerald-400 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-zinc-800/50 border border-slate-200 dark:border-zinc-800 hover:border-emerald-500/30 dark:hover:border-emerald-500/30 transition-colors flex items-center gap-1.5"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
            </svg>
            Edytuj w Post Studio
          </Link>
        </div>
      </div>

      {/* Split Direction Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Visual Camera Prompt */}
        <div className="space-y-3 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800/50 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <h4 className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Reżyseria Kadru & Ruch Kamery
            </h4>
            <span className="text-[10px] font-mono text-slate-400 dark:text-zinc-500 uppercase">Visual Prompt AI</span>
          </div>
          <p className="text-sm text-slate-700 dark:text-zinc-300 leading-relaxed font-sans min-h-[90px]">
            {scene.visualDescription}
          </p>
          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-zinc-800/50">
            <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400 bg-white dark:bg-zinc-900 px-2 py-0.5 rounded border border-slate-200 dark:border-zinc-800">
              35mm Anamorphic
            </span>
            <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400 bg-white dark:bg-zinc-900 px-2 py-0.5 rounded border border-slate-200 dark:border-zinc-800">
              Volumetric Light
            </span>
            <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400 bg-white dark:bg-zinc-900 px-2 py-0.5 rounded border border-slate-200 dark:border-zinc-800">
              Slow Motion
            </span>
          </div>
        </div>

        {/* Narration and Voice */}
        <div className="space-y-3 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800/50 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
                <span className="w-2 h-2 rounded-full bg-cyan-500" />
                Ścieżka Lektorska & Copy
              </h4>
              <span className="text-[10px] font-mono text-slate-400 dark:text-zinc-500 uppercase">Neural Voice 24kHz</span>
            </div>
            <p className="text-sm text-slate-900 dark:text-zinc-100 italic leading-relaxed font-serif min-h-[90px]">
              „{scene.narrationText}”
            </p>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-zinc-800/50 flex items-center justify-between">
            <button
              onClick={() => onPlayNarration(scene)}
              disabled={isGeneratingAudio}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-mono font-semibold text-slate-700 dark:text-zinc-200 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-zinc-800/50 hover:bg-slate-100 dark:hover:bg-zinc-700 rounded-lg border border-slate-300 dark:border-zinc-700 transition-colors disabled:opacity-50"
            >
              <svg className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
              </svg>
              {isGeneratingAudio ? 'Generowanie audio...' : 'Odsłuchaj narrację'}
            </button>
            <span className="text-[11px] font-mono text-slate-400 dark:text-zinc-500">Pierwsze nagranie · {CREDIT_COSTS.generateSpeech} kr.</span>
          </div>
        </div>
      </div>

      {/* Video Generation Stage */}
      <div className="pt-2">
        {terminalError && <p role="alert">{terminalError}</p>}
        {onRecoverStored && <button type="button" disabled={isGeneratingVideo || videoActionDisabled}
          className="mb-2 mr-3 min-h-10 text-sm font-semibold underline focus-visible:ring-2 focus-visible:ring-violet-600"
          onClick={onRecoverStored}>{isGeneratingVideo ? 'Sprawdzam zapis…' : 'Sprawdź zapisany klip'}</button>}
        {onNewTake && <button type="button" disabled={isGeneratingVideo} className="mb-2 text-sm underline" onClick={onNewTake}>Zamów nowe płatne ujęcie</button>}
        {showingPreviousTake && <div className="mb-2 space-y-1 text-sm">
          <p>Poprzednie ujęcie jest dostępne.</p>
          {!terminalError && <button type="button" disabled={isGeneratingVideo || videoActionDisabled} className="min-h-10 underline"
            onClick={() => onGenerateVideo(scene)}>
            {isGeneratingVideo ? 'Sprawdzam nowe ujęcie…' : 'Sprawdź nowe ujęcie'}
          </button>}
          {!terminalError && !isGeneratingVideo && videoCredits > 0 && <p>Niepotwierdzony start nowego ujęcia · do {videoCredits} kr.</p>}
        </div>}
        {(videoUrl || renewVideoSource) ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Kadr Wideo Gotowy do Odtwarzania
              </span>
              <button type="button" disabled={!videoUrl} onClick={() => void downloadClip()}
                className="text-xs font-mono text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white underline"
              >
                Pobierz MP4
              </button>
            </div>
            {downloadError && <p role="alert">{downloadError}</p>}
            <div className="aspect-video rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-800 bg-black">
              <VideoPlayer src={videoUrl} renewSource={renewVideoSource} />
            </div>
            {backgroundVideoUrl && (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenRemotion(scene, backgroundVideoUrl)}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-violet-300 bg-violet-50 px-4 text-sm font-semibold text-violet-800 hover:bg-violet-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 dark:border-violet-700 dark:bg-violet-950/40 dark:text-violet-200 dark:hover:bg-violet-900/50"
                >
                  <span aria-hidden="true">✦</span> Nałóż tekst w Remotion
                </button>
                {librarySaveError && onRetrySave && (
                  <button type="button" disabled={videoActionDisabled} onClick={onRetrySave} className="min-h-10 rounded-lg px-3 text-sm font-semibold text-amber-800 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 disabled:opacity-50">
                    Ponów zapis klipu
                  </button>
                )}
              </div>
            )}
          </div>
        ) : terminalError ? null : (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
            <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-zinc-400 font-mono">
              <svg className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="23 7 16 12 23 17 23 7" />
                <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
              </svg>
              <span>{videoCredits > 0 ? `Ujęcie Veo · do ${videoCredits} kr.` : 'Sprawdzenie zadania Veo · bez opłaty'}</span>
            </div>
            <button
              onClick={() => onGenerateVideo(scene)}
              disabled={isGeneratingVideo || videoActionDisabled}
              className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-[#1AAE8A] hover:bg-[#169777] text-white font-mono font-bold text-xs flex items-center justify-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-50"
            >
              {isGeneratingVideo ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Renderowanie Veo Video AI...</span>
                </>
              ) : (
                <>
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                  <span>{canResumeVideo ? 'Sprawdź to samo zadanie' : 'Generuj Kadr Wideo'}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

const sampleProject: StoryboardProject = { id: 'sample', topic: '', scenes: DEFAULT_MASTERCLASS_SCENES };
type Projects = { active: string; items: StoryboardProject[] };
type MontageRequest = { projectId: string; note?: MontageNoteContext };

const subscribeHydration = () => () => {};
export const StoryboardView: React.FC<{ fromPost?: boolean }> = ({ fromPost = false }) => {
  const { user } = useAuth();
  const owner = user?.id ?? 'guest';
  const hydrated = useSyncExternalStore(subscribeHydration, () => true, () => false);
  if (!hydrated) return <p role="status">Wczytuję scenopis…</p>;
  return <AccountStoryboards key={JSON.stringify([owner, fromPost])} owner={owner} fromPost={fromPost} />;
};

function AccountStoryboards({ owner, fromPost }: { owner: string; fromPost: boolean }) {
  const slot = recoverySlot(owner);
  const [postBrief, setPostBrief] = useState(() => fromPost ? readStoryboardPostBrief(owner) : '');
  const [queueProjectId, setQueueProjectId] = useState<string>();
  const [projects, setProjects] = useState<Projects | null>(() => {
    try {
      const active = readRecovery<string>(slot) ?? sampleProject.id;
      return { active, items: listProjects(owner, sampleProject) };
    } catch { return null; }
  });
  const [importState, setImportState] = useState<{ pending: boolean; message?: string; failed?: true }>({ pending: false });
  const [montageRequest, setMontageRequest] = useState<MontageRequest>();
  const importRequest = useRef<AbortController | null>(null);
  const importStatus = useRef<HTMLParagraphElement>(null);
  useEffect(() => () => importRequest.current?.abort(), []);
  if (!projects) return <p role="alert">Nie udało się odczytać zapisanych zadań Veo. Sprawdź dostęp do pamięci przeglądarki i odśwież stronę.</p>;
  const project = projects.items.find(item => item.id === projects.active);
  if (!project) return <p role="alert">Nie udało się odczytać scenopisu.</p>;
  const select = (active: string, keepPostBrief = false) => {
    writeRecovery(slot, active);
    setQueueProjectId(undefined);
    if (!keepPostBrief) {
      if (postBrief) clearStoryboardPostBrief(owner);
      setPostBrief('');
    }
    setProjects({ active, items: listProjects(owner, sampleProject) });
  };
  async function importProject(loadFile: (signal: AbortSignal) => Promise<Blob>, sourceVersion?: StoryboardSourceVersion, note?: MontageNote) {
    if (importRequest.current) return;
    const request = new AbortController();
    importRequest.current = request;
    setImportState({ pending: true });
    try {
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(90_000)]);
      const file = await loadFile(signal);
      signal.throwIfAborted();
      const { importMontageBackup, readMontageBackup } = await import('./montageBackup');
      let noteContext: MontageNoteContext | undefined;
      if (note && sourceVersion) {
        const snapshot = await readMontageBackup(file);
        if (snapshot.manifest.owner !== owner) throw new Error('Kopia montażu należy do innego konta.');
        const { sceneTiming, storyboardNoteSceneId } = await import('./compareStoryboardSnapshots');
        const sceneId = note.scene_id ?? storyboardNoteSceneId(note.position_ms, await sceneTiming(snapshot, owner, signal));
        if (sceneId === undefined) throw new Error('Nie udało się ustalić sceny dla tej uwagi na podstawie kopii montażu.');
        if (!snapshot.manifest.project.scenes.some(scene => scene.sceneNumber === sceneId)) {
          throw new Error('Przypisana scena jest niedostępna w kopii montażu.');
        }
        noteContext = { sceneId, id: note.id, position_ms: note.position_ms, body: note.body, scene_id: note.scene_id };
        const sceneMatches = (item: StoryboardProject) => item.sourceVersion?.id === sourceVersion.id &&
          item.scenes.some(scene => scene.sceneNumber === sceneId);
        const linked = listProjects(owner, sampleProject).find(sceneMatches);
        if (linked) {
          signal.throwIfAborted();
          select(linked.id);
          setMontageRequest({ projectId: linked.id, note: noteContext });
          setImportState({ pending: false });
          return;
        }
      }
      const restored = await importMontageBackup(file, owner, signal, sourceVersion);
      signal.throwIfAborted();
      select(restored.project.id);
      setMontageRequest({ projectId: restored.project.id, note: noteContext });
      const { missing } = restored;
      setImportState({ pending: false, message: missing.length
        ? `Otwarto kopię. Brak materiałów w scenach ${missing.join(', ')}.`
        : 'Otwarto kopię jako nowy storyboard.' });
    } catch (cause) {
      if (!request.signal.aborted) setImportState({ pending: false, failed: true,
        message: cause instanceof Error ? cause.message : 'Nie udało się otworzyć kopii montażu.' });
      if (!request.signal.aborted) requestAnimationFrame(() => importStatus.current?.focus());
    } finally {
      if (importRequest.current === request) importRequest.current = null;
    }
  }

  function cancelImport() {
    const request = importRequest.current;
    if (!request) return;
    importRequest.current = null;
    request.abort();
    setImportState({ pending: false, message: 'Przerwano otwieranie kopii montażu.' });
    requestAnimationFrame(() => importStatus.current?.focus());
  }

  return <>
    {projects.items.length > 1 && <label className="block px-6 pt-4">Zapisany scenopis
      <select className="ml-2" value={project.id} onChange={event => {
        try { select(event.target.value); }
        catch { setProjects(null); }
      }}>
        {projects.items.map(item => <option key={item.id} value={item.id}>{item.topic || 'Scenopis przykładowy'}</option>)}
      </select>
    </label>}
    <div className="space-y-2 px-6 pt-4">
      <label className="inline-flex cursor-pointer items-center rounded-lg border px-3 py-2 text-sm font-medium focus-within:ring-2 focus-within:ring-violet-600">
        Otwórz kopię jako nowy storyboard
        <input className="sr-only" type="file" accept=".storyboard" disabled={importState.pending}
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void importProject(async () => file);
          }} />
      </label>
      {importState.pending && <div className="flex flex-wrap items-center gap-3">
        <p role="status" className="text-sm">Otwieram kopię montażu…</p>
        <button type="button" onClick={cancelImport} className="min-h-10 rounded-md border px-3 text-sm">Przerwij otwieranie</button>
      </div>}
      {importState.message && <p ref={importStatus} tabIndex={-1} role={importState.failed ? 'alert' : 'status'} className="scroll-mt-24 text-sm">{importState.message}</p>}
    </div>
    <StoryboardEditor key={JSON.stringify([project.id, Boolean(postBrief)])} project={project} postBrief={postBrief} focusQueue={queueProjectId === project.id}
      montageRequest={project.id === montageRequest?.projectId ? montageRequest : undefined}
      openingMontage={importState.pending} onOpenMontage={(asset, name, note) => void importProject(signal => downloadStoryboardMontage(owner, asset, signal), {
        id: asset.id, label: storyboardSourceVersionLabel(name, asset.created_at),
      }, note)}
      onCreate={(item, keepPostBrief) => {
        persistProject(owner, item);
        select(item.id, keepPostBrief);
        if (item.guidedVideoStory && !keepPostBrief) setQueueProjectId(item.id);
      }} />
  </>;
}

function planBelongsToPost(plan: StoryboardPlanAttempt, postBrief: string) {
  return !postBrief || (plan.guidedVideoStory === true && (plan.sourcePostBrief ?? plan.topic) === postBrief);
}

function StoryboardEditor({ project, postBrief, focusQueue, onCreate, montageRequest, openingMontage, onOpenMontage }: {
  project: StoryboardProject; postBrief: string; focusQueue: boolean; montageRequest?: MontageRequest;
  onCreate: (project: StoryboardProject, keepPostBrief: boolean) => void;
  openingMontage: boolean; onOpenMontage: OpenStoryboardMontage;
}) {
  const { user } = useAuth();
  const owner = user?.id ?? 'guest';
  const planSlot = storyboardPlanSlot(owner);
  const [pendingPlan, setPendingPlan] = useState(() => {
    try { return readRecovery<StoryboardPlanAttempt>(planSlot); }
    catch { return undefined; }
  });
  const previousPlan = pendingPlan && !planBelongsToPost(pendingPlan, postBrief);
  const { addToast } = useNotifications();
  const showError = useCallback((msg: string) => addToast(msg, NotificationType.Error), [addToast]);
  const showSuccess = useCallback((msg: string) => addToast(msg, NotificationType.Success), [addToast]);

  const [montageToggle, setMontageToggle] = useState<{ request?: MontageRequest; open: boolean }>();
  const [exportApproval, setExportApproval] = useState<StoryboardExportApproval>();
  const montageOpen = montageToggle && montageToggle.request === montageRequest ? montageToggle.open : Boolean(montageRequest);
  const montageEntry = useRef<HTMLButtonElement>(null);
  const [relatedVersion, setRelatedVersion] = useState<RelatedVersionRequest>();
  const [libraryNoteRevision, setLibraryNoteRevision] = useState(0);
  const [noteAssignmentRevision, setNoteAssignmentRevision] = useState(0);
  const [draftRevision, setDraftRevision] = useState(0);
  const relatedTriggerRef = useRef<HTMLElement | null>(null);
  const relatedReviewSequence = useRef(0);
  const [topic, setTopic] = useState(previousPlan ? postBrief : pendingPlan?.topic ?? (postBrief || project.topic));
  const [aspectRatio, setAspectRatio] = useState<PostVideoAspectRatio>(() => {
    if (pendingPlan && !previousPlan) return pendingPlan.aspectRatio;
    if (postBrief) return '9:16';
    if (project.aspectRatio === '9:16' || project.aspectRatio === '16:9') return project.aspectRatio;
    try {
      return readRecovery<{ ratio?: PostVideoAspectRatio }>(montageSlot(user?.id ?? 'guest', project.id))?.ratio === '9:16'
        ? '9:16' : '16:9';
    } catch { return '16:9'; }
  });
  const scenes = project.scenes;
  const montageKey = montageSlot(owner, project.id);
  const guidedDraft = useMemo(() => {
    if (!project.guidedVideoStory) return;
    try { return readMontageRecovery(montageKey, scenes, aspectRatio).draft; }
    catch { return; }
    // The editor and other tabs invalidate the persisted draft snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspectRatio, draftRevision, montageKey, project.guidedVideoStory, scenes]);

  useEffect(() => {
    if (!project.guidedVideoStory) return;
    const syncDraft = (event: StorageEvent) => {
      if (event.key === montageKey || event.key === null) setDraftRevision(value => value + 1);
    };
    window.addEventListener('storage', syncDraft);
    return () => window.removeEventListener('storage', syncDraft);
  }, [montageKey, project.guidedVideoStory]);
  const queueSlot = veoQueueSlot(owner, project.id);
  const [queueSettings, setQueueSettings] = useState<VeoQueueSettings>(() => {
    let saved: VeoQueueSettings | undefined;
    try { saved = readRecovery<VeoQueueSettings>(queueSlot); } catch { /* Keep the project usable with defaults. */ }
    return {
      sceneIds: Array.isArray(saved?.sceneIds) ? saved.sceneIds : project.guidedVideoStory ? scenes.map(scene => scene.sceneNumber) : [],
      openMontage: typeof saved?.openMontage === 'boolean' ? saved.openMontage : project.guidedVideoStory === true,
      model: saved?.model === 'veo-3.1-fast-generate-preview' ? saved.model : 'veo-3.1-lite-generate-preview',
      duration: saved?.duration === 6 || saved?.duration === 8 ? saved.duration : 4,
    };
  });
  const { model: videoModel, duration: videoDuration, sceneIds: selectedVideoScenes, openMontage: openMontageAfterQueue } = queueSettings;
  const isCustomGenerated = project.id !== 'sample';
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slotFor = (scene: Scene) => recoverySlot(owner, project.id, scene.sceneNumber);
  const [videoStates, setVideoStates] = useState<Record<number, VeoAttempt | undefined>>(() =>
    Object.fromEntries(scenes.map(scene => {
      try { return [scene.sceneNumber, readRecovery<VeoAttempt>(slotFor(scene))]; }
      catch { return [scene.sceneNumber, undefined]; } // Dispatch checks the journal again before starting.
    })));
  const [busy, setBusy] = useState<Record<number, boolean>>({});
  const locks = useRef(new Set<number>());
  useEffect(() => {
    const sceneSlots = new Map(scenes.map(scene =>
      [recoverySlot(owner, project.id, scene.sceneNumber), scene.sceneNumber]));
    function syncScene(event: StorageEvent) {
      if (event.key === null) return;
      const id = sceneSlots.get(event.key);
      if (id === undefined || locks.current.has(id)) return;
      try {
        // Read the current journal because a newer write may have overtaken this event.
        const attempt = readRecovery<VeoAttempt>(event.key);
        setVideoStates(current => ({ ...current, [id]: attempt }));
      } catch {
        // Keep the last readable state. Dispatch still checks the journal before opening an order.
      }
    }
    window.addEventListener('storage', syncScene);
    return () => window.removeEventListener('storage', syncScene);
  }, [owner, project.id, scenes]);
  const queueSummary = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!focusQueue) return;
    const summary = queueSummary.current;
    summary?.scrollIntoView({ block: 'start' });
    summary?.focus({ preventScroll: true });
  }, [focusQueue]);
  const [batchState, setBatchState] = useState<{ scene?: number; checking?: true; message: string }>();
  const batch = useRef<{ stop: boolean } | null>(null);
  const generatingPlan = useRef(false);
  const pollLifetime = useRef(new AbortController());
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    pollLifetime.current = controller;
    return () => { alive.current = false; controller.abort(); };
  }, []);
  const [remotionDraft, setRemotionDraft] = useState<{ scene: Scene; backgroundVideoUrl: string; privateVideoPath?: string; aspectRatio: PostVideoAspectRatio } | null>(null);
  const [loadingNarration, setLoadingNarration] = useState<number>();
  const narrationContext = useRef<AudioContext | null>(null);
  const narrationSource = useRef<AudioBufferSourceNode | null>(null);
  const narrationRequest = useRef(0);
  useEffect(() => () => {
    narrationRequest.current++;
    const context = narrationContext.current;
    narrationContext.current = null;
    narrationSource.current = null;
    if (context && context.state !== 'closed') void context.close().catch(() => {});
  }, []);
  const [videoLibrary, setVideoLibrary] = useState<VideoLibraryPage & {
    status: 'loading' | 'ready' | 'error' | 'loadingMore' | 'moreError';
  }>({ assets: [], nextCursor: null, status: 'loading' });
  const [libraryQuery, setLibraryQuery] = useState('');
  const [librarySearch, setLibrarySearch] = useState('');
  const libraryRequest = useRef<AbortController | null>(null);
  const userId = user?.id;

  const loadVideoLibrary = useCallback(async (cursor?: VideoLibraryCursor) => {
    if (!userId || !alive.current) return;
    libraryRequest.current?.abort();
    const request = new AbortController();
    libraryRequest.current = request;
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
    let onAbort: () => void = () => undefined;
    const interrupted = new Promise<never>((_, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
    });
    return Promise.race([librarySearch ? searchVideoLibrary(userId, librarySearch, signal) : fetchVideoLibrary(userId, { cursor, signal }), interrupted]).then(page => {
      if (signal.aborted) return;
      setVideoLibrary(current => {
        if (!cursor) return { ...page, status: 'ready' };
        const existingIds = new Set(current.assets.map(asset => asset.id));
        const olderAssets = page.assets.filter(asset => !existingIds.has(asset.id));
        return { assets: [...current.assets, ...olderAssets], nextCursor: page.nextCursor, status: 'ready' };
      });
    }, () => {
      if (!request.signal.aborted) setVideoLibrary(current => ({ ...current, status: cursor ? 'moreError' : 'error' }));
    }).finally(() => {
      signal.removeEventListener('abort', onAbort);
      if (libraryRequest.current === request) libraryRequest.current = null;
    });
  }, [librarySearch, userId]);

  useEffect(() => {
    void loadVideoLibrary();
    return () => libraryRequest.current?.abort();
  }, [loadVideoLibrary]);
  const refreshVideoLibrary = useCallback(async () => {
    if (!userId || !alive.current) return;
    setVideoLibrary(current => ({ ...current, status: 'loading' }));
    await loadVideoLibrary();
  }, [loadVideoLibrary, userId]);
  function loadMoreVideos() {
    if (!videoLibrary.nextCursor || libraryRequest.current) return;
    setVideoLibrary(current => ({ ...current, status: 'loadingMore' }));
    void loadVideoLibrary(videoLibrary.nextCursor);
  }

  const libraryCards = groupStoryboardExports(videoLibrary.assets);
  const [privateVideoUrls, setPrivateVideoUrls] = useState<Record<string, string>>({});
  const privatePaths = JSON.stringify([...new Set(Object.values(videoStates).flatMap(attempt => {
    const path = readyVeoTake(attempt)?.video.privateVideoPath;
    return path ? [path] : [];
  }))].sort());

  useEffect(() => {
    const paths: string[] = JSON.parse(privatePaths);
    if (!userId || !paths.length) return;
    const request = new AbortController();
    async function renew() {
      const entries = await Promise.allSettled(paths.map(async path =>
        [path, await getPrivateVideoPlaybackUrl(userId!, path, request.signal)] as const
      ));
      if (!request.signal.aborted) setPrivateVideoUrls(current => ({
        ...current, ...Object.fromEntries(entries.flatMap(entry => entry.status === 'fulfilled' ? [entry.value] : [])),
      }));
    }
    void renew();
    const refresh = window.setInterval(() => void renew(), 50 * 60_000);
    return () => { request.abort(); window.clearInterval(refresh); };
  }, [privatePaths, userId]);

  function updateLibraryPlaybackUrl(asset: VideoLibraryAsset, url: string) {
    setVideoLibrary(current => ({
      ...current,
      assets: current.assets.map(item => item === asset
        ? { ...item, result_url: url, playbackUnavailable: false } : item),
    }));
  }

  async function downloadLibraryVideo(asset: VideoLibraryAsset, details?: VideoFileDetails) {
    if (!userId) return;
    const url = await getPrivateVideoDownloadUrl(userId, asset, details);
    if (alive.current) window.location.assign(url);
  }

  function useLibraryVideoAsBackground(asset: VideoLibraryAsset) {
    const { metadata, result_url } = asset;
    if (!result_url) return;
    setRemotionDraft({
      scene: {
        sceneNumber: metadata.sceneNumber ?? 1,
        visualDescription: metadata.visualDescription || asset.prompt || '',
        narrationText: metadata.narrationText || metadata.postText || '',
      },
      backgroundVideoUrl: result_url,
      privateVideoPath: metadata.privateVideoPath,
      aspectRatio: metadata.aspectRatio ?? aspectRatio,
    });
  }

  function rememberRelatedTrigger() {
    relatedTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }

  function viewSource(sourceId: string) {
    rememberRelatedTrigger();
    setRelatedVersion({ sourceId });
  }

  function compareSource(sourceId: string, revisionId: string, sceneReview?: SceneReviewRequest) {
    rememberRelatedTrigger();
    setRelatedVersion({ sourceId, revisionId, sceneReview, requestKey: sceneReview ? ++relatedReviewSequence.current : undefined });
  }

  function closeRelatedVersion() {
    setRelatedVersion(undefined);
    requestAnimationFrame(() => {
      const trigger = relatedTriggerRef.current;
      relatedTriggerRef.current = null;
      if (trigger?.isConnected) {
        trigger.scrollIntoView({ block: 'center', inline: 'nearest' });
        trigger.focus({ preventScroll: true });
      }
    });
  }

  const handleGenerateScenes = async () => {
    if (generatingPlan.current) return;
    const brief = topic.trim();
    if (!brief) {
      showError('Podaj temat lub koncept przed wyreżyserowaniem scenopisu.');
      return;
    }

    generatingPlan.current = true;
    setIsLoading(true);
    setError(null);

    try {
      await withStoryboardLock(planSlot, async () => {
        if (!alive.current) return;
        const saved = readRecovery<StoryboardPlanAttempt>(planSlot);
        const projects = listProjects(owner, sampleProject);
        if (pendingPlan && pendingPlan.id !== saved?.id) {
          const completed = projects.find(item => item.id === pendingPlan.id);
          if (completed) { onCreate(completed, !planBelongsToPost(pendingPlan, postBrief)); return; }
          setPendingPlan(saved);
          if (saved && planBelongsToPost(saved, postBrief)) { setTopic(saved.topic); setAspectRatio(saved.aspectRatio); }
          throw new Error('Stan scenopisu zmienił się w innej karcie. Sprawdź formularz przed ponowieniem.');
        }
        if (!pendingPlan && saved && !planBelongsToPost(saved, postBrief)) {
          setPendingPlan(saved);
          return;
        }
        const attempt: StoryboardPlanAttempt = saved ?? {
          id: crypto.randomUUID(), topic: brief, aspectRatio, promptVersion: 2, ...(postBrief && { guidedVideoStory: true }),
          ...(postBrief && postBrief !== brief && { sourcePostBrief: postBrief }),
        };
        if (!saved) writeRecovery(planSlot, attempt);
        setPendingPlan(attempt);
        const keepPostBrief = !planBelongsToPost(attempt, postBrief);
        if (!keepPostBrief) {
          setTopic(attempt.topic);
          setAspectRatio(attempt.aspectRatio);
        }
        let next = projects.find(item => item.id === attempt.id);
        if (!next) {
          try {
            const { id, topic, guidedVideoStory, aspectRatio, promptVersion } = attempt;
            const result = await generateStoryboard(topic, user?.id || 'demo-storyboard-user', id, promptVersion);
            next = { id, topic, guidedVideoStory, aspectRatio, scenes: result };
          } catch (cause) {
            if (cause instanceof Error && (('settledRequest' in cause && cause.settledRequest) ||
                ('code' in cause && ['IDEMPOTENCY_EXPIRED', 'IDEMPOTENCY_CONFLICT', 'AUTH_REQUIRED'].includes(String(cause.code))))) {
              removeRecovery(planSlot);
              if (alive.current) setPendingPlan(undefined);
            }
            throw cause;
          }
        }
        if (!alive.current) return;
        onCreate(next, keepPostBrief);
        removeRecovery(planSlot);
        setPendingPlan(undefined);
        showSuccess(`Utworzono scenopis · ${next.scenes.length} scen.`);
      }, 'Scenopis jest tworzony w innej karcie. Ponów odczyt za chwilę.');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Nie udało się wygenerować scenariusza.';
      if (alive.current) {
        setError(msg);
        showError(msg);
      }
    } finally {
      generatingPlan.current = false;
      if (alive.current) setIsLoading(false);
    }
  };

  function changeAspectRatio(next: PostVideoAspectRatio) {
    try {
      if (!postBrief && project.id !== sampleProject.id) persistProject(owner, { ...project, aspectRatio: next });
      setAspectRatio(next);
    } catch {
      showError('Nie udało się zapisać formatu storyboardu.');
    }
  }

  function updateVeoQueue(change: Partial<VeoQueueSettings>) {
    const next = { ...queueSettings, ...change };
    setQueueSettings(next);
    try { writeRecovery(queueSlot, next); }
    catch { showError('Nie udało się zapisać ustawień kolejki na następne otwarcie.'); }
  }

  async function handleVideo(scene: Scene, { newTake, approved, recoverStored, allowPendingLibrary }: {
    newTake?: true; approved?: { key?: string; credits: number }; recoverStored?: true; allowPendingLibrary?: boolean;
  } = {}): Promise<boolean | 'library-pending'> {
    const id = scene.sceneNumber;
    if (locks.current.has(id)) return false;
    if (!user?.id) { showError('Zaloguj się, aby zamówić klip Veo.'); return false; }
    const slot = slotFor(scene);
    const commit = (attempt: VeoAttempt) => {
      writeVeoAttempt(slot, attempt);
      if (alive.current) setVideoStates(previous => ({ ...previous, [id]: attempt }));
    };
    locks.current.add(id);
    setBusy(previous => ({ ...previous, [id]: true }));
    setError(null);
    let succeeded: boolean | 'library-pending' = false;
    const processAttempt = async () => {
      if (!alive.current) return;
      const latest = readRecovery<VeoAttempt>(slot);
      if (newTake && latest?.key !== videoStates[id]?.key) {
        setVideoStates(previous => ({ ...previous, [id]: latest }));
        throw new Error('Zadanie zmieniło się w innej karcie. Sprawdź aktualny klip.');
      }
      let attempt = newTake ? undefined : latest;
      if (!newTake && (attempt || videoStates[id])) setVideoStates(previous => ({ ...previous, [id]: attempt }));
      if (recoverStored && !(attempt?.terminalError && attempt.operation?.operationToken)) return;
      const prompt = scene.veoPrompt?.trim() || scene.visualDescription;
      if (attempt && (typeof attempt.key !== 'string' || !/^[a-zA-Z0-9_-]{16,128}$/.test(attempt.key) ||
          (attempt.prompt !== prompt && attempt.prompt !== scene.visualDescription))) {
        throw new Error('Zapis zadania nie pasuje do tej wersji sceny. Sprawdź klip w bibliotece.');
      }
      if (!attempt) {
        if (approved?.key) throw new Error('Brak zapisanego zadania. Sprawdź koszt ponownego zamówienia.');
        attempt = { key: crypto.randomUUID(), prompt, aspectRatio, duration: videoDuration, model: videoModel, privateStorage: true,
          previousTake: newTake ? readyVeoTake(latest) : undefined };
        commit(attempt);
      }
      let operation = attempt.operation;
      if (recoverStored && operation) {
        const signal = AbortSignal.any([pollLifetime.current.signal, AbortSignal.timeout(30_000)]);
        operation = await getVideoOperationStatus(operation, owner, signal, 'storyboard', true);
        signal.throwIfAborted();
        if (!alive.current) return;
        if (!operation.done || !operation.response?.generatedVideos?.[0]?.video?.privateVideoPath) {
          throw new Error('Nie udało się odzyskać zapisanego klipu.');
        }
        attempt = { ...attempt, operation, terminalError: undefined };
        commit(attempt);
      } else if (attempt.terminalError) return;
      if (!operation) {
        if (approved && ((latest && latest.key !== approved.key) ||
            estimateVideoCredits(attempt.model, attempt.duration, '720p', CREDIT_COSTS.generateVideo) > approved.credits)) {
          throw new Error('Zadanie zmieniło się w innej karcie. Sprawdź koszt przed wznowieniem.');
        }
        try {
          operation = await generateVideoFromText(attempt.prompt, attempt.aspectRatio, owner, attempt.duration, attempt.model, attempt.key,
            attempt.privateStorage ? 'storyboard' : undefined);
        } catch (cause) {
          if (alive.current && (isExpiredVideoRequest(cause) || (cause instanceof Error && 'settledRequest' in cause && cause.settledRequest))) {
            commit({ ...attempt, terminalError: cause.message });
          }
          throw cause;
        }
        // The start route can acknowledge a completed LRO before its file has been copied.
        const startedVideo = operation.response?.generatedVideos?.[0]?.video;
        if (operation.done && !operation.error && !startedVideo?.uri && !startedVideo?.privateVideoPath) {
          operation = { ...operation, done: false };
        }
        if (!alive.current) {
          const pending = readRecovery<VeoAttempt>(slot);
          if (pending?.key === attempt.key && !pending.operation) writeVeoAttempt(slot, { ...attempt, operation });
          return;
        }
        attempt = { ...attempt, operation };
        commit(attempt);
      }
      const pollSignal = AbortSignal.any([pollLifetime.current.signal, AbortSignal.timeout(5 * 60_000)]);
      while (!operation.done) {
        await new Promise(resolve => setTimeout(resolve, 4000));
        if (!alive.current) return;
        if (pollSignal.aborted) throw new Error('Klip nadal jest przetwarzany. Możesz sprawdzić to samo zadanie później.');
        try {
          operation = await getVideoOperationStatus(operation, owner, pollSignal, 'storyboard');
        } catch (cause) {
          if (pollSignal.aborted && alive.current) throw new Error('Upłynął czas oczekiwania. Możesz sprawdzić to samo zadanie później.', { cause });
          if (alive.current && isExpiredVideoRequest(cause)) commit({ ...attempt, terminalError: cause.message });
          throw cause;
        }
        if (!alive.current) return;
        attempt = { ...attempt, operation };
        commit(attempt);
      }
      if (operation.error) {
        const message = operation.error.message || 'Dostawca zakończył zadanie błędem.';
        commit({ ...attempt, terminalError: message });
        throw new Error(message);
      }
      const savedVideo = operation.response?.generatedVideos?.[0]?.video;
      const uri = savedVideo?.uri;
      if ((!uri && !savedVideo?.privateVideoPath) || !operation.name) {
        const message = 'Dostawca zakończył zadanie bez pliku wideo.';
        commit({ ...attempt, terminalError: message });
        throw new Error(message);
      }
      if (!attempt.librarySaved) {
        const signal = AbortSignal.any([pollLifetime.current.signal, AbortSignal.timeout(8000)]);
        try {
          await saveStoryboardVideo({ userId: owner, operationName: operation.name, sourceUrl: uri, privateVideoPath: savedVideo?.privateVideoPath,
            aspectRatio: attempt.aspectRatio, sceneNumber: id, visualDescription: scene.visualDescription, narrationText: scene.narrationText, signal });
        } catch (cause) {
          if (!alive.current) return;
          if (!allowPendingLibrary) throw cause;
          succeeded = 'library-pending';
          return;
        }
        if (!alive.current) return;
        commit({ ...attempt, librarySaved: true });
        if (allowPendingLibrary) void refreshVideoLibrary();
        else await refreshVideoLibrary();
      }
      if (alive.current) showSuccess(`Klip dla sceny ${id} jest gotowy.`);
      succeeded = true;
    };
    try {
      await withStoryboardLock(slot, processAttempt, 'Ta scena jest już obsługiwana w innej karcie.');
    } catch (cause) {
      if (!alive.current) return false;
      const message = cause instanceof Error ? cause.message : 'Nie udało się odczytać lub zapisać zadania Veo.';
      setError(message);
      showError(message);
    } finally {
      locks.current.delete(id);
      if (alive.current) setBusy(previous => ({ ...previous, [id]: false }));
    }
    return succeeded;
  }

  const batchCandidates = scenes.filter(scene => {
    const attempt = videoStates[scene.sceneNumber];
    return !attempt?.terminalError && !attempt?.librarySaved;
  });
  const batchSelection = batchCandidates.filter(scene => selectedVideoScenes.includes(scene.sceneNumber));
  function queueSceneCost(scene: Scene) {
    const attempt = videoStates[scene.sceneNumber];
    return attempt?.operation ? 0 :
      estimateVideoCredits(attempt?.model ?? videoModel, attempt?.duration ?? videoDuration, '720p', CREDIT_COSTS.generateVideo);
  }
  function queueCost(selection: Scene[]) {
    return selection.reduce((cost, scene) => cost + queueSceneCost(scene), 0);
  }
  const batchCost = queueCost(batchSelection);
  const batchRunning = batchState?.scene !== undefined || batchState?.checking === true;
  function hasVeoClip(scene: Scene) {
    return Boolean(readyVeoTake(videoStates[scene.sceneNumber]));
  }
  const hasReadyVeoClip = scenes.some(hasVeoClip);
  const guided = guidedDraft && guidedVideoMaterials(guidedDraft, owner, project.id, videoStates);
  const mediaKeys = guided ? [...guided.required, ...guided.narration] : [];
  const availability = useRecordingAvailability(mediaKeys);
  const present = availability?.present;
  const autoSelection = batchSelection.filter(scene => guided?.neededVeo.has(scene.sceneNumber));
  const canAutoExport = guided?.hasScenes && !guided.invalidScript &&
    (!mediaKeys.length || (present && guided.required.every(key => present.has(key)))) &&
    guided.neededVeo.size === autoSelection.length;
  const speechCost = CREDIT_COSTS.generateSpeech;
  const speechCredits = (guided?.narration.filter(key => !present?.has(key)).length ?? 0) * speechCost;
  const autoVideoCost = queueCost(autoSelection);

  function openMontageFromQueue() {
    setMontageToggle({ request: montageRequest, open: true });
    montageEntry.current?.scrollIntoView({ block: 'start' });
    montageEntry.current?.focus({ preventScroll: true });
  }

  async function runVideoBatch(automatic = false) {
    if (!user?.id || batch.current || locks.current.size || exportApproval || (automatic ? !canAutoExport : !batchSelection.length)) return;
    const run = { stop: false };
    batch.current = run;
    setError(null);
    const selection = (automatic ? autoSelection : batchSelection).map(scene =>
      ({ scene, key: videoStates[scene.sceneNumber]?.key, credits: queueSceneCost(scene) }));
    let ready = 0;
    const pendingLibrary: number[] = [];
    function checkDraft(fingerprint: string) {
      if (montageFingerprint(readMontageRecovery(montageKey, scenes, aspectRatio).draft) !== fingerprint) {
        throw new Error('Montaż zmienił się po zatwierdzeniu. Sprawdź materiały i ponownie zatwierdź koszt.');
      }
    }
    try {
      let approval: StoryboardExportApproval | undefined;
      if (automatic && guided && guidedDraft) {
        setBatchState({ checking: true, message: 'Sprawdzam ustawienia i obsługę MP4…' });
        const fingerprint = montageFingerprint(guidedDraft);
        checkDraft(fingerprint);
        const currentFiles = await readRecordingAvailability(mediaKeys);
        if (guided.required.some(key => !currentFiles.has(key)) ||
            guided.narration.filter(key => !currentFiles.has(key)).length * speechCost > speechCredits) {
          throw new Error('Materiały zmieniły się po zatwierdzeniu. Sprawdź montaż i ponownie zatwierdź koszt.');
        }
        const dimensions = guidedDraft.ratio === '9:16' && guidedDraft.portraitFullHd ? { width: 1080, height: 1920 } : getPostVideoDimensions(guidedDraft.ratio);
        const { canRenderMediaOnWeb } = await import('@remotion/web-renderer');
        const support = await canRenderMediaOnWeb({ ...dimensions, ...mp4RenderOptions(guided.muted) });
        if (!support.canRender) throw new Error('Ta przeglądarka nie obsługuje wybranego eksportu MP4. Sprawdź rozdzielczość w montażu.');
        checkDraft(fingerprint);
        approval = { fingerprint, speechCredits };
      }
      for (const { scene, key, credits } of selection) {
        if (!alive.current || run.stop) break;
        if (approval) checkDraft(approval.fingerprint);
        setBatchState({ scene: scene.sceneNumber, message: `Scena ${scene.sceneNumber} · gotowe ${ready} z ${selection.length}` });
        const outcome = await handleVideo(scene, { approved: { key, credits }, allowPendingLibrary: automatic });
        if (!outcome) {
          if (alive.current) setBatchState({ message: `Zatrzymano na scenie ${scene.sceneNumber}. Sprawdź zadanie tej sceny przed wznowieniem.` });
          return;
        }
        if (outcome === 'library-pending') pendingLibrary.push(scene.sceneNumber);
        ready++;
      }
      if (alive.current) {
        setBatchState({ message: run.stop
          ? `Zatrzymano po bieżącej scenie. Gotowe ${ready} z ${selection.length} ujęć.`
          : approval ? (pendingLibrary.length
            ? `Ujęcia gotowe do montażu. Zapis w bibliotece do ponowienia dla scen: ${pendingLibrary.join(', ')}.`
            : 'Ujęcia gotowe do montażu.')
            : `Klipy gotowe do montażu: ${ready} z ${selection.length}.` });
        if (!run.stop && approval) setExportApproval(approval);
        if (!run.stop && (approval || openMontageAfterQueue)) openMontageFromQueue();
      }
    } catch (cause) {
      if (alive.current) {
        setBatchState({ message: 'Video Story zatrzymane przed eksportem.' });
        const message = cause instanceof Error ? cause.message : 'Nie udało się uruchomić Video Story.';
        showError(message);
        setError(message);
      }
    } finally {
      batch.current = null;
    }
  }

  async function handlePlayNarration(scene: Scene) {
    const request = ++narrationRequest.current;
    const isCurrent = () => alive.current && narrationRequest.current === request;
    narrationSource.current?.stop();
    narrationSource.current = null;
    setLoadingNarration(scene.sceneNumber);
    try {
      const AudioCtx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) throw new Error('Ta przeglądarka nie obsługuje odsłuchu lektora.');
      const context = narrationContext.current ??= new AudioCtx();
      await context.resume();
      if (!isCurrent()) return;
      const audio = await sceneNarration(owner, project.id, scene.sceneNumber, scene.narrationText);
      if (!isCurrent()) return;
      const buffer = await context.decodeAudioData(await audio.arrayBuffer());
      if (!isCurrent()) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.onended = () => {
        source.disconnect();
        if (narrationSource.current === source) narrationSource.current = null;
      };
      source.start();
      narrationSource.current = source;
    } catch (error) {
      if (!isCurrent()) return;
      const message = error instanceof Error ? error.message : 'Błąd generowania narracji głosowej.';
      setError(message);
      showError(message);
    } finally {
      if (isCurrent()) setLoadingNarration(undefined);
    }
  }

  return (
    <div className="w-full max-w-[1300px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
      {/* Header & Status Indicator */}
      <div className="space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-[11px] font-mono text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          CINEMATIC STORYBOARD & VIDEO LAB v4.2 • NEURAL DIRECTING
        </div>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Wyreżyseruj Wizualną Opowieść (Storyboard AI)
            </h1>
            <p className="mt-1 text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-2xl">
              Rozbij koncepcję na sekwencję kinowych kadrów, wygeneruj lektora neuralnego 24kHz i stwórz wideo dopasowane do YouTube, Reels i TikToka.
            </p>
          </div>

          <Link
            href="/generator"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs font-mono text-slate-700 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-zinc-600 transition-colors self-start md:self-auto"
          >
            <span>Przejdź do Post Studio</span>
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
      </div>

      {/* Telemetry Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-500">Wyreżyserowane Sceny</div>
          <div className="mt-1 text-2xl font-bold font-mono text-slate-900 dark:text-zinc-100">{scenes.length}</div>
          <div className="mt-1 text-xs text-emerald-600 dark:text-emerald-400 font-mono">
            {isCustomGenerated ? 'Sekwencja autorska' : 'Masterclass benchmark'}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-500">Format Kadru</div>
          <div className="mt-1 text-2xl font-bold font-mono text-slate-900 dark:text-zinc-100">{aspectRatio}</div>
          <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400 font-mono">
            {aspectRatio === '16:9' ? 'YouTube / Panoramiczny' : 'Reels / TikTok Vertical'}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-500">Neural Speech Engine</div>
          <div className="mt-1 text-2xl font-bold font-mono text-slate-900 dark:text-zinc-100">24 kHz</div>
          <div className="mt-1 text-xs text-cyan-600 dark:text-cyan-400 font-mono">HD Audio Playback</div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-500">Silnik Generacji Wideo</div>
          <div className="mt-1 text-2xl font-bold font-mono text-slate-900 dark:text-zinc-100">Veo AI</div>
          <div className="mt-1 text-xs text-amber-600 dark:text-amber-400 font-mono">Visual Prompting Ready</div>
        </div>
      </div>

      {/* Creation & Prompt Studio */}
      <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 lg:p-7 space-y-6 shadow-2xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <svg className="w-4 h-4 text-emerald-600 dark:text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <polygon points="10 8 16 12 10 16 10 8" />
              </svg>
              {postBrief ? 'Scenopis Video Story z posta' : 'Koncepcja Nowego Scenariusza'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {postBrief ? 'Utwórz scenopis, a następnie sprawdź koszt ujęć Veo przed uruchomieniem kolejki.' :
                'Opisz zarys fabuły, problem do rozwiązania lub produkt. AI automatycznie wygeneruje ujęcia kamerowe i tekst lektorski.'}
            </p>
          </div>

          {/* Aspect Ratio Selector */}
          <div className="flex items-center gap-2 bg-slate-50 dark:bg-zinc-950 p-1 rounded-xl border border-slate-200 dark:border-zinc-800">
            <button
              type="button" aria-pressed={aspectRatio === '16:9'} onClick={() => changeAspectRatio('16:9')}
              disabled={Boolean(pendingPlan) || isLoading || batchRunning || Boolean(exportApproval)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-all ${
                aspectRatio === '16:9'
                  ? 'bg-[#1AAE8A] text-white font-bold shadow'
                  : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              16:9 Poziom
            </button>
            <button
              type="button" aria-pressed={aspectRatio === '9:16'} onClick={() => changeAspectRatio('9:16')}
              disabled={Boolean(pendingPlan) || isLoading || batchRunning || Boolean(exportApproval)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-all ${
                aspectRatio === '9:16'
                  ? 'bg-[#1AAE8A] text-white font-bold shadow'
                  : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              9:16 Pion (Reels)
            </button>
          </div>
        </div>

        {/* Input & Action */}
        <div className="flex flex-col sm:flex-row gap-3">
          <textarea
            rows={postBrief ? 4 : 2}
            aria-label="Temat lub tekst scenopisu"
            readOnly={Boolean(pendingPlan) || isLoading}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            onKeyDown={event => {
              if (!previousPlan && event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void handleGenerateScenes();
              }
            }}
            placeholder="Wpisz temat np. 'Jak w 60 sekund wytłumaczyć automatyzację procesów w nowoczesnej firmie'..."
            className="flex-1 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 focus:border-emerald-500 dark:focus:border-emerald-500 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-zinc-100 placeholder-slate-400 dark:placeholder-zinc-500 outline-none transition-colors"
          />
          <button
            onClick={handleGenerateScenes}
            disabled={isLoading || !topic.trim()}
            className="px-6 py-3 rounded-xl bg-[#1AAE8A] hover:bg-[#169777] text-white font-mono font-bold text-xs flex items-center justify-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-50 shrink-0"
          >
            {isLoading ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Reżyserowanie Scen...</span>
              </>
            ) : (
              <>
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
                </svg>
                <span>{previousPlan ? 'Wznów wcześniejszy scenopis' : pendingPlan ? 'Wznów scenopis' : postBrief ? 'Utwórz scenopis Video Story' : 'Wyreżyseruj Scenopis AI'}</span>
              </>
            )}
          </button>
        </div>
        {pendingPlan && !isLoading && <p className="text-sm">{previousPlan
          ? 'Tekst nowego posta jest zachowany. Wznów wcześniejsze zadanie, zanim utworzysz nowy scenopis.'
          : 'Możesz wznowić poprzednią próbę przygotowania scenopisu.'}</p>}

        {/* Quick Inspiration Pills */}
        <div className="space-y-2">
          <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-500 uppercase tracking-wider">
            Szybkie Presety Reżyserskie:
          </div>
          <div className="flex flex-wrap gap-2">
            {QUICK_PROMPT_PRESETS.map((preset) => (
              <button
                key={preset.label}
                disabled={Boolean(pendingPlan) || isLoading}
                onClick={() => setTopic(preset.topic)}
                className="text-xs font-mono px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:border-emerald-500/40 dark:hover:border-emerald-500/40 transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 text-xs font-mono flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-red-500" />
            {error}
          </div>
        )}
      </div>

      {!postBrief && <section
        aria-labelledby="storyboard-video-settings"
        className="grid gap-4 rounded-2xl border border-violet-200 bg-violet-50/70 p-5 dark:border-violet-900/60 dark:bg-violet-950/20 sm:grid-cols-[1fr_auto_auto] sm:items-end"
      >
        <div>
          <h3 id="storyboard-video-settings" className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Ustawienia generowania ujęcia
          </h3>
          <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
            Wybierz model i długość przed generowaniem. Veo Lite 4 s jest ustawieniem oszczędnym; każde nowe ujęcie kosztuje co najmniej 200 kredytów.
          </p>
        </div>
        <label className="grid gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300">
          Model
          <select
            disabled={batchRunning || Boolean(exportApproval)}
            value={videoModel}
            onChange={(event) => updateVeoQueue({ model: event.target.value as VideoModel })}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <option value="veo-3.1-lite-generate-preview">Veo Lite · 720p</option>
            <option value="veo-3.1-fast-generate-preview">Veo Fast · 720p</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300">
          Długość klipu
          <select
            disabled={batchRunning || Boolean(exportApproval)}
            value={videoDuration}
            onChange={(event) => updateVeoQueue({ duration: Number(event.target.value) as VeoQueueSettings['duration'] })}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <option value={4}>4 sekundy</option>
            <option value={6}>6 sekund</option>
            <option value={8}>8 sekund</option>
          </select>
        </label>
      </section>}

      {userId && (
        <section aria-labelledby="video-library-heading" className="space-y-4 rounded-2xl border border-violet-200 bg-white p-5 shadow-sm dark:border-violet-900/50 dark:bg-zinc-900">
          <div>
            <h3 id="video-library-heading" className="text-base font-bold text-slate-900 dark:text-zinc-100">Twoja biblioteka wideo</h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">Klipy Veo i eksporty Remotion zostają tu po odświeżeniu strony.</p>
          </div>
          {relatedVersion && <RelatedStoryboardVersion key={JSON.stringify(relatedVersion)} userId={userId}
            request={relatedVersion} onClose={closeRelatedVersion} onDownload={downloadLibraryVideo}
            onUseAsBackground={useLibraryVideoAsBackground} onOpenMontage={onOpenMontage} openingMontage={openingMontage}
            noteAssignmentRevision={noteAssignmentRevision}
            onNotesChanged={() => setLibraryNoteRevision(value => value + 1)} />}
          <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
            event.preventDefault();
            const query = libraryQuery.trim();
            if (query === librarySearch) { void refreshVideoLibrary(); return; }
            libraryRequest.current?.abort();
            setVideoLibrary({ assets: [], nextCursor: null, status: 'loading' });
            setLibrarySearch(query);
          }}>
            <label className="flex flex-col gap-1 text-sm">
              Szukaj po tytule storyboardu lub nazwie wersji
              <input type="search" maxLength={120} value={libraryQuery} onChange={event => setLibraryQuery(event.target.value)}
                className="rounded-lg border border-violet-300 bg-transparent px-3 py-2" />
            </label>
            <button type="submit" className="rounded-lg border border-violet-300 px-3 py-2 text-sm font-semibold">Szukaj</button>
            {librarySearch && <button type="button" className="px-3 py-2 text-sm underline" onClick={() => {
              libraryRequest.current?.abort();
              setLibraryQuery('');
              setVideoLibrary({ assets: [], nextCursor: null, status: 'loading' });
              setLibrarySearch('');
            }}>Wyczyść wyszukiwanie</button>}
          </form>
          {videoLibrary.status === 'loading' && <p role="status" className="text-sm">Wczytuję bibliotekę wideo…</p>}
          {videoLibrary.status === 'error' && <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm text-red-700 dark:text-red-300">Nie udało się wczytać biblioteki wideo.</p>
            <button type="button" onClick={() => void refreshVideoLibrary()}
              className="min-h-10 rounded-lg border border-violet-300 px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600">Odśwież</button>
          </div>}
          {videoLibrary.status === 'ready' && videoLibrary.assets.length === 0 && <p className="text-sm">{librarySearch ? 'Brak filmów pasujących do wyszukiwania.' : 'W bibliotece nie ma jeszcze filmów.'}</p>}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from(libraryCards, ([key, versions]) => (
              <StoryboardLibraryCard key={key} userId={userId} versions={versions} externalNoteRevision={libraryNoteRevision} noteAssignmentRevision={noteAssignmentRevision} onDownload={downloadLibraryVideo} onOpenMontage={onOpenMontage} openingMontage={openingMontage}
                onViewSource={viewSource} onCompareSource={compareSource} onPlaybackUrlChange={updateLibraryPlaybackUrl}
                onUseAsBackground={useLibraryVideoAsBackground} />
            ))}
          </div>
          {videoLibrary.nextCursor && videoLibrary.status !== 'loading' && videoLibrary.status !== 'error' && (
            <div className="flex flex-wrap items-center gap-3">
              {videoLibrary.status === 'moreError' && <p role="alert" className="text-sm text-red-700 dark:text-red-300">Nie udało się wczytać starszych filmów.</p>}
              {videoLibrary.status === 'loadingMore' && <p role="status" className="text-sm">Wczytuję starsze filmy…</p>}
              <button type="button" onClick={loadMoreVideos} disabled={videoLibrary.status === 'loadingMore'}
                className="min-h-10 rounded-lg border border-violet-300 px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-60">
                {videoLibrary.status === 'moreError' ? 'Ponów wczytywanie' : 'Pokaż więcej'}
              </button>
            </div>
          )}
        </section>
      )}

      {!postBrief && <>
      <button ref={montageEntry} type="button" aria-expanded={montageOpen} className="scroll-mt-20 rounded-lg border border-violet-300 px-4 py-2 font-semibold" onClick={() => {
        if (montageOpen) setExportApproval(undefined);
        setMontageToggle({ request: montageRequest, open: !montageOpen });
      }}>
        {montageOpen ? 'Zamknij montaż' : 'Zmontuj cały storyboard'}
      </button>
      {montageOpen && <StoryboardMontage owner={owner} project={project.id} projectTitle={project.topic || 'Scenopis przykładowy'} scenes={scenes} attempts={videoStates} ratio={aspectRatio} sourceVersion={project.sourceVersion} noteContext={montageRequest?.note}
        archivedTakes={project.archivedTakes}
        exportApproval={exportApproval} onAutoExportFinished={approval => setExportApproval(current => current === approval ? undefined : current)}
        onViewSource={userId ? viewSource : undefined} onCompareSource={userId ? compareSource : undefined}
        notesRevision={libraryNoteRevision} onLibrarySaved={refreshVideoLibrary}
        onDraftChanged={() => setDraftRevision(value => value + 1)}
        onNoteAssignmentChanged={() => setNoteAssignmentRevision(value => value + 1)} />}

      {/* Storyboard Scenes List */}
      <div className="space-y-6">
        <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-zinc-800">
          <div className="flex items-center gap-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100 font-mono">Sekwencja Scenopisowa</h3>
            <span className="px-2 py-0.5 text-xs font-mono rounded bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400 border border-slate-200 dark:border-zinc-700">
              {scenes.length} sceny
            </span>
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-zinc-500">
            {isCustomGenerated ? 'Wygenerowano dla Twojego tematu' : 'Pokaz wzorcowy masterclass'}
          </span>
        </div>

        {userId && isCustomGenerated && (batchCandidates.length > 0 || batchState || hasReadyVeoClip || guided) && <details open={project.guidedVideoStory} className="rounded-xl border border-violet-200 p-4 dark:border-violet-800">
          <summary ref={queueSummary} className="scroll-mt-20 cursor-pointer text-sm font-semibold focus-visible:ring-2 focus-visible:ring-violet-600">
            {batchCandidates.length > 0 ? 'Przygotuj ujęcia Veo dla wybranych scen' : 'Ujęcia Veo do montażu'}
          </summary>
          <div className="mt-3 space-y-3 text-sm">
            {batchCandidates.length > 0 && <>
              <p>Ujęcia są zamawiane po kolei. Limit kredytów obejmuje nowe sceny i zamówienia, których startu jeszcze nie potwierdzono.</p>
              <fieldset disabled={batchRunning || Boolean(exportApproval)} className="flex flex-wrap gap-x-4 gap-y-1">
                <legend className="mb-1">Sceny do przygotowania</legend>
                {batchCandidates.map(scene => <label key={scene.sceneNumber} className="flex min-h-9 items-center gap-2">
                  <input type="checkbox" className="accent-violet-600" checked={selectedVideoScenes.includes(scene.sceneNumber)}
                    onChange={event => {
                      const { checked } = event.currentTarget;
                      updateVeoQueue({ sceneIds: checked ? [...selectedVideoScenes, scene.sceneNumber] : selectedVideoScenes.filter(id => id !== scene.sceneNumber) });
                    }} />
                  Scena {scene.sceneNumber}{videoStates[scene.sceneNumber] && ' · wznów zadanie'}
                </label>)}
              </fieldset>
              <label className="flex min-h-9 items-center gap-2">
                <input type="checkbox" className="accent-violet-600" disabled={batchRunning || Boolean(exportApproval)}
                  checked={openMontageAfterQueue} onChange={event => updateVeoQueue({ openMontage: event.currentTarget.checked })} />
                Otwórz montaż po zakończeniu kolejki
              </label>
              <button type="button" disabled={batchRunning || Boolean(exportApproval) || !batchSelection.length || Object.values(busy).some(Boolean)}
                onClick={() => void runVideoBatch()} className="min-h-10 rounded-md border px-3 font-semibold focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
                {batchCost > 0 ? `Przygotuj ujęcia · do ${batchCost} kr.` : 'Wznów wybrane zadania'}
              </button>
            </>}
            {canAutoExport && <div className="space-y-1">
              <button type="button" disabled={batchRunning || Boolean(exportApproval) || Object.values(busy).some(Boolean)}
                onClick={() => void runVideoBatch(true)} className="min-h-10 rounded-md bg-violet-700 px-3 font-semibold text-white focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-50">
                Utwórz Video Story MP4 · {autoVideoCost + speechCredits > 0 ? `do ${autoVideoCost + speechCredits} kr.` : 'bez opłaty'}
              </button>
              <p>Ujęcia do {autoVideoCost} kr. · brakujące nagrania lektora do {speechCredits} kr. · eksport bez opłaty.</p>
            </div>}
            {guided && !canAutoExport && (guided.invalidScript ||
              (availability && (!present || guided.required.some(key => !present.has(key))))) &&
              <p role="status">Sprawdź brakujące pliki lub tekst lektora w montażu przed utworzeniem Video Story.</p>}
            {batchRunning && <button type="button" onClick={() => { if (batch.current) batch.current.stop = true; }}
              className="min-h-10 rounded-md px-2 underline focus-visible:ring-2 focus-visible:ring-violet-600">Zatrzymaj po tej scenie</button>}
            {batchState && <p role="status">{batchState.message}</p>}
            {hasReadyVeoClip && !batchRunning && <button type="button" onClick={openMontageFromQueue}
              className="min-h-10 rounded-md border border-violet-300 px-3 font-semibold focus-visible:ring-2 focus-visible:ring-violet-600">
              Przejdź do montażu
            </button>}
          </div>
        </details>}

        <div className="space-y-6">
          {scenes.map(scene => {
            const attempt = videoStates[scene.sceneNumber];
            const take = readyVeoTake(attempt);
            const video = take?.video;
            const showingPreviousTake = Boolean(take && take.key !== attempt?.key);
            const path = video?.privateVideoPath;
            const url = path ? privateVideoUrls[path] ?? video.uri : video?.uri;
            return <SceneCard
              key={attempt?.key ?? scene.sceneNumber}
              scene={scene}
              totalScenes={scenes.length}
              onGenerateVideo={() => void handleVideo(scene, { approved: { key: attempt?.key, credits: queueSceneCost(scene) } })}
              onPlayNarration={handlePlayNarration}
              onOpenRemotion={(selectedScene, backgroundVideoUrl) => setRemotionDraft({
                scene: selectedScene, backgroundVideoUrl, privateVideoPath: video?.privateVideoPath, aspectRatio: take?.aspectRatio ?? aspectRatio,
              })}
              onRetrySave={() => void handleVideo(scene, { approved: { key: attempt?.key, credits: 0 } })}
              onRecoverStored={attempt?.terminalError && attempt.operation?.operationToken
                ? () => void handleVideo(scene, { recoverStored: true }) : undefined}
              onNewTake={(attempt?.terminalError || attempt?.librarySaved) && !busy[scene.sceneNumber] && !batchRunning && !exportApproval ? () => {
                const cost = estimateVideoCredits(videoModel, videoDuration, '720p', CREDIT_COSTS.generateVideo);
                if (window.confirm(`Zamówić nowe ujęcie za ${cost} kr.? Poprzednie zadanie może być już rozliczone.`)) void handleVideo(scene, { newTake: true });
              } : undefined}
              terminalError={attempt?.terminalError}
              videoUrl={url}
              renewVideoSource={userId && path ? async signal => {
                const freshUrl = await getPrivateVideoPlaybackUrl(userId, path, signal);
                signal.throwIfAborted();
                setPrivateVideoUrls(current => ({ ...current, [path]: freshUrl }));
                return freshUrl;
              } : undefined}
              backgroundVideoUrl={url}
              librarySaveError={Boolean(url && !showingPreviousTake && !attempt?.librarySaved && !busy[scene.sceneNumber])}
              isGeneratingVideo={Boolean(busy[scene.sceneNumber])}
              videoActionDisabled={batchRunning || Boolean(exportApproval)}
              canResumeVideo={Boolean(attempt)}
              videoCredits={queueSceneCost(scene)}
              showingPreviousTake={showingPreviousTake}
              isGeneratingAudio={loadingNarration === scene.sceneNumber}
            />;
          })}
        </div>
      </div>
      </>}
      {remotionDraft && (
        <PostVideoModal
          post={{
            id: `storyboard-scene-${remotionDraft.scene.sceneNumber}`,
            postText: remotionDraft.scene.narrationText,
            callToAction: null,
            imageUrl: null,
          }}
          initialBackgroundVideoUrl={remotionDraft.backgroundVideoUrl}
          initialBackgroundVideoPath={remotionDraft.privateVideoPath}
          initialAspectRatio={remotionDraft.aspectRatio}
          onLibrarySaved={refreshVideoLibrary}
          onClose={() => setRemotionDraft(null)}
        />
      )}
    </div>
  );
};

export default StoryboardView;
