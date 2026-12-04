import { describe, expect, it } from 'vitest';
import { montageDraft } from '@/components/storyboard/montageDraft';
import { montageTimeline } from '@/components/storyboard/montageTimeline';
import { defaultFraming, framingRect, readFraming } from '@/components/storyboard/sceneFraming';

const wide = { width: 1280, height: 720 };
const tall = { width: 720, height: 1280 };

describe('storyboard framing', () => {
  it('matches a centered cover for older drafts and reaches both horizontal edges without gaps', () => {
    const center = framingRect(wide, tall, defaultFraming);
    expect(center.left).toBeCloseTo((tall.width - center.width) / 2);
    expect(center.top).toBeCloseTo(0);
    expect(framingRect(wide, tall, { ...defaultFraming, x: 0 }).left).toBeCloseTo(0);
    const right = framingRect(wide, tall, { x: 100, y: 100, zoom: 150 });
    expect(right.left + right.width).toBeCloseTo(tall.width);
    expect(right.top + right.height).toBeCloseTo(tall.height);
  });

  it('recovers per-scene and per-format framing without changing narration timing', () => {
    const scenes = [1, 2].map(sceneNumber => ({ sceneNumber, narrationText: '', visualDescription: '' }));
    const draft = montageDraft(scenes, '9:16');
    const framing = { x: 100, y: 25, zoom: 140 };
    draft.cuts[0].framing = { '9:16': framing };
    const restored = montageDraft(scenes, '16:9', JSON.parse(JSON.stringify(draft)));
    expect(readFraming(restored.cuts[0].framing?.['9:16'])).toEqual(framing);
    expect(readFraming(restored.cuts[0].framing?.['16:9'])).toEqual(defaultFraming);
    expect(readFraming(restored.cuts[1].framing?.['9:16'])).toEqual(defaultFraming);

    const [scene] = montageTimeline([{ id: 1, picture: wide, video: 'clip', videoSeconds: 1,
      audio: 'voice', audioSeconds: 2, caption: 'Głos', framing }], text => text.length * 9);
    expect(scene).toMatchObject({ framing, picture: wide, videoFrames: 24, frames: 48 });
    expect(scene.captions[0].end).toBe(48);
  });
});
