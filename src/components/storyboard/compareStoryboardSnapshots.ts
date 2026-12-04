import { getPrivateVideoPlaybackUrl } from '@/services/videoLibraryService';
import { POST_VIDEO_FPS as fps } from '../postVideo/postVideoModel';
import { clipRange, needsSceneVoice, type Cut } from './montageDraft';
import type { readMontageBackup } from './montageBackup';
import { mediaMetadata, narrationKey } from './montageTimeline';

type Snapshot = Awaited<ReturnType<typeof readMontageBackup>>;
type CutChange = { id: number; details: string[]; a?: number; b?: number; duration?: number };
type SceneTiming = { start: number; duration?: number };
type SceneClip = { start: number; frames: number; ending: Cut['ending'] };
type SceneClipPair = { a?: SceneClip; b?: SceneClip; shared?: boolean };
export type StoryboardMoment = { kind: 'matched'; a: number; b: number } |
  { kind: 'trimmed' | 'replaced' | 'unavailable' };

const decimal = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 });
const seconds = (time: number) => decimal.format(time) + ' s';
const trimText = (trim: Cut['trim']) => trim ? decimal.format(trim.start / fps) + '–' + seconds(trim.end / fps) : 'cały klip';
function captionPreview(caption: string) {
  const text = caption.replace(/\s+/g, ' ').trim();
  if (!text) return 'brak';
  return `„${text.length > 80 ? text.slice(0, 77) + '…' : text}”`;
}
const clipVolume = (cut: Cut) => cut.clipAudio?.enabled ? cut.clipAudio.volume : 0;
const included = (copy: Snapshot) => copy.manifest.draft.cuts.filter(cut => !cut.omitted);
const audioKey = (snapshot: Snapshot, cut: Cut) =>
  cut.audio?.key ?? narrationKey(snapshot.manifest.owner, snapshot.manifest.project.id, cut.id, cut.narrationText);

async function sourceDuration(blob: Blob, kind: 'audio' | 'video', signal: AbortSignal) {
  const url = URL.createObjectURL(blob);
  try { return (await mediaMetadata(url, kind, signal)).duration; }
  finally { URL.revokeObjectURL(url); }
}

export async function sceneTiming(copy: Snapshot, owner: string, signal: AbortSignal) {
  const cuts = included(copy);
  const snapshot = copy.manifest.timeline;
  const positions = new Map<number, SceneTiming>();
  let from = 0;
  if (snapshot?.scenes.length === cuts.length && snapshot.scenes.every((scene, index) => scene.id === cuts[index].id)) {
    for (const scene of snapshot.scenes) {
      if (scene.from !== from) return new Map<number, SceneTiming>();
      positions.set(scene.id, { start: from / snapshot.fps, duration: scene.frames / snapshot.fps });
      from += scene.frames;
    }
    return positions;
  }
  for (const cut of cuts) {
    signal.throwIfAborted();
    const timing: SceneTiming = { start: from / fps };
    positions.set(cut.id, timing);
    const video = cut.video;
    if (!video) break;
    try {
      const local = copy.media.get(video.key);
      let duration: number;
      if (video.privateVideoPath) {
        const url = await getPrivateVideoPlaybackUrl(owner, video.privateVideoPath, signal);
        duration = (await mediaMetadata(url, 'video', signal)).duration;
      } else if (local) duration = await sourceDuration(local, 'video', signal);
      else break;
      const trim = cut.trim?.sourceKey === video.key ? cut.trim : undefined;
      const range = clipRange(trim, Math.ceil(duration * fps));
      const narration = copy.media.get(audioKey(copy, cut));
      const voiced = needsSceneVoice(cut, copy.manifest.draft.voice);
      if (voiced && !narration) break;
      const voiceFrames = voiced && narration ? Math.ceil(await sourceDuration(narration, 'audio', signal) * fps) : 0;
      const frames = Math.max(range.end - range.start, voiceFrames);
      timing.duration = frames / fps;
      from += frames;
    } catch {
      signal.throwIfAborted();
      break;
    }
  }
  return positions;
}

function noteScene(positionMs: number, timings: Map<number, SceneTiming>) {
  for (const [id, timing] of timings) {
    const elapsed = positionMs - Math.round(timing.start * 1000);
    if (timing.duration !== undefined && elapsed >= 0 && positionMs < Math.round((timing.start + timing.duration) * 1000)) {
      return { id, elapsed };
    }
  }
}

export function storyboardNoteSceneId(positionMs: number, timings: Map<number, SceneTiming>) {
  const scene = noteScene(positionMs, timings);
  if (scene) return scene.id;
  const last = Array.from(timings).at(-1);
  if (last && last[1].duration !== undefined &&
      positionMs === Math.round((last[1].start + last[1].duration) * 1000)) return last[0];
}

