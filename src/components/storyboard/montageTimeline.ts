import { POST_VIDEO_FPS as fps } from '../postVideo/postVideoModel';
import { videoDraftMedia } from '../postVideo/postVideoDraftMedia';
import { restoreVideoBlob, withVideoBlobStorage } from '../postVideo/videoBlobStorage';
import { applyCaptionStarts, captionPages, timeCaptionPages, type CaptionTiming, type SpeechSpan } from './captionTiming';

import type { PictureSize, SceneFraming } from './sceneFraming';
import { clipRange, type ClipEnding, type ClipRange } from './montageDraft';

export interface MontageScene {
  ending?: ClipEnding;
  id: number;
  video: string;
  sourceKey?: string;
  videoSeconds: number;
  trim?: ClipRange;
  picture?: PictureSize;
  framing?: SceneFraming;
  audio?: string;
  voiceGain?: number;
  clipGain?: number;
  audioSeconds?: number;
  caption: string;
  timingAsset?: string;
  speech?: SpeechSpan[];
  timing?: CaptionTiming;
}

export function montageTimeline(scenes: MontageScene[], measure: (line: string) => number) {
  let from = 0;
  return scenes.map(scene => {
    if (!Number.isFinite(scene.videoSeconds) || scene.videoSeconds <= 0 ||
      (scene.audio && (!Number.isFinite(scene.audioSeconds) || !(scene.audioSeconds! > 0)))) {
      throw new Error(`Nie można odczytać długości materiału sceny ${scene.id}.`);
    }
    const sourceVideoSeconds = scene.videoSeconds;
    const sourceVideoFrames = Math.ceil(sourceVideoSeconds * fps);
    const range = clipRange(scene.trim, sourceVideoFrames);
    const trim = range.start > 0 || range.end < sourceVideoFrames ? range : undefined;
    const videoFrames = range.end - range.start;
    const audioFrames = scene.audioSeconds === undefined ? undefined : Math.ceil(scene.audioSeconds * fps);
    const frames = Math.max(videoFrames, audioFrames ?? 0);
    const captionFrames = audioFrames ?? videoFrames;
    const pages = captionPages(scene.caption, measure);
    const timingSource = JSON.stringify([scene.timingAsset, scene.caption, captionFrames, pages.map(p => p.text)]);
    const captions = applyCaptionStarts(timeCaptionPages(pages, captionFrames, scene.speech),
      scene.timing?.source === timingSource ? scene.timing.starts : undefined);
    const result = {
      ...scene, trim, sourceVideoSeconds, sourceVideoFrames, videoFrames,
      videoSeconds: trim ? videoFrames / fps : sourceVideoSeconds,
      ending: scene.ending ?? 'freeze', from, frames, captions, timingSource,
      pauseCount: Math.max(0, (scene.speech?.length ?? 0) - 1),
    };
    from += frames;
    return result;
  });
}

export function narrationKey(owner: string, project: string, scene: number, text: string) {
  return JSON.stringify(['montage-narration', owner, project, scene, text]);
}

export async function readRecording(key: string): Promise<Blob | undefined> {
  return restoreVideoBlob(await videoDraftMedia('readonly', store => store.get(key)));
}

export function saveRecording(key: string, file: Blob) {
  return withVideoBlobStorage([file], ([stored]) => videoDraftMedia('readwrite', store => store.put(stored, key)));
}

// The storyboard speech service returns mono signed little-endian PCM at 24 kHz.
export function pcmWav(base64: string) {
  const pcm = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
  if (!pcm.length || pcm.length % 2) throw new Error('Niepoprawny plik lektora.');
  const buffer = new ArrayBuffer(44);
  const view = new DataView(buffer);
  const tag = (offset: number, name: string) => new Uint8Array(buffer).set(new TextEncoder().encode(name), offset);
  tag(0, 'RIFF'); view.setUint32(4, pcm.length + 36, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 24000, true); view.setUint32(28, 48000, true); view.setUint16(32, 2, true);
  view.setUint16(34, 16, true); tag(36, 'data'); view.setUint32(40, pcm.length, true);
  return new Blob([buffer, pcm], { type: 'audio/wav' });
}

export function mediaMetadata(src: string, kind: 'video', signal: AbortSignal): Promise<{ duration: number; picture: PictureSize }>;
export function mediaMetadata(src: string, kind: 'video' | 'audio', signal: AbortSignal): Promise<{ duration: number; picture?: PictureSize }>;
export function mediaMetadata(src: string, kind: 'video' | 'audio', signal: AbortSignal): Promise<{ duration: number; picture?: PictureSize }> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const media = document.createElement(kind);
    function finish() {
      const video = kind === 'video' ? media as HTMLVideoElement : undefined;
      const picture = video && { width: video.videoWidth, height: video.videoHeight };
      const duration = media.duration;
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      media.onloadedmetadata = media.onerror = null;
      media.removeAttribute('src');
      media.load();
      if (signal.aborted) reject(signal.reason);
      else if ((!picture || (picture.width > 0 && picture.height > 0)) && Number.isFinite(duration) && duration > 0) resolve({ duration, picture });
      else reject(new Error('Nie można odczytać długości pliku. Sprawdź jego format i dostępność.'));
    }
    const timer = setTimeout(finish, 15000);
    signal.addEventListener('abort', finish, { once: true });
    media.onloadedmetadata = media.onerror = finish;
    media.preload = 'metadata';
    media.src = src;
  });
}
