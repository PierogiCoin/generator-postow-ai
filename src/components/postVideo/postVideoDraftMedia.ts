const DB = 'post-video-draft-media-v1';
const STORE = 'drafts';

function open(signal: AbortSignal): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const request = indexedDB.open(DB, 1);
    let failed = false;
    const abort = () => fail(signal.reason);
    const fail = (error: unknown) => {
      failed = true;
      signal.removeEventListener('abort', abort);
      reject(error);
    };
    signal.addEventListener('abort', abort, { once: true });
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => fail(request.error);
    request.onblocked = () => fail(new Error('Inna karta blokuje dostęp do szkiców wideo.'));
    request.onsuccess = () => {
      signal.removeEventListener('abort', abort);
      const db = request.result;
      if (failed || signal.aborted) db.close();
      else resolve(db);
    };
  });
}

export async function videoDraftMedia<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const signal = AbortSignal.timeout(5000);
  const db = await open(signal);
  try {
    signal.throwIfAborted();
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
      const abort = () => {
        try { transaction.abort(); } catch { /* The transaction has already committed. */ }
      };
      signal.addEventListener('abort', abort, { once: true });
      transaction.onabort = () => {
        signal.removeEventListener('abort', abort);
        reject(signal.aborted ? signal.reason : transaction.error ?? new Error('Przerwano zapis szkicu wideo.'));
      };
      try {
        const request = run(transaction.objectStore(STORE));
        transaction.oncomplete = () => {
          signal.removeEventListener('abort', abort);
          resolve(request.result);
        };
      } catch (error) {
        signal.removeEventListener('abort', abort);
        transaction.abort();
        reject(error);
      }
    });
  } finally { db.close(); }
}
