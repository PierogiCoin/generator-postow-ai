import type { GenerationResult } from '../../types';

export const POST_VIDEO_FPS = 24;
export const POST_VIDEO_WIDTH = 720;
export const POST_VIDEO_HEIGHT = 1280;
export const POST_VIDEO_FRAMES_PER_SCENE = 96;
export const POST_VIDEO_MAX_SECONDS = 60;
export const POST_VIDEO_MAX_CAPTIONS = 120;

export type PostVideoAspectRatio = '9:16' | '16:9';

export interface VideoFileDetails {
  width: number;
  height: number;
  durationSeconds: number;
}

export function getPostVideoDimensions(aspectRatio: PostVideoAspectRatio) {
  return aspectRatio === '16:9'
    ? { width: POST_VIDEO_HEIGHT, height: POST_VIDEO_WIDTH }
    : { width: POST_VIDEO_WIDTH, height: POST_VIDEO_HEIGHT };
}

export interface PostVideoSlide {
  id: string;
  label: string;
  text: string;
  /** Absent in legacy drafts: retain their original four-second timing. */
  durationSeconds?: number;
  layout?: import('./postVideoVisuals').VideoSceneLayout;
  icon?: import('./postVideoVisuals').VideoIcon;
  imageDataUrl?: string | null;
  originalText?: string;
  visualBrief?: string;
}

export interface PostVideoCaption {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
}

const frameTimeMs = (frame: number) => frame / POST_VIDEO_FPS * 1000;

function firstFrameAtOrAfter(ms: number): number {
  const frame = Math.floor(ms * POST_VIDEO_FPS / 1000);
  return frameTimeMs(frame) >= ms ? frame : frame + 1;
}

export function captionHasFrame(caption: Pick<PostVideoCaption, 'startMs' | 'endMs'>): boolean {
  return frameTimeMs(firstFrameAtOrAfter(caption.startMs)) < caption.endMs;
}

export function fitCaptionToFrame(caption: PostVideoCaption): PostVideoCaption {
  const frame = Math.min(firstFrameAtOrAfter(caption.startMs), POST_VIDEO_MAX_SECONDS * POST_VIDEO_FPS - 1);
  return { ...caption, startMs: Math.min(caption.startMs, frameTimeMs(frame)), endMs: Math.max(caption.endMs, frameTimeMs(frame + 1)) };
}

const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
export function postVideoRenderError(slides: PostVideoSlide[], captions: PostVideoCaption[]): string | null {
  if (!slides.some((slide) => slide.text.trim())) return 'Wpisz tekst przynajmniej jednej sceny.';
  if (slides.some((slide) => slide.text.length > 220 || (slide.durationSeconds !== undefined && (!Number.isFinite(slide.durationSeconds) || slide.durationSeconds < 2 || slide.durationSeconds > 15)))) return 'Podziel długą scenę (maks. 220 znaków) i ustaw czas od 2 do 15 sekund. Tekst nie został ucięty.';
  if (captions.length > POST_VIDEO_MAX_CAPTIONS) return `Film może mieć maksymalnie ${POST_VIDEO_MAX_CAPTIONS} napisów.`;
  if (captions.some((caption) => !Number.isFinite(caption.startMs) || !Number.isFinite(caption.endMs)
    || caption.startMs < 0 || caption.endMs <= caption.startMs || !caption.text.trim())) {
    return 'Każdy napis musi mieć treść i prawidłowy czas końcowy późniejszy niż początkowy.';
  }
  if (getPostVideoDuration(slides, captions) > POST_VIDEO_MAX_SECONDS * POST_VIDEO_FPS) {
    return `Film może trwać maksymalnie ${POST_VIDEO_MAX_SECONDS} sekund. Popraw czasy scen lub napisów — niczego nie ucięto.`;
  }
  const invisibleCaption = captions.findIndex(caption => !captionHasFrame(caption));
  if (invisibleCaption >= 0) return `Napis nr ${invisibleCaption + 1} wypada między klatkami. Dopasuj jego czas przed eksportem.`;
  return null;
}
export function estimateSceneSeconds(text: string): number {
  return Math.min(15, Math.max(4, Math.ceil(clean(text).split(/\s+/).length / 2.5 + 1)));
}

