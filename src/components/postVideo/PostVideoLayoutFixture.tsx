'use client';

import { useEffect, useState } from 'react';
import { Player } from '@remotion/player';
import { PostVideoComposition } from './PostVideoComposition';
import { measureVideoTextLayout, type VideoTextLayout } from './postVideoLayout';
import { getPostVideoDimensions, type PostVideoAspectRatio } from './postVideoModel';

const fonts = ['Arial', 'Georgia', 'Verdana'] as const;
const text = 'Zażółć gęślą jaźń. WWW i iii mają różną szerokość. Czytelny tekst pozostaje edytowalny, a napisy zajmują oddzielny obszar.';
const cue = 'Łączymy pomysły.\nNapisy nie zasłaniają treści.\nŹródło • Żółw • Ćwiczenia';

function Sample({ aspectRatio, font, overflow }: { aspectRatio: PostVideoAspectRatio; font: typeof fonts[number]; overflow?: boolean }) {
  const [layout, setLayout] = useState<VideoTextLayout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const slides = [{ id: 'test', label: 'Scena testowa — nie materiał do publikacji', text, durationSeconds: 4 }];
  const captions = [{ id: 'cue', startMs: 0, endMs: 4000, text: overflow ? 'W'.repeat(300) : cue }];
  useEffect(() => {
    let active = true;
    measureVideoTextLayout({ slides: [{ id: 'test', label: 'Scena testowa — nie materiał do publikacji', text }], captions: [{ id: 'cue', startMs: 0, endMs: 4000, text: overflow ? 'W'.repeat(300) : cue }], aspectRatio, fontFamily: font, brandName: 'Test pomiaru — Łódź', hasLogo: false }).then((result) => { if (active) setLayout(result); }, (cause) => { if (active) setError(String(cause)); });
    return () => { active = false; };
  }, [aspectRatio, font, overflow]);
  const size = getPostVideoDimensions(aspectRatio);
  return <section data-layout-case={`${aspectRatio}-${font}-${overflow ? 'overflow' : 'valid'}`} style={{ minWidth: 0, border: '1px solid #ddd', padding: 16, borderRadius: 12 }}>
    <h2>{aspectRatio} · {font}{overflow ? ' · nadmiar tekstu' : ''}</h2>
    <p role="status">{error ?? layout?.error ?? (layout ? 'Pomiar ukończony — tekst mieści się w oddzielnych obszarach.' : 'Mierzę tekst…')}</p>
    {layout && !layout.error && <Player component={PostVideoComposition} inputProps={{ slides, captions, imageDataUrl: null, backgroundVideoUrl: null, brandName: 'Test pomiaru — Łódź', brand: { background: '#251545', accent: '#d9c6ff', fontFamily: font, logoDataUrl: null }, textLayout: layout }} durationInFrames={96} fps={24} compositionWidth={size.width} compositionHeight={size.height} initialFrame={24} controls={false} style={{ width: '100%', maxWidth: aspectRatio === '9:16' ? 300 : 640 }} />}
  </section>;
}

export function PostVideoLayoutFixture() {
  return <main style={{ background: '#fff', color: '#21183a', padding: 24, minHeight: '100vh', fontFamily: 'Arial' }}>
    <h1>Pomiar tekstu Remotion — lokalny test</h1>
    <p>Bez API, renderowania MP4, zapisu na konto, AI i kredytów. Trzy fonty, oba formaty, polskie znaki i test nadmiaru tekstu.</p>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 24 }}>
      {fonts.flatMap((font) => (['9:16', '16:9'] as const).map((aspectRatio) => <Sample key={`${font}-${aspectRatio}`} font={font} aspectRatio={aspectRatio} />))}
      <Sample font="Verdana" aspectRatio="16:9" overflow />
    </div>
  </main>;
}
