import { z } from 'zod';
import { MONTAGE_BACKUP_LIMIT, type StoryboardExportNote, type VideoLibraryAsset } from '@/services/videoLibraryService';
import type { StoryboardSourceVersion } from '@/shared/storyboardSourceVersion';
import { videoDraftMedia } from '../postVideo/postVideoDraftMedia';
import { withVideoBlobStorage } from '../postVideo/videoBlobStorage';
import { montageDraft, needsSceneVoice, selectedVideo, type Cut, type Draft } from './montageDraft';
import { montageHistoryLimit, montageSlot, writeMontageRecovery, type MontageHistory } from './montageRecovery';
import { narrationKey, readRecording } from './montageTimeline';
import { persistProject, readyVeoTake, removeRecovery, type ArchivedVeoTake, type StoryboardProject, type VeoAttempt } from './veoRecovery';

export const montageBackupExtension = '.storyboard';
const magic = 'STB1';
const headerSize = 8;
const manifestLimit = 8 * 1024 * 1024;
const mediaKey = z.string().min(1).max(4096);
const id = z.number().int().positive();
const framing = z.object({ x: z.number(), y: z.number(), zoom: z.number() });
const entry = z.object({ key: mediaKey, name: z.string() });
const cutSchema = z.object({
  id, caption: z.string(), narrationText: z.string(), captionsLinked: z.boolean(),
  ending: z.enum(['freeze', 'loop']), omitted: z.literal(true).optional(), noVoice: z.literal(true).optional(),
  clipAudio: z.object({ enabled: z.boolean(), volume: z.number() }).optional(),
  video: entry.extend({ privateVideoPath: mediaKey.optional(), durationSeconds: z.number().positive().optional() }).optional(),
  audio: entry.optional(),
  trim: z.object({ start: z.number().int().nonnegative(), end: id, sourceKey: mediaKey }).optional(),
  captionTiming: z.object({ source: z.string(), starts: z.record(z.string(), z.number().int().nonnegative()) }).optional(),
  framing: z.object({ '9:16': framing.optional(), '16:9': framing.optional() }).optional(),
});
const draftSchema = z.object({
  cuts: z.array(cutSchema).min(1), ratio: z.enum(['9:16', '16:9']), voice: z.boolean(),
  music: entry.extend({ volume: z.number().int().min(0).max(100) }).optional(),
  normalizeVoice: z.literal(true).optional(), portraitFullHd: z.literal(true).optional(), portraitCaptionBottom: z.number().optional(),
});
const step = z.object({ label: z.string().min(1), scene: id.optional(), draft: draftSchema });
const timelineSchema = z.object({
  fps: z.number().positive().max(240),
  scenes: z.array(z.object({ id, from: z.number().int().nonnegative(), frames: id,
    clipStart: z.number().int().nonnegative().optional(), clipFrames: id.optional() })),
});
export type BackupTimeline = z.infer<typeof timelineSchema>;
export type MontageNote = Pick<StoryboardExportNote, 'id' | 'position_ms' | 'body' | 'scene_id'>;
export type MontageNoteContext = MontageNote & { sceneId: number };
export type OpenStoryboardMontage = (asset: VideoLibraryAsset, name?: string, note?: MontageNote) => void;

const manifestSchema = z.object({
  owner: mediaKey,
  project: z.object({ id: mediaKey, topic: z.string(),
    sourceVersion: z.object({ id: z.uuid(), label: z.string().min(1).max(120) }).optional(),
    archivedTakes: z.array(entry.extend({ sceneNumber: id, privateVideoPath: mediaKey })).optional(),
    scenes: z.array(z.object({
    sceneNumber: id, narrationText: z.string(), visualDescription: z.string(), veoPrompt: z.string().trim().min(1).optional(),
  })).min(1) }),
  draft: draftSchema,
  timeline: timelineSchema.optional(),
  history: z.object({ undo: z.array(step).max(montageHistoryLimit), redo: z.array(step).max(montageHistoryLimit) })
    .refine(history => history.undo.length + history.redo.length <= montageHistoryLimit),
  media: z.array(z.object({ key: mediaKey, bytes: z.number().int().positive(), type: z.string().max(255) })),
});

