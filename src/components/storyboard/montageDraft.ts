import type { Scene } from '@/types';
import { SCENE_SPEECH_MAX_CHARS } from '@/shared/storyboardSpeech';
import { POST_VIDEO_FPS as fps, type PostVideoAspectRatio } from '../postVideo/postVideoModel';
import { readyVeoTake, type ReadyVeoTake, type VeoAttempt } from './veoRecovery';
import type { SceneFraming } from './sceneFraming';
import { captionBottom, readCaptionBottom, type CaptionTiming } from './captionTiming';

export type ClipEnding = 'freeze' | 'loop';
export interface ClipAudio { enabled: boolean; volume: number }
export const defaultClipAudio: Readonly<ClipAudio> = { enabled: false, volume: 20 };

export function clipAudioGain(value?: ClipAudio): number | undefined {
  return value?.enabled ? value.volume / 100 : undefined;
}
export interface ClipRange { start: number; end: number }

interface SavedClipRange extends ClipRange { sourceKey: string }

export function clipRange(value: ClipRange | undefined, sourceFrames: number): ClipRange {
  if (value && Number.isSafeInteger(value.start) && value.start >= sourceFrames) return { start: 0, end: sourceFrames };
  const start = value && Number.isSafeInteger(value.start) ? Math.max(0, Math.min(sourceFrames - 1, value.start)) : 0;
  const end = value && Number.isSafeInteger(value.end) ? Math.max(start + 1, Math.min(sourceFrames, value.end)) : sourceFrames;
  return { start, end };
}

interface SavedCut {
  ending?: ClipEnding;
  omitted?: true;
  trim?: SavedClipRange;
  framing?: Partial<Record<PostVideoAspectRatio, SceneFraming>>;
  captionTiming?: CaptionTiming;
  id: number;
  caption: string;
  narrationText?: string;
  captionsLinked?: boolean;
  video?: { key: string; name: string; url?: string; privateVideoPath?: string; durationSeconds?: number };
  audio?: { key: string; name: string };
  clipAudio?: ClipAudio;
  noVoice?: true;
}
export interface Cut extends SavedCut { ending: ClipEnding; narrationText: string; captionsLinked: boolean }
export interface MontageMusic { key: string; name: string; volume: number }
export interface Draft {
  cuts: Cut[];
  ratio: PostVideoAspectRatio;
  voice: boolean;
  normalizeVoice?: true;
  music?: MontageMusic;
  portraitCaptionBottom?: number;
  portraitFullHd?: true;
}
export interface SavedDraft extends Omit<Draft, 'cuts'> { cuts: SavedCut[] }

export function montageDraft(scenes: Scene[], ratio: PostVideoAspectRatio, saved?: SavedDraft): Draft {
  const cuts = saved?.cuts ?? scenes.map(scene => ({ id: scene.sceneNumber, caption: scene.narrationText }));
  const originals = new Map(scenes.map(scene => [scene.sceneNumber, scene.narrationText]));
  if ((saved && (!['9:16', '16:9'].includes(saved.ratio) || typeof saved.voice !== 'boolean')) ||
      cuts.length !== originals.size || new Set(cuts.map(cut => cut.id)).size !== originals.size) throw new Error('Niepoprawny szkic.');
  const portraitCaptionBottom = readCaptionBottom(saved?.portraitCaptionBottom);
  const music = saved?.music;
  if (music !== undefined && (!music || typeof music.key !== 'string' || !music.key || typeof music.name !== 'string' ||
      !Number.isInteger(music.volume) || music.volume < 0 || music.volume > 100)) throw new Error('Niepoprawny podkład muzyczny.');
  return { ratio: saved?.ratio ?? ratio, voice: saved?.voice ?? true,
    ...(portraitCaptionBottom !== captionBottom.default ? { portraitCaptionBottom } : {}),
    ...(saved?.normalizeVoice === true ? { normalizeVoice: true as const } : {}),
    ...(music && { music }),
    ...(saved?.portraitFullHd === true ? { portraitFullHd: true as const } : {}), cuts: cuts.map((cut: SavedCut): Cut => {
    const original = originals.get(cut.id);
    if (original === undefined || typeof cut.caption !== 'string' ||
      (cut.narrationText !== undefined && typeof cut.narrationText !== 'string') ||
      (cut.captionsLinked !== undefined && typeof cut.captionsLinked !== 'boolean')) throw new Error('Niepoprawna scena.');
    const narrationText = cut.narrationText ?? original;
    const captionsLinked = cut.captionsLinked ?? cut.caption === narrationText;
    const ending = cut.ending ?? (saved ? 'loop' : 'freeze');
    if (ending !== 'loop' && ending !== 'freeze') throw new Error('Niepoprawne zakończenie sceny.');
    const clipAudio = cut.clipAudio && {
      enabled: cut.clipAudio.enabled === true,
      volume: Number.isFinite(cut.clipAudio.volume)
        ? Math.max(0, Math.min(100, Math.round(cut.clipAudio.volume)))
        : defaultClipAudio.volume,
    };
    return { ...cut, clipAudio, noVoice: cut.noVoice === true ? true : undefined, omitted: cut.omitted === true ? true : undefined, ending, narrationText, captionsLinked, caption: captionsLinked ? narrationText : cut.caption };
  }) };
}

export function needsSceneVoice(cut: Cut, voice: boolean): boolean {
  return voice && !cut.noVoice && Boolean(cut.audio || cut.narrationText.trim());
}

export function editNarration(cut: Cut, narrationText: string): Partial<Cut> {
  return cut.captionsLinked ? { narrationText, caption: narrationText } : { narrationText };
}

export function selectedVideo(cut: Cut, attempt?: VeoAttempt): Cut['video'] {
  const take = readyVeoTake(attempt);
  if (!take || (cut.video && cut.video.key !== take.key)) return cut.video;
  return { ...videoFromVeoTake(take), durationSeconds: cut.video?.durationSeconds };
}

export function videoFromVeoTake(take: ReadyVeoTake, name = 'Klip Veo'): NonNullable<Cut['video']> {
  const source = take.video;
  return source.privateVideoPath
    ? { key: take.key, name, privateVideoPath: source.privateVideoPath }
    : { key: take.key, name, url: source.uri };
}

export function replacementClip(cut: Cut, previous: Cut['video'], video: NonNullable<Cut['video']>, durationSeconds: number): Partial<Cut> {
  const trim = cut.trim && cut.trim.sourceKey === previous?.key
    ? { ...cut.trim, sourceKey: video.key } : undefined;
  let captionTiming = cut.captionTiming;
  if (captionTiming && previous) {
    // Timing linked to narration stays tied to its original recording.
    const range = clipRange(trim, Math.ceil(durationSeconds * fps));
    try {
      const source: unknown = JSON.parse(captionTiming.source);
      if (Array.isArray(source) && source.length === 4 && source[0] === previous.key && source[1] === cut.caption) {
        captionTiming = { ...captionTiming, source: JSON.stringify([video.key, source[1], range.end - range.start, source[3]]) };
      }
    } catch {
      // Older drafts may carry an unreadable timing signature.
    }
  }
  return { video: { ...video, durationSeconds }, trim, captionTiming };
}

export function scriptProblem(text: string) {
  if (!text.trim()) return 'Wpisz tekst lektora.';
  if (text.trim().length > SCENE_SPEECH_MAX_CHARS) return `Skróć tekst do ${SCENE_SPEECH_MAX_CHARS} znaków.`;
  return '';
}