export function proposeStoryboardNoteTime(
  positionMs: number, source: Map<number, SceneTiming>, target: Map<number, SceneTiming>, assignedSceneId?: number | null,
  clipPairs?: Map<number, SceneClipPair>,
) {
  const scene = noteScene(positionMs, source);
  const id = assignedSceneId ?? scene?.id;
  if (id === undefined) return;
  const next = target.get(id);
  if (next?.duration === undefined) return undefined;
  const previous = source.get(id);
  if (scene?.id === id && previous) {
    const matched = matchStoryboardNoteMoment(positionMs, 'a', { a: previous, b: next }, clipPairs?.get(id));
    if (matched.kind === 'matched') return Math.round(matched.b * 1000);
    if (matched.kind === 'trimmed' || matched.kind === 'replaced') return matched.kind;
  }
  const elapsed = scene && scene.id === id ? scene.elapsed : 0;
  const start = Math.round(next.start * 1000);
  const last = Math.max(start, Math.round((next.start + next.duration) * 1000) - 1);
  return Math.min(start + elapsed, last);
}

function sceneClip(cut: Cut, duration: number | undefined, recorded: NonNullable<Snapshot['manifest']['timeline']>['scenes'][number] | undefined): SceneClip | undefined {
  const video = cut.video;
  if (!video) return;
  const { clipFrames, clipStart } = recorded ?? {};
  if (clipFrames !== undefined && clipStart !== undefined) return { start: clipStart, frames: clipFrames, ending: cut.ending };
  const trim = cut.trim?.sourceKey === video.key ? cut.trim : undefined;
  if (video.durationSeconds !== undefined) {
    const range = clipRange(trim, Math.ceil(video.durationSeconds * fps));
    return { start: range.start, frames: range.end - range.start, ending: cut.ending };
  }
  if (duration === undefined) return;
  const frames = Math.round(duration * fps);
  // Legacy exports without narration used the clip's rendered length as the scene duration.
  if (frames > 0) {
    const start = trim && frames <= trim.end - trim.start ? trim.start : 0;
    return { start, frames, ending: cut.ending };
  }
}

export function matchStoryboardNoteMoment(
  positionMs: number, side: 'a' | 'b', timings: { a: SceneTiming; b: SceneTiming }, clips?: SceneClipPair,
): StoryboardMoment {
  if (clips?.shared === false) return { kind: 'replaced' };
  const other = side === 'a' ? 'b' : 'a';
  const sourceClip = clips?.[side], targetClip = clips?.[other];
  if (!clips?.shared || !sourceClip || !targetClip) return { kind: 'unavailable' };
  const source = timings[side], target = timings[other];
  if (source.duration === undefined || target.duration === undefined) return { kind: 'unavailable' };
  const elapsed = positionMs / 1000 - source.start;
  if (elapsed < -0.0005 || elapsed > source.duration + 0.0005) return { kind: 'unavailable' };
  const frame = Math.max(0, Math.min(Math.round(source.duration * fps) - 1, Math.floor((elapsed + 0.0005) * fps)));
  const clipFrame = sourceClip.start + (sourceClip.ending === 'loop'
    ? frame % sourceClip.frames : Math.min(frame, sourceClip.frames - 1));
  const targetFrame = clipFrame - targetClip.start;
  if (targetFrame < 0 || targetFrame >= targetClip.frames || targetFrame / fps >= target.duration) return { kind: 'trimmed' };
  const at = { a: timings.a.start, b: timings.b.start };
  at[side] += frame / fps;
  at[other] += targetFrame / fps;
  return { kind: 'matched', ...at };
}

