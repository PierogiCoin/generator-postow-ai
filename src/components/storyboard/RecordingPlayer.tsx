import React, { useEffect, useState } from 'react';
import { readRecording } from './montageTimeline';

export function RecordingPlayer({ assetKey, scene }: { assetKey: string; scene: number }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    let src = '';
    readRecording(assetKey).then(blob => {
      if (!active) return;
      if (!blob) { setError(true); return; }
      src = URL.createObjectURL(blob);
      setUrl(src);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; if (src) URL.revokeObjectURL(src); };
  }, [assetKey]);
  if (error) return <p role="alert">Nie udało się odczytać nagrania sceny {scene}.</p>;
  return url && <audio controls preload="none" className="max-w-full" aria-label={`Odsłuch lektora sceny ${scene}`} src={url} />;
}
