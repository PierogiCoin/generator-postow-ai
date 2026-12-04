import { describe, expect, it } from 'vitest';
import { clipRange, replacementClip, type Cut } from '@/components/storyboard/montageDraft';
import { montageTimeline, pcmWav } from '@/components/storyboard/montageTimeline';

const measure = (line: string) => line.length * 9;

describe('montaż scen w klatkach', () => {
  it('keeps clip order, extends video through narration and ends each caption inside its scene', () => {
    const timeline = montageTimeline([
      { id: 2, video: 'b.mp4', videoSeconds: 1, audio: 'b.wav', audioSeconds: 1.34, caption: 'Łączymy oba ujęcia.' },
      { id: 1, video: 'a.mp4', videoSeconds: 2, audio: 'a.wav', audioSeconds: 1, caption: 'Pierwsza scena.' },
    ], measure);
    expect(timeline.map(s => [s.id, s.from, s.frames])).toEqual([[2, 0, 33], [1, 33, 48]]);
    expect(timeline.map(s => s.captions.at(-1)?.end)).toEqual([33, 24]);
  });

  it('keeps the complete narration in both endings and freezes at the last composition sample of the clip', () => {
    const clip = { id: 2, video: 'clip', videoSeconds: 4, audio: 'voice', audioSeconds: 6, caption: 'Próba.' };
    const [held] = montageTimeline([{ ...clip, ending: 'freeze' }], measure);
    const [looped] = montageTimeline([{ ...clip, ending: 'loop' }], measure);
    expect(held).toMatchObject({ ending: 'freeze', videoFrames: 96, frames: 144, audioSeconds: 6 });
    expect(looped).toEqual({ ...held, ending: 'loop' });
  });

  it('retains all words when distributing a longer script across caption pages', () => {
    const caption = 'Zażółć gęślą jaźń. Nagranie ma więcej niż jedną planszę napisów i kończy się ostatnim słowem.';
    const [scene] = montageTimeline([{ id: 1, video: 'a.mp4', videoSeconds: 5, caption }], measure);
    expect(scene.captions.length).toBeGreaterThan(1);
    expect(scene.captions.map(c => c.text).join(' ')).toBe(caption);
    expect(scene.captions.at(-1)?.end).toBe(120);
    expect(scene.captions[0].end).toBe(scene.captions[1].start);
  });

  it('wraps original mono PCM for use by the renderer and rejects broken recordings', async () => {
    const wav = await pcmWav(btoa('\x01\x02\x03\x04')).arrayBuffer();
    expect(new DataView(wav).getUint32(24, true)).toBe(24000);
    expect(Array.from(new Uint8Array(wav).slice(44))).toEqual([1, 2, 3, 4]);
    expect(() => pcmWav(btoa('a'))).toThrow();
  });
});

describe('podmiana klipu', () => {
  const previous = { key: 'veo', name: 'Klip Veo' };
  const next = { key: 'local', name: 'Nowy klip.mp4' };
  const cut: Cut = {
    id: 2, ending: 'freeze', caption: 'Własny napis', captionsLinked: false, narrationText: 'Tekst lektora',
    video: previous, trim: { start: 12, end: 72, sourceKey: previous.key },
    clipAudio: { enabled: true, volume: 37 },
    captionTiming: { starts: { 0: 5 }, source: JSON.stringify([previous.key, 'Własny napis', 60, ['Własny napis']]) },
  };

  it('keeps the requested trim, mix and manual caption timing with a shorter replacement', () => {
    const updated = { ...cut, ...replacementClip(cut, previous, next, 2) };
    expect(updated).toMatchObject({
      video: { ...next, durationSeconds: 2 },
      trim: { start: 12, end: 72, sourceKey: 'local' },
      caption: cut.caption, narrationText: cut.narrationText, clipAudio: cut.clipAudio,
    });
    expect(clipRange(updated.trim, 48)).toEqual({ start: 12, end: 48 });
    expect(clipRange(updated.trim, 8)).toEqual({ start: 0, end: 8 });
    const [scene] = montageTimeline([{
      id: cut.id, video: next.name, sourceKey: next.key, videoSeconds: 2,
      trim: updated.trim, caption: updated.caption, timingAsset: next.key, timing: updated.captionTiming,
    }], measure);
    expect(scene.captions[0].start).toBe(5);
  });

  it('leaves narration and its caption timing attached to the original recording', () => {
    const captionTiming = { starts: { 0: 5 }, source: JSON.stringify(['audio', cut.caption, 96, [cut.caption]]) };
    const narrated = { ...cut, captionTiming, audio: { key: 'audio', name: 'Lektor.wav' } };
    const updated = { ...narrated, ...replacementClip(narrated, previous, next, 4) };
    expect(updated.audio).toBe(narrated.audio);
    expect(updated.captionTiming).toBe(captionTiming);
    expect(clipRange(updated.trim, 96)).toEqual({ start: 12, end: 72 });
  });
});
