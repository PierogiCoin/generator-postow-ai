import type { CSSProperties } from 'react';
import { sceneVisualBoxes } from './postVideoVisuals';
import { getPostVideoDimensions, type PostVideoAspectRatio, type PostVideoCaption, type PostVideoSlide } from './postVideoModel';

export interface TextBox { x: number; y: number; width: number; height: number }
export interface TextFit { fontSize: number; height: number; lines: number; fits: boolean; lineText?: string[] }
export interface VideoTextLayout {
  header: TextBox; main: TextBox; caption: TextBox; label: TextBox;
  scenes: { title: TextFit; header: TextFit; label: TextFit }[];
  captions: TextFit[];
  error: string | null;
}
export interface LayoutInput {
  slides: PostVideoSlide[]; captions: PostVideoCaption[]; aspectRatio: PostVideoAspectRatio;
  brandName: string; fontFamily: string; hasLogo: boolean;
}
export type TextMeasure = (text: string, width: number, fontSize: number, fontFamily: string, lineHeight: number) => { width: number; height: number; lineText?: string[] };

/** Freeze line breaks before MP4 rendering: its text backend does not reliably support overflow-wrap:anywhere. */
export function wrapMeasuredVideoText(text: string, width: number, measureWidth: (text: string) => number): string[] {
  const result: string[] = [];
  const segmenter = new Intl.Segmenter('pl', { granularity: 'grapheme' });
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    let rest = paragraph;
    if (!rest) { result.push(''); continue; }
    while (rest) {
      if (measureWidth(rest) <= width) { result.push(rest); break; }
      const graphemes = [...segmenter.segment(rest)];
      let low = 1, high = graphemes.length, count = 0;
      while (low <= high) {
        const middle = Math.floor((low + high) / 2);
        const end = graphemes[middle - 1].index + graphemes[middle - 1].segment.length;
        if (measureWidth(rest.slice(0, end)) <= width) { count = middle; low = middle + 1; }
        else high = middle - 1;
      }
      if (!count) throw new Error('Pojedynczy znak nie mieści się w obszarze tekstu.');
      let end = graphemes[count - 1].index + graphemes[count - 1].segment.length;
      const prefix = rest.slice(0, end);
      const lastSpace = prefix.search(/\s+\S*$/u);
      if (lastSpace > 0) end = lastSpace + (prefix.slice(lastSpace).match(/^\s+/u)?.[0].length ?? 0);
      result.push(rest.slice(0, end));
      rest = rest.slice(end);
    }
  }
  return result;
}

/** Shared by the measuring DOM and the editable rendered text. No inherited app typography. */
export function videoTextStyle(fontSize: number, fontFamily: string, lineHeight: number): CSSProperties {
  return { margin: 0, padding: 0, border: 0, boxSizing: 'border-box', fontFamily, fontSize, fontWeight: 800,
    fontStyle: 'normal', fontVariant: 'normal', fontStretch: 'normal', fontKerning: 'auto', fontFeatureSettings: 'normal', fontVariationSettings: 'normal', letterSpacing: 0, textTransform: 'none', textIndent: 0,
    lineHeight, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'normal', textAlign: 'left', direction: 'ltr', writingMode: 'horizontal-tb' };
}

export function fitVideoText(text: string, box: TextBox, font: string, min: number, max: number, maxLines: number, lineHeight: number, measure: TextMeasure): TextFit {
  for (let size = max; size >= min; size--) {
    const result = measure(text, box.width, size, font, lineHeight);
    if (!Number.isFinite(result.height) || result.height <= 0 || !Number.isFinite(result.width) || result.width <= 0) throw new Error('Nie udało się zmierzyć tekstu w przeglądarce.');
    const lines = result.lineText?.length ?? Math.max(1, Math.round(result.height / (size * lineHeight)));
    const fits = result.width <= box.width + 0.5 && result.height <= box.height + 0.5 && lines <= maxLines;
    if (fits || size === min) return { fontSize: size, height: result.height, lines, fits, lineText: result.lineText };
  }
  throw new Error('Nieprawidłowy zakres rozmiaru pisma.');
}