function privatePathFor(owner: string, path?: string) {
  const parts = path?.split('/');
  return parts?.length === 3 && parts[0] === owner && parts[1] === 'post-videos' &&
    /^[a-f0-9-]{36}\.mp4$/i.test(parts[2]) ? path : undefined;
}

async function readLegacyClip(url: string, limit: number, signal: AbortSignal): Promise<Blob | undefined> {
  if (limit <= 0 || !/^https?:\/\//i.test(url) || signal.aborted) return;
  try {
    const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!response.body) return;
    const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    const reader = response.body.getReader();
    try {
      if (!response.ok || (!type.startsWith('video/') && type !== 'application/octet-stream') ||
          Number(response.headers.get('content-length')) > limit) return;
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let bytes = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) return bytes ? new Blob(chunks, { type }) : undefined;
        bytes += value.byteLength;
        if (bytes > limit) return;
        chunks.push(Uint8Array.from(value));
      }
    } finally {
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  } catch {
    // Unavailable legacy media must not block copying the ready scenes.
    return undefined;
  }
}

export async function createMontageBackup(options: {
  owner: string; project: StoryboardProject; draft: Draft; history: MontageHistory;
  attempts: Record<number, VeoAttempt | undefined>; signal: AbortSignal;
  renderedMedia?: ReadonlyMap<string, string>;
  timeline?: BackupTimeline;
}) {
  const { owner, project, draft, history, attempts, signal, renderedMedia, timeline } = options;
  const archivedTakes: ArchivedVeoTake[] = [];
  for (const { sceneNumber } of project.scenes) {
    const attempt = attempts[sceneNumber];
    const takes = new Map<string, ArchivedVeoTake>();
    const ready = readyVeoTake(attempt);
    for (const [take, name] of [[ready?.key === attempt?.key ? ready : undefined, 'Bieżące ujęcie'],
      [attempt?.previousTake, 'Poprzednie ujęcie']] as const) {
      const path = privatePathFor(owner, take?.video.privateVideoPath);
      if (take && path && !takes.has(path)) takes.set(path, { sceneNumber, key: take.key, name, privateVideoPath: path });
    }
    for (const take of project.archivedTakes ?? []) {
      const path = privatePathFor(owner, take.privateVideoPath);
      if (take.sceneNumber === sceneNumber && path && !takes.has(path)) takes.set(path, take);
    }
    archivedTakes.push(...[...takes.values()].slice(0, 2));
  }
  const keys = new Set<string>();
  const legacyClips = new Map<string, string>();
  function snapshot(settings: Draft): Draft {
    if (settings.music) keys.add(settings.music.key);
    return { ...settings, cuts: settings.cuts.map(cut => {
      const video = renderedMedia && !cut.omitted ? cut.video : selectedVideo(cut, attempts[cut.id]);
      if (video && !video.privateVideoPath) {
        if (video.url && !renderedMedia?.has(video.key)) {
          if (!legacyClips.has(video.key)) legacyClips.set(video.key, video.url);
        } else keys.add(video.key);
      }
      if (cut.audio) keys.add(cut.audio.key);
      if (cut.narrationText.trim()) keys.add(narrationKey(owner, project.id, cut.id, cut.narrationText));
      return { ...cut, video: video && {
        key: video.key, name: video.name, durationSeconds: video.durationSeconds,
        privateVideoPath: privatePathFor(owner, video.privateVideoPath),
      } };
    }) };
  }
  const savedDraft = snapshot(draft);
  const savedHistory = {
    undo: history.undo.map(({ label, scene, draft }) => ({ label, scene, draft: snapshot(draft) })),
    redo: history.redo.map(({ label, scene, draft }) => ({ label, scene, draft: snapshot(draft) })),
  };
  const files: Blob[] = [];
  const media: z.infer<typeof manifestSchema>['media'] = [];
  let bytes = 0;
  function includeFile(key: string, file: Blob) {
    files.push(file);
    media.push({ key, bytes: file.size, type: file.type });
    bytes += file.size;
  }
  for (const key of keys) {
    signal.throwIfAborted();
    const renderedUrl = renderedMedia?.get(key);
    let file: Blob | undefined;
    if (renderedUrl) {
      const response = await fetch(renderedUrl, { signal, credentials: 'omit' });
      if (!response.ok) throw new Error('Nie udało się dołączyć materiału użytego w eksporcie.');
      file = await response.blob();
      if (!file.size) throw new Error('Nie udało się dołączyć materiału użytego w eksporcie.');
    } else {
      // Omitted scenes and unused recordings still belong to the editable copy.
      file = await readRecording(key);
    }
    if (file?.size) includeFile(key, file);
  }
  if (legacyClips.size) {
    const included = new Set(media.map(item => item.key));
    const legacySignal = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
    for (const [key, url] of legacyClips) {
      if (legacySignal.aborted) break;
      if (included.has(key)) continue;
      // Keep room for the manifest and give exported materials priority.
      const file = await readLegacyClip(url, MONTAGE_BACKUP_LIMIT - headerSize - manifestLimit - bytes, legacySignal);
      if (file) includeFile(key, file);
    }
  }
  signal.throwIfAborted();
  const manifest = manifestSchema.parse({ owner, project: { ...project, archivedTakes: archivedTakes.length ? archivedTakes : undefined },
    draft: savedDraft, history: savedHistory, media, timeline });
  const json = new TextEncoder().encode(JSON.stringify(manifest));
  if (json.length > manifestLimit) throw new Error('Opis kopii montażu jest za duży.');
  const header = new Uint8Array(headerSize);
  header.set(new TextEncoder().encode(magic));
  new DataView(header.buffer).setUint32(4, json.length);
  return new Blob([header, json, ...files], { type: 'application/octet-stream' });
}

