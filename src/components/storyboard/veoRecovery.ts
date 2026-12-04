import type { StoryboardSourceVersion } from '@/shared/storyboardSourceVersion';
import type { Scene } from '@/types';
import type { VideoModel, VideoOperation } from '@/services/mediaService';
import type { PostVideoAspectRatio } from '@/components/postVideo/postVideoModel';

export interface StoryboardProject {
  id: string;
  topic: string;
  scenes: Scene[];
  aspectRatio?: PostVideoAspectRatio;
  guidedVideoStory?: true;
  sourceVersion?: StoryboardSourceVersion;
  archivedTakes?: ArchivedVeoTake[];
}

export interface ArchivedVeoTake {
  sceneNumber: number;
  key: string;
  name: string;
  privateVideoPath: string;
}

export type StoryboardPlanAttempt = Pick<StoryboardProject, 'id' | 'topic' | 'guidedVideoStory'> & {
  aspectRatio: PostVideoAspectRatio;
  promptVersion?: 2;
  sourcePostBrief?: string;
};

export interface VeoQueueSettings {
  sceneIds: number[];
  openMontage: boolean;
  model: VideoModel;
  duration: 4 | 6 | 8;
}

export interface VeoAttempt {
  key: string;
  prompt: string;
  aspectRatio: PostVideoAspectRatio;
  duration: 4 | 6 | 8;
  model: VideoModel;
  privateStorage?: true;
  operation?: VideoOperation;
  librarySaved?: boolean;
  terminalError?: string;
  previousTake?: ReadyVeoTake;
}

export interface ReadyVeoTake {
  key: string;
  aspectRatio: PostVideoAspectRatio;
  video: { uri?: string; privateVideoPath?: string };
}

export function readyVeoTake(attempt?: VeoAttempt): ReadyVeoTake | undefined {
  if (!attempt) return;
  const video = attempt.operation?.response?.generatedVideos?.[0]?.video;
  if (attempt.operation?.done && !attempt.operation.error && (video?.uri || video?.privateVideoPath)) {
    return { key: attempt.key, aspectRatio: attempt.aspectRatio,
      video: { uri: video.uri, privateVideoPath: video.privateVideoPath } };
  }
  return attempt.previousTake;
}

// Share durable jobs across tabs when their updates can be serialized.
function storage(): Storage {
  return typeof navigator.locks?.request === 'function' ? localStorage : sessionStorage;
}

// An unavailable journal must fail before a new paid request is dispatched.
export function recoverySlot(owner: string, project?: string, scene?: number) {
  return JSON.stringify(['storyboard-veo-v1', owner, project, scene]);
}

export function storyboardPlanSlot(owner: string) {
  return JSON.stringify(['storyboard-plan-v1', owner]);
}

export function veoQueueSlot(owner: string, project: string) {
  return JSON.stringify(['storyboard-veo-queue-v1', owner, project]);
}

export function readRecovery<T>(slot: string): T | undefined {
  const raw = storage().getItem(slot);
  return raw === null ? undefined : JSON.parse(raw) as T;
}

export function writeRecovery<T>(slot: string, value: T) {
  storage().setItem(slot, JSON.stringify(value));
}

export function removeRecovery(slot: string) {
  storage().removeItem(slot);
}

export function writeVeoAttempt(slot: string, attempt: VeoAttempt) {
  const previousTake = attempt.previousTake;
  if (previousTake?.video.privateVideoPath) {
    attempt = { ...attempt, previousTake: { ...previousTake, video: { ...previousTake.video, uri: undefined } } };
  }
  const operation = attempt.operation;
  const response = operation?.response;
  if (!response?.generatedVideos?.[0]?.video?.privateVideoPath) {
    writeRecovery(slot, attempt);
    return;
  }
  const withoutLink = (entry: NonNullable<typeof response.generatedVideos>[number]) =>
    entry.video?.privateVideoPath ? { video: { ...entry.video, uri: undefined } } : entry;
  writeRecovery(slot, { ...attempt, operation: { ...operation, response: {
    ...response, generatedVideos: response.generatedVideos?.map(withoutLink), videos: response.videos?.map(withoutLink),
  } } });
}

// Store each immutable scene list separately so two tabs can create projects concurrently.
function projectPrefix(owner: string) {
  return `storyboard-veo-project:${encodeURIComponent(owner)}:`;
}

export function listProjects(owner: string, sample: StoryboardProject) {
  const store = storage();
  const items = [sample];
  const prefix = projectPrefix(owner);
  for (let index = 0; index < store.length; index++) {
    const key = store.key(index);
    if (!key?.startsWith(prefix)) continue;
    const item = readRecovery<StoryboardProject>(key);
    if (item && key === prefix + item.id && Array.isArray(item.scenes)) items.push(item);
  }
  return items;
}

export function persistProject(owner: string, item: StoryboardProject) {
  writeRecovery(projectPrefix(owner) + item.id, item);
}

export async function withStoryboardLock(slot: string, run: () => Promise<void>, busyMessage: string) {
  if (!navigator.locks?.request) return run();
  await navigator.locks.request(slot, { ifAvailable: true }, async lock => {
    if (!lock) throw new Error(busyMessage);
    await run();
  });
}
