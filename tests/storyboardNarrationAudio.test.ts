import { describe, expect, it } from 'vitest';
import { voiceNormalizationGain } from '@/components/storyboard/narrationAudio';
import { montageDraft } from '@/components/storyboard/montageDraft';

const audio = (...channels: Float32Array[]) => ({
  sampleRate: 1000, length: channels[0].length, numberOfChannels: channels.length, getChannelData: (channel: number) => channels[channel],
});

describe('storyboard voice normalization', () => {
  it('ignores silence and brings a loud recording and a quiet recording to the same speech level', () => {
    const quiet = new Float32Array(400).fill(0.05, 100, 300);
    const loud = new Float32Array(200).fill(0.25);
    expect(voiceNormalizationGain(audio(quiet, new Float32Array(400)))).toBeCloseTo(2);
    expect(voiceNormalizationGain(audio(loud))).toBeCloseTo(0.4);
  });

  it('limits peaks and gain, and leaves silence alone', () => {
    const quiet = new Float32Array(200).fill(0.009);
    expect(voiceNormalizationGain(audio(quiet))).toBeCloseTo(10 ** (9 / 20));
    const spiky = new Float32Array(500).fill(0.03);
    spiky[239] = 0.9;
    expect(voiceNormalizationGain(audio(spiky)) * spiky[239]).toBeCloseTo(10 ** (-2 / 20));
    expect(voiceNormalizationGain(audio(new Float32Array(200)))).toBe(1);
  });

  it('restores a saved opt-in without changing older drafts', () => {
    const scenes = [{ sceneNumber: 1, narrationText: 'Lektor', visualDescription: '' }];
    const saved = montageDraft(scenes, '9:16');
    expect(saved.normalizeVoice).toBeUndefined();
    expect(montageDraft(scenes, '9:16', { ...saved, normalizeVoice: true }).normalizeVoice).toBe(true);
  });
});
