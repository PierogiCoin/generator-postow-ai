type StorageReadError = { status?: number; statusCode?: unknown };
type StorageObjectProbe = {
  exists(path: string): PromiseLike<{ data: boolean; error?: StorageReadError | null }>;
  info(path: string): PromiseLike<{ data: unknown; error?: StorageReadError | null }>;
};

export async function storageObjectExists(bucket: StorageObjectProbe, path: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const { data, error } = await bucket.exists(path);
  signal?.throwIfAborted();
  if (!error) return data;
  if (error.status === 404) return false;
  if (error.status !== 400) throw error;

  // Some Storage versions return a generic 400 on HEAD and put the object code in GET metadata.
  const result = await bucket.info(path);
  signal?.throwIfAborted();
  if (result.error?.status === 404 ||
      (result.error?.status === 400 && ['404', 'NoSuchKey'].includes(String(result.error.statusCode)))) return false;
  if (result.error || !result.data) throw result.error ?? new Error('Storage returned no object metadata.');
  return true;
}