export async function readMontageBackup(file: Blob) {
  const header = await file.slice(0, headerSize).arrayBuffer();
  if (header.byteLength !== headerSize || new TextDecoder().decode(header.slice(0, 4)) !== magic) {
    throw new Error('Wybierz plik kopii montażu storyboardu.');
  }
  const length = new DataView(header).getUint32(4);
  if (!length || length > manifestLimit || headerSize + length > file.size) throw new Error('Opis kopii montażu jest uszkodzony.');
  let manifest: z.infer<typeof manifestSchema>;
  try { manifest = manifestSchema.parse(JSON.parse(await file.slice(headerSize, headerSize + length).text())); }
  catch { throw new Error('Opis kopii montażu jest uszkodzony.'); }

  const media = new Map<string, Blob>();
  let offset = headerSize + length;
  for (const item of manifest.media) {
    if (media.has(item.key) || item.bytes > file.size - offset) throw new Error('Kopia zawiera uszkodzone nagrania.');
    media.set(item.key, file.slice(offset, offset + item.bytes, item.type));
    offset += item.bytes;
  }
  if (offset !== file.size) throw new Error('Kopia zawiera nieprawidłowe dane.');

  return { manifest, media };
}

export async function importMontageBackup(file: Blob, owner: string, signal: AbortSignal, sourceVersion?: StoryboardSourceVersion) {
  signal.throwIfAborted();
  const { manifest, media } = await readMontageBackup(file);
  const sameOwner = owner === manifest.owner;
  const project: StoryboardProject = {
    ...manifest.project, id: crypto.randomUUID(),
    aspectRatio: manifest.draft.ratio,
    sourceVersion: sourceVersion ?? (sameOwner ? manifest.project.sourceVersion : undefined),
    archivedTakes: undefined,
  };
  const localKeys = new Map<string, string>();
  const writes = new Map<string, Blob>();

  function remapLocal(key: string, includeBlob: boolean) {
    let mapped = localKeys.get(key);
    if (!mapped) {
      mapped = JSON.stringify([owner, project.id, 'backup', crypto.randomUUID()]);
      localKeys.set(key, mapped);
    }
    const blob = includeBlob ? media.get(key) : undefined;
    if (blob) writes.set(mapped, blob);
    return mapped;
  }

  function remapCut(cut: Cut): Cut {
    const originalVoice = narrationKey(manifest.owner, manifest.project.id, cut.id, cut.narrationText);
    const restoredVoice = narrationKey(owner, project.id, cut.id, cut.narrationText);
    const recording = media.get(originalVoice);
    if (recording) writes.set(restoredVoice, recording);

    const video = cut.video && {
      ...cut.video, key: remapLocal(cut.video.key, !cut.video.privateVideoPath),
      privateVideoPath: sameOwner ? privatePathFor(owner, cut.video.privateVideoPath) : undefined,
    };
    const audio = cut.audio && { ...cut.audio, key: remapLocal(cut.audio.key, true) };
    const trim = cut.trim?.sourceKey === cut.video?.key && cut.trim && video
      ? { ...cut.trim, sourceKey: video.key } : undefined;
    let captionTiming = cut.captionTiming;
    if (captionTiming) {
      try {
        const parts: unknown = JSON.parse(captionTiming.source);
        if (Array.isArray(parts) && parts.length === 4) {
          const key = parts[0] === cut.audio?.key ? audio?.key
            : parts[0] === cut.video?.key ? video?.key
            : parts[0] === originalVoice ? restoredVoice : undefined;
          if (key) captionTiming = { ...captionTiming, source: JSON.stringify([key, ...parts.slice(1)]) };
        }
      } catch { /* Legacy timings with unreadable signatures are preserved. */ }
    }
    return { ...cut, video, audio, trim, captionTiming };
  }

  function draftFrom(saved: Draft): Draft {
    const draft = montageDraft(project.scenes, saved.ratio, saved);
    const music = draft.music && { ...draft.music, key: remapLocal(draft.music.key, true) };
    return { ...draft, cuts: draft.cuts.map(remapCut), music };
  }

  const draft = draftFrom(manifest.draft);
  if (sameOwner && manifest.project.archivedTakes?.length) {
    const sceneIds = new Set(project.scenes.map(scene => scene.sceneNumber));
    project.archivedTakes = manifest.project.archivedTakes.filter(take =>
      sceneIds.has(take.sceneNumber) && privatePathFor(owner, take.privateVideoPath))
      .map(take => ({ ...take, key: remapLocal(take.key, false) }));
  }
  const history = {
    undo: manifest.history.undo.map(entry => ({ ...entry, draft: draftFrom(entry.draft) })),
    redo: manifest.history.redo.map(entry => ({ ...entry, draft: draftFrom(entry.draft) })),
  };
  const missing = draft.cuts.filter(cut => !cut.omitted && (
    !cut.video || (!cut.video.privateVideoPath && !writes.has(cut.video.key)) ||
    (needsSceneVoice(cut, draft.voice) && !writes.has(cut.audio?.key ?? narrationKey(owner, project.id, cut.id, cut.narrationText)))
  )).map(cut => cut.id);

  const slot = montageSlot(owner, project.id);
  signal.throwIfAborted();
  const recordings = [...writes];
  if (recordings.length) await withVideoBlobStorage(recordings.map(([, blob]) => blob), stored => {
    signal.throwIfAborted();
    return videoDraftMedia('readwrite', store => recordings.map(([key], index) => store.put(stored[index], key))[0]);
  });
  try {
    signal.throwIfAborted();
    writeMontageRecovery(slot, draft, history);
    persistProject(owner, project);
  } catch (cause) {
    // The project is listed only after its draft and all media have committed.
    try { removeRecovery(slot); } finally {
      if (recordings.length) await videoDraftMedia('readwrite', store => {
        const request = store.delete(recordings[0][0]);
        for (const [key] of recordings.slice(1)) store.delete(key);
        return request;
      });
    }
    throw cause;
  }
  return { project, missing };
}
