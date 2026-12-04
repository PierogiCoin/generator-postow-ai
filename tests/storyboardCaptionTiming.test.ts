import { describe, expect, it } from 'vitest';
import { applyCaptionStarts, captionPages, speechSpans, timeCaptionPages } from '@/components/storyboard/captionTiming';
import { montageTimeline } from '@/components/storyboard/montageTimeline';

const width = (s: string) => Array.from(s).length * 10;
const sentence = 'Kiedy kończy się pierwsza część, na ekranie pojawia się druga.';
const pages = captionPages(sentence, width);

describe('Polish storyboard captions', () => {
  it('breaks at the clause, balances actual lines and keeps every word', () => {
    expect(pages.map(page => page.text)).toEqual(['Kiedy kończy się pierwsza część,', 'na ekranie pojawia się druga.']);
    for (const page of pages) {
      expect(page.lines.length).toBeLessThanOrEqual(2);
      expect(page.lines.join(' ')).toBe(page.text);
      expect(page.lines.every(line => width(line) <= 280)).toBe(true);
    }
    expect(captionPages('Zobacz np. ten film.', width)).toHaveLength(1);
  });

  it('preserves an oversized token and Polish graphemes across multiple two-line panels', () => {
    const word = 'żółć'.repeat(36);
    const chunks = captionPages(word, width);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.flatMap(c => c.lines).join('')).toBe(word);
    expect(chunks.every(c => c.lines.length <= 2)).toBe(true);
    expect(() => timeCaptionPages(chunks, 1)).toThrow('Za dużo plansz');
  });

  it('detects a pause in stereo audio even when the first channel is silent', () => {
    const rate = 1000;
    const voice = new Float32Array(rate * 4);
    voice.fill(0.3, 100, 1000); voice.fill(0.3, 1060, 1500); voice.fill(0.3, 2400, 3850);
    const spans = speechSpans({ length: voice.length, sampleRate: rate, numberOfChannels: 2,
      getChannelData: i => i === 0 ? new Float32Array(voice.length) : voice });
    expect(spans).toEqual([{ start: 0.1, end: 1.5 }, { start: 2.4, end: 3.86 }]);
    const cues = timeCaptionPages(pages, 96, spans);
    expect(cues[1].start).toBe(Math.round(2.4 * 24));
    expect(cues[0].end).toBe(cues[1].start);
    const manual = applyCaptionStarts(cues, { 1: 50 });
    expect(manual[1].start).toBe(50);
    expect(manual[0].end).toBe(50);
    expect(applyCaptionStarts(manual)).toEqual(cues);
  });

  it('uses a deterministic fallback and restores saved times only for the matching text and recording', () => {
    const clip = { id: 1, video: 'blob:video', audio: 'blob:voice', videoSeconds: 4, audioSeconds: 3, timingAsset: 'voice-1', caption: sentence };
    const [base] = montageTimeline([clip], width);
    const timing = { source: base.timingSource, starts: { '1': 12 } };
    expect(montageTimeline([{ ...clip, timing, audio: 'blob:reloaded' }], width)[0].captions[1].start).toBe(12);
    expect(montageTimeline([{ ...clip, timing, timingAsset: 'other' }], width)[0].captions).toEqual(base.captions);
    expect(montageTimeline([{ ...clip, timing, caption: sentence + ' Koniec.' }], width)[0].captions[1].start).not.toBe(12);
  });
});
