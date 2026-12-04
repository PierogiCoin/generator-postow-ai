import React, { useLayoutEffect, useRef } from 'react';
import { useDelayRender } from 'remotion';

/** Await the browser's actual image load without restarting an in-flight decode
 * when React mounts layout effects twice in development Strict Mode. */
export function VideoImage({ src, style }: { src: string; style?: React.CSSProperties }) {
  const image = useRef<HTMLImageElement>(null);
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  useLayoutEffect(() => {
    const element = image.current;
    if (!element) return;
    const handle = delayRender('Wczytywanie grafiki filmu');
    let settled = false;
    const finish = () => { if (!settled) { settled = true; continueRender(handle); } };
    const failed = () => {
      if (settled) return;
      try { cancelRender(new Error('Nie udało się odczytać grafiki filmu. Wybierz poprawny obraz i spróbuj ponownie.')); }
      catch { /* Remotion records the error before throwing. */ }
      finally { finish(); }
    };
    element.addEventListener('load', finish);
    element.addEventListener('error', failed);
    if (element.complete) {
      if (element.naturalWidth > 0 && element.naturalHeight > 0) finish();
      else failed();
    }
    return () => { element.removeEventListener('load', finish); element.removeEventListener('error', failed); finish(); };
  }, [src, delayRender, continueRender, cancelRender]);
  return <img ref={image} src={src} style={style} alt="" />;
}
