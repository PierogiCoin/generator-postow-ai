import { useEffect, useRef, useState } from 'react';
import { MONTAGE_BACKUP_LIMIT } from '@/services/videoLibraryService';
import { readVideoExport, withLocalVideoDeadline, writeVideoExport, type StoredVideoExport } from '../postVideo/postVideoExportStorage';
import type { VideoFileDetails } from '../postVideo/postVideoModel';

type Download = Omit<StoredVideoExport, 'revision'> & { url: string };

export function useMontageExport(key: string) {
  const [download, setDownload] = useState<Download>();
  const [message, setMessage] = useState('');
  const [load, setLoad] = useState<{ key: string; failed: boolean }>();
  const currentUrl = useRef('');
  const revision = useRef<number | null>(null);
  const initialRead = useRef<Promise<void> | null>(null);

  function offer(result: Omit<Download, 'url'>) {
    const url = URL.createObjectURL(result.blob);
    if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
    currentUrl.current = url;
    setDownload({ ...result, url });
  }

  useEffect(() => {
    let active = true;
    revision.current = null;
    const read = withLocalVideoDeadline(() => readVideoExport(key)).then(saved => {
      if (!active) return;
      setLoad({ key, failed: false });
      if (!saved) return;
      revision.current = saved.revision;
      if (!currentUrl.current) {
        const { blob, fingerprint, exportId, videoDetails, montageBackup, montageBackupOverLimit } = saved;
        offer({ key, blob, fingerprint, exportId, videoDetails, montageBackup, montageBackupOverLimit });
        setMessage('Odzyskano ostatni eksport z tej przeglądarki.');
      }
    });
    initialRead.current = read;
    read.catch(() => {
      if (active) {
        setLoad({ key, failed: true });
        setMessage('Nie udało się odczytać ostatniego eksportu z tej przeglądarki.');
      }
    });
    return () => {
      active = false;
      if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
      currentUrl.current = '';
    };
  }, [key]);

  async function save(blob: Blob, fingerprint: string, signal: AbortSignal, videoDetails?: VideoFileDetails, montageBackup?: Blob) {
    signal.throwIfAborted();
    const exportId = crypto.randomUUID();
    const montageBackupOverLimit = montageBackup && montageBackup.size > MONTAGE_BACKUP_LIMIT ? true : undefined;
    const localBackup = montageBackupOverLimit ? undefined : montageBackup;
    offer({ key, blob, fingerprint, exportId, videoDetails, montageBackup: localBackup, montageBackupOverLimit });
    setMessage('Zapisuję ostatni eksport w tej przeglądarce…');
    try {
      await initialRead.current;
      signal.throwIfAborted();
      revision.current = await withLocalVideoDeadline(timeout => writeVideoExport(key, blob, fingerprint, revision.current, {
        exportId, videoDetails, montageBackup: localBackup, montageBackupOverLimit, signal: AbortSignal.any([signal, timeout]),
      }));
      if (!signal.aborted) setMessage('Zapisano ostatni eksport w tej przeglądarce.');
    } catch (cause) {
      if (!signal.aborted) {
        setMessage(`Gotowy film możesz pobrać teraz. Nie zapisano jego lokalnej kopii. ${cause instanceof Error ? cause.message : ''}`.trim());
      }
    }
  }
  return { download: download?.key === key ? download : undefined, load: load?.key === key ? load : undefined, message, save };
}
