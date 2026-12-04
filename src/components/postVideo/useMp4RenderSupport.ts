'use client';

import { useEffect, useState } from 'react';

export function mp4RenderOptions(muted: boolean) {
  return { container: 'mp4', videoCodec: 'h264', muted, audioCodec: muted ? undefined : 'aac' } as const;
}

type Support = 'checking' | 'supported' | 'unsupported' | 'unverified';

export function useMp4RenderSupport(width: number, height: number, muted: boolean, enabled = true): Support {
  const key = `${width}:${height}:${muted}`;
  const [result, setResult] = useState<{ key: string; support: Support }>();

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const timeout = window.setTimeout(() => {
      active = false;
      setResult({ key, support: 'unverified' });
    }, 8000);
    const finish = (support: Support) => {
      window.clearTimeout(timeout);
      if (active) setResult({ key, support });
    };
    void import('@remotion/web-renderer')
      .then(async ({ canRenderMediaOnWeb }) => {
        if (!active) return;
        const { canRender } = await canRenderMediaOnWeb({ ...mp4RenderOptions(muted), width, height });
        finish(canRender ? 'supported' : 'unsupported');
      })
      .catch(() => finish('unverified'));
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [enabled, height, key, muted, width]);

  return enabled ? result?.key === key ? result.support : 'checking' : 'unverified';
}