export async function compareStoryboardSnapshots(a: Snapshot, b: Snapshot, owner: string, signal: AbortSignal) {
  const before = included(a);
  const after = included(b);
  const rows: CutChange[] = [];
  const globals: string[] = [];
  const clipPairs = new Map<number, SceneClipPair>();
  const [positionsA, positionsB] = await Promise.all([sceneTiming(a, owner, signal), sceneTiming(b, owner, signal)]);
  const renderedA = new Map(a.manifest.timeline?.scenes.map(scene => [scene.id, scene]));
  const renderedB = new Map(b.manifest.timeline?.scenes.map(scene => [scene.id, scene]));
  const fingerprints = new WeakMap<Blob, Promise<string>>();
  function fingerprint(blob: Blob) {
    let cached = fingerprints.get(blob);
    if (!cached) {
      cached = blob.arrayBuffer().then(bytes => crypto.subtle.digest('SHA-256', bytes))
        .then(bytes => Array.from(new Uint8Array(bytes)).join(','));
      fingerprints.set(blob, cached);
    }
    return cached;
  }
  async function sameMedia(first?: Blob, second?: Blob) {
    if (!first || !second) return first === second;
    if (first.size !== second.size) return false;
    return await fingerprint(first) === await fingerprint(second);
  }
  function captionTimes(cut: Cut) {
    return JSON.stringify(Object.entries(cut.captionTiming?.starts ?? {}).sort());
  }
  if (a.manifest.draft.ratio !== b.manifest.draft.ratio) {
    globals.push(`Format filmu ${a.manifest.draft.ratio} → ${b.manifest.draft.ratio}`);
  }
  if (Boolean(a.manifest.draft.normalizeVoice) !== Boolean(b.manifest.draft.normalizeVoice)) {
    globals.push(b.manifest.draft.normalizeVoice ? 'Włączono wyrównanie głośności lektora' : 'Wyłączono wyrównanie głośności lektora');
  }
  const musicA = a.manifest.draft.music;
  const musicB = b.manifest.draft.music;
  if (!musicA && musicB) globals.push(`Dodano podkład muzyczny · ${musicB.name}`);
  else if (musicA && !musicB) globals.push(`Usunięto podkład muzyczny · ${musicA.name}`);
  else if (musicA && musicB) {
    if (musicA.name !== musicB.name || !await sameMedia(a.media.get(musicA.key), b.media.get(musicB.key))) {
      globals.push(`Zmieniono podkład muzyczny · ${musicA.name} → ${musicB.name}`);
    }
    if (musicA.volume !== musicB.volume) globals.push(`Głośność podkładu ${musicA.volume}% → ${musicB.volume}%`);
  }
  for (const id of new Set([...after, ...before].map(cut => cut.id))) {
    signal.throwIfAborted();
    const indexA = before.findIndex(cut => cut.id === id);
    const indexB = after.findIndex(cut => cut.id === id);
    const first = before[indexA];
    const second = after[indexB];
    const details: string[] = [];
    if (!first || !second) details.push(first ? 'Scena pominięta w poprawce' : 'Scena dodana w poprawce');
    else {
      if (indexA !== indexB) details.push(`Kolejność ${indexA + 1} → ${indexB + 1}`);
      const videoA = first.video, videoB = second.video;
      const pathA = videoA?.privateVideoPath, pathB = videoB?.privateVideoPath;
      const blobA = a.media.get(videoA?.key ?? ''), blobB = b.media.get(videoB?.key ?? '');
      const clipChanged = pathA || pathB ? pathA !== pathB : Boolean(videoA) !== Boolean(videoB) || !await sameMedia(blobA, blobB);
      const shared = pathA && pathB || blobA && blobB ? !clipChanged : undefined;
      clipPairs.set(id, {
        shared,
        a: sceneClip(first, needsSceneVoice(first, a.manifest.draft.voice) ? undefined : positionsA.get(id)?.duration, renderedA.get(id)),
        b: sceneClip(second, needsSceneVoice(second, b.manifest.draft.voice) ? undefined : positionsB.get(id)?.duration, renderedB.get(id)),
      });
      if (clipChanged) details.push(`Klip ${videoA?.name ?? 'brak'} → ${videoB?.name ?? 'brak'}`);
      if (trimText(first.trim) !== trimText(second.trim)) details.push(`Przycięcie ${trimText(first.trim)} → ${trimText(second.trim)}`);
      if (first.caption !== second.caption) {
        details.push(`Zmieniono tekst napisów · ${captionPreview(first.caption)} → ${captionPreview(second.caption)}`);
      }
      if (captionTimes(first) !== captionTimes(second)) details.push('Zmieniono czas napisów');
      if (clipVolume(first) !== clipVolume(second)) details.push(`Głośność klipu ${clipVolume(first)}% → ${clipVolume(second)}%`);
      const voiceA = needsSceneVoice(first, a.manifest.draft.voice);
      const voiceB = needsSceneVoice(second, b.manifest.draft.voice);
      if (voiceA !== voiceB) details.push(voiceB ? 'Włączono lektora' : 'Wyłączono lektora');
      else if (voiceA && (first.narrationText !== second.narrationText || !await sameMedia(a.media.get(audioKey(a, first)), b.media.get(audioKey(b, second))))) {
        details.push('Zmieniono lektora');
      }
    }
    if (details.length) {
      const a = positionsA.get(id);
      const b = positionsB.get(id);
      rows.push({ id, details, a: a?.start, b: b?.start,
        duration: a?.duration !== undefined && b?.duration !== undefined ? Math.min(a.duration, b.duration) : undefined });
    }
  }
  return { rows, globals, positionsA, positionsB, clipPairs, sceneIdsA: before.map(cut => cut.id), sceneIdsB: after.map(cut => cut.id) };
}
