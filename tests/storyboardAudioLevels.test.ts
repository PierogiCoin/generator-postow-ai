import { expect, it } from 'vitest';
import { audioFramePeaks, measureSceneAudio } from '@/components/storyboard/sceneAudioLevels';

it('measures the trimmed clip across channels and treats frames after the recording as silent', () => {
  const channels = [Float32Array.from([0.9, 0.25, 0.25]), Float32Array.from([0.5, -0.75, 0.5])];
  const audio = { sampleRate: 24, numberOfChannels: channels.length, getChannelData: (index: number) => channels[index] };
  expect(Array.from(audioFramePeaks(audio, 1, 3))).toEqual([0.75, 0.5, 0]);
});

it('responds to clip gain and only combines the frame peaks that overlap in the scene', () => {
  const voice = Float32Array.from([0.5, 0, 0.75]);
  const clip = Float32Array.from([0, 0.75]);
  expect(measureSceneAudio(voice, clip, 3, 1, 1, false)).toEqual({ voicePeak: 0.75, clipPeak: 0.75, musicPeak: 0, mixPeak: 0.75 });
  const looped = Float32Array.from([0.75, 0]);
  expect(measureSceneAudio(voice, looped, 3, 1, 0.25, false)).toEqual({ voicePeak: 0.75, clipPeak: 0.1875, musicPeak: 0, mixPeak: 0.75 });
  expect(measureSceneAudio(voice, looped, 3, 1, 0.5, true)).toEqual({ voicePeak: 0.75, clipPeak: 0.375, musicPeak: 0, mixPeak: 1.125 });
});

it('measures the repeating music at the scene position and includes its gain in the mix', () => {
  const voice = Float32Array.from([0.75, 0]);
  const clip = Float32Array.from([0.125, 0]);
  const music = Float32Array.from([0, 0.5, 0]);
  expect(measureSceneAudio(voice, clip, 2, 1, 1, false, music, 0.5, 4)).toEqual({
    voicePeak: 0.75, clipPeak: 0.125, musicPeak: 0.25, mixPeak: 1.125,
  });
});
