import type { VideoFileDetails } from './postVideoModel';
import { restoreVideoBlob, withVideoBlobStorage, type StoredVideoBlob } from './videoBlobStorage';

export interface StoredVideoExport {
  key: string; blob: Blob; fingerprint: string; revision: number;
  exportId?: string; videoDetails?: VideoFileDetails; montageBackup?: Blob; montageBackupOverLimit?: true;
}
const DB = 'post-video-local-exports-v1';
const STORE = 'exports';
const MAX_BYTES = 150 * 1024 * 1024;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    let rejected = false;
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'key' });
    request.onsuccess = () => { if (rejected) request.result.close(); else resolve(request.result); };
    request.onerror = () => reject(request.error ?? new Error('Nie otwarto lokalnej pamięci.'));
    request.onblocked = () => { rejected = true; reject(new Error('Lokalna pamięć jest zablokowana przez inną kartę.')); };
  });
}
type EncodedExport = Omit<StoredVideoExport, 'blob' | 'montageBackup'> & { blob: StoredVideoBlob; montageBackup?: StoredVideoBlob };

function decode(value: unknown, key: string): StoredVideoExport | undefined {
  if (!value || typeof value !== 'object') return;
  const item = value as EncodedExport;
  const blob = restoreVideoBlob(item.blob);
  const montageBackup = restoreVideoBlob(item.montageBackup);
  if (item.key === key && blob?.type === 'video/mp4' && blob.size > 0 && blob.size <= MAX_BYTES &&
      typeof item.fingerprint === 'string' && Number.isSafeInteger(item.revision) && item.revision > 0) return { ...item, blob, montageBackup };
}
export async function readVideoExport(key: string): Promise<StoredVideoExport | null> {
  const db = await open();
  try { return await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly'), request = tx.objectStore(STORE).get(key);
    request.onsuccess = () => {
      if (request.result === undefined) { resolve(null); return; }
      const item = decode(request.result, key);
      if (item) resolve(item);
      else reject(new Error('Lokalna kopia filmu jest nieprawidłowa. Nie została nadpisana.'));
    };
    request.onerror = () => reject(request.error);
    tx.onabort = () => reject(tx.error ?? new Error('Odczyt przerwany.'));
  }); } finally { db.close(); }
}
/** The check and write occur in the same transaction; stale tabs cannot overwrite a newer file. */
export async function writeVideoExport(key: string, blob: Blob, fingerprint: string, expectedRevision: number | null, options?: {
  exportId: string; signal: AbortSignal; videoDetails?: VideoFileDetails; montageBackup?: Blob; montageBackupOverLimit?: true;
}): Promise<number> {
  if (!key || !(blob instanceof Blob) || blob.type !== 'video/mp4' || blob.size === 0) throw new Error('Nieprawidłowy plik filmu.');
  if (blob.size > MAX_BYTES) throw new Error('Plik przekracza limit 150 MiB dla lokalnej kopii.');
  return withVideoBlobStorage(options?.montageBackup ? [blob, options.montageBackup] : [blob], async ([stored, montageBackup]) => {
    options?.signal.throwIfAborted();
    const db = await open();
    try {
      options?.signal.throwIfAborted();
      return await new Promise<number>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite', { durability: 'strict' }), store = tx.objectStore(STORE), request = store.get(key);
        let next = 0;
        let cause: unknown;
        const abort = () => { try { tx.abort(); } catch { /* Transaction already finished. */ } };
        const cleanup = () => options?.signal.removeEventListener('abort', abort);
        options?.signal.addEventListener('abort', abort, { once: true });
        request.onsuccess = () => {
          try {
            const current = decode(request.result, key);
            if (request.result !== undefined && !current) throw new Error('Lokalna kopia filmu jest nieprawidłowa. Nie została nadpisana.');
            if ((current?.revision ?? null) !== expectedRevision) throw new Error('Film zmienił się w innej karcie. Nowy plik nadal można pobrać z tego okna.');
            next = (current?.revision ?? 0) + 1;
            const put = store.put({ key, blob: stored, fingerprint, revision: next, exportId: options?.exportId,
              videoDetails: options?.videoDetails, montageBackup, montageBackupOverLimit: options?.montageBackupOverLimit } satisfies EncodedExport);
            put.onerror = () => { cause = put.error; };
          } catch (error) { cause = error; abort(); }
        };
        request.onerror = () => { cause = request.error; };
        tx.oncomplete = () => { cleanup(); resolve(next); };
        tx.onabort = () => { cleanup(); reject(cause ?? tx.error ?? new Error('Zapis przerwany.')); };
      });
    } finally { db.close(); }
  });
}

const LOCAL_VIDEO_TIMEOUT_MS = 5000;

export async function withLocalVideoDeadline<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('Przekroczono czas lokalnego zapisu filmu.'));
    }, LOCAL_VIDEO_TIMEOUT_MS);
  });
  try { return await Promise.race([operation(controller.signal), deadline]); }
  finally { clearTimeout(timer); }
}

export async function legacyExportId(file: Blob, key: string) {
  const fileHash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  const bytes = new TextEncoder().encode(key + Array.from(new Uint8Array(fileHash)).join(','));
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}
