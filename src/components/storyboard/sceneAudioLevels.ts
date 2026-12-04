import { POST_VIDEO_FPS as fps } from '../postVideo/postVideoModel';

type PcmAudio = Pick<AudioBuffer, 'sampleRate' | 'numberOfChannels' | 'getChannelData'>;

/** Keep one sample peak per video frame. A trimmed clip starts at its source in-point. */
export function audioFramePeaks(audio: PcmAudio, startFrame: number, frames: number): Float32Array {
  const peaks = new Float32Array(frames);
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const samples = audio.getChannelData(channel);
    for (let frame = 0; frame < frames; frame++) {
      const start = Math.round((startFrame + frame) * audio.sampleRate / fps);
      const end = Math.min(Math.round((startFrame + frame + 1) * audio.sampleRate / fps), samples.length);
      let peak = peaks[frame];
      for (let index = start; index < end; index++) peak = Math.max(peak, Math.abs(samples[index]));
      peaks[frame] = peak;
    }
  }
  return peaks;
}

export function measureSceneAudio(voice: Float32Array, clip: Float32Array, frames: number, voiceGain: number, clipGain: number, loopClip: boolean,
  music?: Float32Array, musicGain = 0, sceneStartFrame = 0) {
  let voicePeak = 0;
  let clipPeak = 0;
  let musicPeak = 0;
  let mixPeak = 0;
  for (let frame = 0; frame < frames; frame++) {
    const narration = (voice[frame] ?? 0) * voiceGain;
    const clipIndex = loopClip && clip.length ? frame % clip.length : frame;
    const original = (clip[clipIndex] ?? 0) * clipGain;
    const backing = music?.length ? music[(sceneStartFrame + frame) % music.length] * musicGain : 0;
    voicePeak = Math.max(voicePeak, narration);
    clipPeak = Math.max(clipPeak, original);
    musicPeak = Math.max(musicPeak, backing);
    // Independent peaks can occur at different samples. Their sum is an upper bound, not a clipping measurement.
    mixPeak = Math.max(mixPeak, narration + original + backing);
  }
  return { voicePeak, clipPeak, musicPeak, mixPeak };
}
