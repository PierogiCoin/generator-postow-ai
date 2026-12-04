import { useEffect, useState } from 'react';
import { videoDraftMedia } from '../postVideo/postVideoDraftMedia';

export async function readRecordingAvailability(keys: string[]) {
  const present = new Set<string>();
  if (keys.length) await videoDraftMedia('readonly', store => {
    const requests = [...new Set(keys)].map(key => {
      const request = store.getKey(key);
      request.onsuccess = () => { if (request.result !== undefined) present.add(key); };
      return request;
    });
    return requests[0];
  });
  return present;
}

export function useRecordingAvailability(keys: string[]) {
  const signature = JSON.stringify([...new Set(keys)].sort());
  const [snapshot, setSnapshot] = useState<{ signature: string; present?: Set<string> }>();
  useEffect(() => {
    let revision = 0;
    async function refresh() {
      const version = ++revision;
      try {
        const present = await readRecordingAvailability(JSON.parse(signature));
        if (revision === version) setSnapshot({ signature, present });
      } catch {
        if (revision === version) setSnapshot({ signature });
      }
    }
    void refresh();
    window.addEventListener('storyboard-narration-saved', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      revision++;
      window.removeEventListener('storyboard-narration-saved', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [signature]);
  return snapshot?.signature === signature ? snapshot : undefined;
}