/** Lossless word-boundary pagination, including unbroken URLs/long tokens. */
export function splitSceneText(text: string): string[] {
  const chunks: string[] = [];
  let rest = clean(text);
  while (rest.length > 140) {
    const boundary = rest.lastIndexOf(' ', 140);
    let end = boundary > 0 ? boundary : 140;
    if (/[\uD800-\uDBFF]/.test(rest[end - 1])) end--;
    chunks.push(rest.slice(0, end));
    rest = rest.slice(end).trimStart();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export function buildPostVideoSlides(post: Pick<GenerationResult, 'postText' | 'callToAction'>): PostVideoSlide[] {
  const lines = post.postText.split(/\n+/).map(clean).filter(Boolean);
  const sentences = lines.length > 1
    ? lines
    : (lines[0]?.match(/[^.!?]+[.!?]?/g) ?? []).map(clean).filter(Boolean);

  const hook = sentences[0] || clean(post.postText);
  const middle = sentences.slice(1).join(' ');
  const action = clean(post.callToAction || '');
  const slides: PostVideoSlide[] = [];

  const append = (id: string, label: string, text: string) => splitSceneText(text).forEach((part, i) => {
    slides.push({ id: i ? `${id}-${i}` : id, label, text: part, durationSeconds: estimateSceneSeconds(part) });
  });
  append('hook', 'Początek', hook);
  append('message', 'Sedno', middle);
  if (action && !clean(post.postText).toLowerCase().includes(action.toLowerCase())) append('action', 'Wezwanie do działania', action);

  return slides;
}

export function getPostVideoDuration(slides: PostVideoSlide[], captions: PostVideoCaption[] = []): number {
  const sceneFrames = slides.reduce((sum, slide) => sum + getSceneFrames(slide), 0);
  const captionFrames = captions.reduce((latest, caption) => Math.max(latest, Math.ceil((caption.endMs / 1000) * POST_VIDEO_FPS)), 0);
  return Math.max(sceneFrames, captionFrames);
}

export function getSceneFrames(slide: PostVideoSlide): number {
  return Math.round((slide.durationSeconds ?? 4) * POST_VIDEO_FPS);
}

function parseTimestamp(value: string): number | null {
  const normalized = value.trim();
  const full = normalized.match(/^(\d+):([0-5]?\d):([0-5]?\d)[,.](\d{1,3})$/);
  const short = normalized.match(/^([0-5]?\d):([0-5]?\d)[,.](\d{1,3})$/);
  if (!full && !short) return null;
  const millisecondsValue = full?.[4] ?? short?.[3];
  if (!millisecondsValue) return null;
  const hours = Number(full?.[1] ?? 0);
  const minutes = Number(full?.[2] ?? short?.[1]);
  const seconds = Number(full?.[3] ?? short?.[2]);
  const milliseconds = Number(millisecondsValue.padEnd(3, '0'));
  return (((hours * 60 + minutes) * 60 + seconds) * 1000) + milliseconds;
}

export function parseSubtitleFile(source: string): PostVideoCaption[] {
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r/g, '').trim();
  if (!normalized) throw new Error('Plik napisów jest pusty.');
  if (!normalized.includes('-->')) throw new Error('Nie znaleziono napisów w formacie SRT lub WebVTT.');

  const blocks = normalized.split(/\n\s*\n/);
  const captions: PostVideoCaption[] = [];
  for (const [blockIndex, block] of blocks.entries()) {
    const lines = block.split('\n').map((line) => line.trimEnd());
    if ((blockIndex === 0 && /^WEBVTT(?:[ \t]|$)/.test(lines[0] ?? '')) || /^(?:NOTE(?:\s|$)|STYLE\s*$|REGION\s*$)/.test(lines[0] ?? '')) continue;
    const captionNumber = captions.length + 1;
    const timingIndex = lines.findIndex((line) => line.includes('-->'));
    if (timingIndex < 0) throw new Error(`Nieprawidłowy blok napisów nr ${captionNumber}. Brakuje znacznika czasu; nic nie wczytano.`);
    const [startValue, endAndSettings] = lines[timingIndex].split('-->');
    const endValue = endAndSettings.trim().split(/\s+/)[0];
    const startMs = parseTimestamp(startValue);
    const endMs = parseTimestamp(endValue);
    const text = lines.slice(timingIndex + 1).join('\n').trim().replace(/<\/?(?:b|i|u|c(?:\.[\w-]+)?|v(?:\s+[^>]*)?)>/gi, '');
    if (startMs === null || endMs === null || endMs <= startMs || !text) {
      throw new Error(`Nieprawidłowy blok napisów nr ${captionNumber} (${lines[timingIndex].trim().slice(0, 100)}). Sprawdź czas i treść.`);
    }
    captions.push({ id: `caption-${captions.length + 1}`, startMs, endMs, text });
  }
  if (!captions.length) throw new Error('Nie znaleziono napisów w formacie SRT lub WebVTT.');
  return captions;
}