export function buildVideoTextLayout(input: LayoutInput, measure: TextMeasure): VideoTextLayout {
  const portrait = input.aspectRatio === '9:16';
  const { width } = getPostVideoDimensions(input.aspectRatio);
  const x = portrait ? 64 : 96;
  const contentWidth = width - 2 * x;
  const header = { x: x + (input.hasLogo ? 100 : 0), y: portrait ? 104 : 56, width: contentWidth - (input.hasLogo ? 100 : 0), height: portrait ? 116 : 76 };
  const caption = { x: x + 16, y: portrait ? 896 : 490, width: contentWidth - 32, height: portrait ? 160 : 112 };
  const label = { x, y: portrait ? 1100 : 628, width: contentWidth, height: 52 };
  const main = { x: x + 16, y: portrait ? 280 : 176, width: contentWidth - 32,
    height: (input.captions.length ? caption.y - 48 : label.y - 48) - (portrait ? 280 : 176) };
  let error: string | null = null;
  const scenes = input.slides.map((slide, i) => {
    const titleBox = sceneVisualBoxes(main, slide, portrait).text;
    const title = fitVideoText(slide.text, titleBox, input.fontFamily, portrait ? 40 : 32, portrait ? 64 : 54, portrait ? 9 : 7, 1.15, measure);
    const heading = `${input.brandName || 'Wideo z posta'} / ${String(i + 1).padStart(2, '0')}`;
    const headingFit = fitVideoText(heading, header, input.fontFamily, 20, portrait ? 28 : 24, 3, 1.2, measure);
    const labelFit = fitVideoText(slide.label, label, input.fontFamily, 18, portrait ? 26 : 23, 2, 1.2, measure);
    if (!title.fits && !error) error = `Scena ${i + 1}: tekst nie mieści się w bezpiecznym obszarze. Podziel scenę — treść pozostaje w szkicu.`;
    if ((!headingFit.fits || !labelFit.fits) && !error) error = `Scena ${i + 1}: skróć nazwę marki lub etykietę sceny. Tekst nie mieści się w swoim obszarze.`;
    return { title, header: headingFit, label: labelFit };
  });
  const captions = input.captions.map((cue, i) => {
    const fit = fitVideoText(cue.text, caption, input.fontFamily, portrait ? 28 : 24, portrait ? 38 : 32, 3, 1.18, measure);
    if (!fit.fits && !error) error = `Napis ${i + 1}: tekst jest za długi. Podziel napis lub skróć go ręcznie — niczego nie ucięto.`;
    return fit;
  });
  // Multiple simultaneous cues must never silently stack over the scene or each other.
  const ordered = [...input.captions].sort((a, b) => a.startMs - b.startMs);
  if (ordered.some((cue, i) => i > 0 && cue.startMs < ordered[i - 1].endMs)) error = 'Czasy napisów nakładają się. Popraw ich początek lub koniec przed eksportem.';
  return { header, main, caption, label, scenes, captions, error };
}

/** Browser-only, after fonts are ready; independent of Player scale and app CSS. */
export async function measureVideoTextLayout(input: LayoutInput, signal?: AbortSignal): Promise<VideoTextLayout> {
  if (typeof document === 'undefined' || !document.body || !document.fonts) throw new Error('Pomiar tekstu wymaga przeglądarki z obsługą fontów.');
  signal?.throwIfAborted();
  // Font readiness must not strand cancellation or leave the editor waiting forever.
  await new Promise<void>((resolve, reject) => {
    const finish = (cause?: unknown) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (cause) reject(cause); else resolve();
    };
    const abort = () => finish(signal?.reason ?? new DOMException('Anulowano pomiar.', 'AbortError'));
    const timer = setTimeout(() => finish(new Error('Przekroczono czas wczytywania fontu. Wybierz inny krój lub spróbuj ponownie.')), 8000);
    signal?.addEventListener('abort', abort, { once: true });
    Promise.resolve().then(() => document.fonts.load(`800 40px "${input.fontFamily}"`, 'Zażółć gęślą jaźń')).then(() => document.fonts.ready).then(() => finish(), finish);
  });
  signal?.throwIfAborted();
  if (!document.fonts.check(`800 40px "${input.fontFamily}"`)) throw new Error('Nie udało się wczytać fontu filmu. Wybierz inny krój pisma.');
  const node = document.createElement('div');
  node.setAttribute('aria-hidden', 'true');
  node.style.cssText = 'all:initial;display:block;position:fixed;left:-20000px;top:0;visibility:hidden;pointer-events:none;';
  document.body.appendChild(node);
  try {
    return buildVideoTextLayout(input, (text, width, size, font, lineHeight) => {
      Object.assign(node.style, videoTextStyle(size, font, lineHeight), { width: 'max-content', fontSize: `${size}px`, whiteSpace: 'pre' });
      const measureWidth = (value: string) => {
        node.textContent = value;
        return node.getBoundingClientRect().width;
      };
      if (!(measureWidth('M') > 0)) throw new Error('Nie udało się zmierzyć tekstu w przeglądarce.');
      const lineText = wrapMeasuredVideoText(text, width, measureWidth);
      return { width: Math.max(1, ...lineText.map(measureWidth)), height: lineText.length * size * lineHeight, lineText };
    });
  } finally { node.remove(); }
}
