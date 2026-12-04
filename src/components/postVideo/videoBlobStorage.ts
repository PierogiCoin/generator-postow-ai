export type StoredVideoBlob = Blob | { type: string; bytes: ArrayBuffer };

let needsByteStorage = false;

export function restoreVideoBlob(value: unknown): Blob | undefined {
  if (value instanceof Blob) return value;
  if (value && typeof value === 'object' && 'bytes' in value && value.bytes instanceof ArrayBuffer &&
      'type' in value && typeof value.type === 'string') return new Blob([value.bytes], { type: value.type });
}

export async function withVideoBlobStorage<T>(blobs: Blob[], write: (values: StoredVideoBlob[]) => Promise<T>): Promise<T> {
  if (!needsByteStorage) {
    try { return await write(blobs); }
    catch (error) {
      if (!error || typeof error !== 'object' || !('name' in error) || error.name !== 'UnknownError' ||
          !('message' in error) || typeof error.message !== 'string' || !error.message.includes('preparing Blob/File data')) throw error;
      needsByteStorage = true;
    }
  }
  const encoded = await Promise.all(blobs.map(async blob => ({ type: blob.type, bytes: await blob.arrayBuffer() })));
  return write(encoded);
}
