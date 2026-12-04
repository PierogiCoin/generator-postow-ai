import { POST_VIDEO_FPS as fps } from '../postVideo/postVideoModel';
import { wrapMeasuredVideoText } from '../postVideo/postVideoLayout';

export const captionBottom = { min: 12, default: 19, max: 78 } as const;

export function readCaptionBottom(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(captionBottom.max, Math.max(captionBottom.min, Math.round(value)))
    : captionBottom.default;
}

export const captionFont = 'Arial, sans-serif';
export const captionReferenceSize = 18; // pixels at a displayed video width of 360 px
const lineWidth = 280;
export type SpeechSpan = { start: number; end: number }; // seconds
export type CaptionTiming = { source: string; starts: Record<string, number> };

export function captionMeasure() {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) throw new Error('Nie można zmierzyć szerokości napisów.');
  context.font = `700 ${captionReferenceSize}px ${captionFont}`;
  return (text: string) => context.measureText(text).width;
}

function phraseEnd(word: string) {
  return /[.!?,;:…][”»"’)]*$/u.test(word) &&
    !/^(?:np|tj|tzn|m\.in|dr|prof|ul|nr|godz|ok|mgr|inż|[A-ZĄĆĘŁŃÓŚŹŻ])\.$/u.test(word);
}

export function captionPages(text: string, measure: (line: string) => number) {
  const phrases: string[] = [];
  let phrase = '';
  let previousWord = '';
  for (const word of text.trim().split(/\s+/u).filter(Boolean)) {
    if (phrase && (phraseEnd(previousWord) ||
      (phrase.length > 18 && /^(?:ale|jednak|ponieważ|dlatego|żeby|chociaż|więc)$/iu.test(word)))) {
      phrases.push(phrase);
      phrase = '';
    }
    phrase += (phrase ? ' ' : '') + word;
    previousWord = word;
  }
  if (phrase) phrases.push(phrase);
  return phrases.flatMap(part => {
    // A non-breaking space keeps Polish one-letter prepositions with the next word.
    const glued = part.replace(/(^|\s)([aAiIoOuUwWzZ]) (?=\S)/gu, '$1$2\u2060');
    const measureGlued = (line: string) => measure(line.replaceAll('\u2060', ' '));
    const lines = wrapMeasuredVideoText(glued, lineWidth, measureGlued).map(line => line.replaceAll('\u2060', ' '));
    const pages = [];
    for (let i = 0; i < lines.length; i += 2) {
      const pair = lines.slice(i, i + 2);
      const pageText = pair.join('').trim();
      const words = pageText.split(' ');
      let balanced = pair.map(line => line.trim());
      if (pair.length === 2 && words.length > 1) {
        let best = Infinity;
        for (let j = 1; j < words.length; j++) {
          if (/^[aiouwz]$/iu.test(words[j - 1])) continue;
          const left = words.slice(0, j).join(' '), right = words.slice(j).join(' ');
          const a = measure(left), b = measure(right);
          if (Math.max(a, b) <= lineWidth && Math.abs(a - b) < best) {
            balanced = [left, right];
            best = Math.abs(a - b);
          }
        }
      }
      pages.push({ text: pageText, lines: balanced });
    }
    return pages;
  });
}

/** Detect voiced stretches; bridge short gaps between syllables, keeping phrase pauses. */
export function speechSpans(buffer: Pick<AudioBuffer, 'length' | 'sampleRate' | 'numberOfChannels' | 'getChannelData'>): SpeechSpan[] {
  const hop = Math.max(1, Math.round(buffer.sampleRate * 0.02));
  const energy = new Float32Array(Math.ceil(buffer.length / hop));
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < energy.length; i++) {
      const start = i * hop, end = Math.min(start + hop, samples.length);
      let sum = 0;
      for (let j = start; j < end; j++) sum += samples[j] * samples[j];
      energy[i] = Math.max(energy[i], Math.sqrt(sum / (end - start)));
    }
  }
  const sorted = energy.slice().sort();
  const threshold = Math.max(0.001, sorted[Math.floor(sorted.length * 0.95)] * 0.085);
  const spans: SpeechSpan[] = [];
  for (let i = 0; i < energy.length; i++) {
    if (energy[i] < threshold) continue;
    const start = i * hop / buffer.sampleRate;
    const end = Math.min(buffer.length, (i + 1) * hop) / buffer.sampleRate;
    const last = spans.at(-1);
    if (last && start - last.end < 0.22) last.end = end;
    else spans.push({ start, end });
  }
  return spans.filter(span => span.end - span.start >= 0.06);
}

export function timeCaptionPages(pages: ReturnType<typeof captionPages>, frameCount: number, spans: SpeechSpan[] = []) {
  if (!pages.length) return [];
  if (pages.length > frameCount) throw new Error('Za dużo plansz napisów na długość sceny. Skróć napisy lub wydłuż materiał.');
  const startsAt = Math.min(frameCount - pages.length, Math.round((spans[0]?.start ?? 0) * fps));
  const last = spans.at(-1);
  const end = Math.max(startsAt + pages.length, Math.min(frameCount, last ? Math.ceil(last.end * fps) : frameCount));
  const totalWeight = pages.reduce((sum, page) => sum + page.text.length, 0);
  const speechSeconds = spans.reduce((sum, span) => sum + span.end - span.start, 0);
  // Reserve reading time even when two estimated boundaries land near the same pause.
  const minFrames = Math.max(1, Math.min(Math.round(0.45 * fps), Math.floor((end - startsAt) / pages.length)));
  let consumed = 0, previous = startsAt - minFrames, usedPause = 0;
  const cues = pages.map((page, index) => {
    const fraction = consumed / totalWeight;
    let target = fraction * frameCount;
    if (spans.length) {
      const spoken = fraction * speechSeconds;
      let elapsed = 0, nearest = Infinity;
      let pause = -1;
      for (let i = 0; i < spans.length; i++) {
        const span = spans[i], duration = span.end - span.start;
        if (spoken >= elapsed && spoken < elapsed + duration) target = (span.start + spoken - elapsed) * fps;
        const distance = Math.abs(elapsed - spoken);
        if (index && i > usedPause && distance < nearest && distance <= Math.min(1.0, speechSeconds / pages.length * 0.48)) {
          nearest = distance;
          pause = i;
        }
        elapsed += duration;
      }
      if (pause > 0) { target = spans[pause].start * fps; usedPause = pause; }
    }
    const start = Math.min(end - (pages.length - index) * minFrames, Math.max(previous + minFrames, Math.round(target)));
    consumed += page.text.length;
    previous = start;
    return { ...page, autoStart: start, start, end };
  });
  return cues.map((cue, i) => ({ ...cue, end: cues[i + 1]?.start ?? end }));
}

export function applyCaptionStarts(cues: ReturnType<typeof timeCaptionPages>, starts: Record<string, number> = {}) {
  const end = cues.at(-1)?.end ?? 0;
  let previous = -1;
  const adjusted = cues.map((cue, i) => {
    const wanted = Number.isSafeInteger(starts[i]) ? starts[i] : cue.autoStart;
    const start = Math.max(previous + 1, Math.min(end - cues.length + i, wanted));
    previous = start;
    return { ...cue, start };
  });
  return adjusted.map((cue, i) => ({ ...cue, end: adjusted[i + 1]?.start ?? end }));
}
