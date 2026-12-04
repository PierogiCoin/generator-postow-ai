import { v5 as uuidv5 } from 'uuid';

export const PRIVATE_VIDEO_BUCKET = 'private-post-videos';
export const VIDEO_PLAYBACK_SECONDS = 3600;
export type PrivateVeoPurpose = 'storyboard' | 'omni' | 'post';

export function isPrivateVeoPurpose(purpose: unknown): purpose is PrivateVeoPurpose {
  return purpose === 'storyboard' || purpose === 'omni' || purpose === 'post';
}

const PRIVATE_VEO_PREFIX = 'veo-private:';

export function privateVeoReference(id: string) {
  return PRIVATE_VEO_PREFIX + id;
}

export function isPrivateVeoReference(value: string | null | undefined) {
  return value?.startsWith(PRIVATE_VEO_PREFIX) ?? false;
}

export function privateVeoReferenceId(value: string | null | undefined) {
  if (!value?.startsWith(PRIVATE_VEO_PREFIX)) return undefined;
  const id = value.slice(PRIVATE_VEO_PREFIX.length);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : undefined;
}

export function veoLibraryAssetId(userId: string, operationName: string) {
  return uuidv5(`${userId}:${operationName}`, 'b07d37a6-b3ca-4b29-94e8-bb119c9e9421');
}

export function privateVideoPath(userId: string, id: string) {
  return `${userId}/post-videos/${id}.mp4`;
}
