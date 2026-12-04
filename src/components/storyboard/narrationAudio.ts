type PcmAudio = Pick<AudioBuffer, 'length' | 'sampleRate' | 'numberOfChannels' | 'getChannelData'>;

const amplitude = (db: number) => 10 ** (db / 20);
const targetRms = amplitude(-20);
const maximumGain = amplitude(9);
const peakLimit = amplitude(-2);
const activityFloor = amplitude(-52);

/** Match the energy of voiced blocks, then leave room for peaks and AAC encoding. */
export function voiceNormalizationGain(buffer: PcmAudio): number {
  const blockLength = Math.max(1, Math.round(buffer.sampleRate * 0.05));
  const powers = new Float64Array(Math.ceil(buffer.length / blockLength));
  let peak = 0;
  let loudestBlockPower = 0;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let index = 0; index < powers.length; index++) {
      const start = index * blockLength;
      const end = Math.min(start + blockLength, samples.length);
      let squareSum = 0;
      for (let sample = start; sample < end; sample++) {
        const value = samples[sample];
        squareSum += value * value;
        peak = Math.max(peak, Math.abs(value));
      }
      const power = squareSum / (end - start);
      powers[index] = Math.max(powers[index], power);
      loudestBlockPower = Math.max(loudestBlockPower, power);
    }
  }

  const gate = Math.max(activityFloor ** 2, loudestBlockPower * 0.01);
  let voicedSquares = 0;
  let voicedSamples = 0;
  for (let index = 0; index < powers.length; index++) {
    if (powers[index] < gate) continue;
    const count = Math.min(blockLength, buffer.length - index * blockLength);
    voicedSquares += powers[index] * count;
    voicedSamples += count;
  }
  if (voicedSamples === 0) return 1;
  return Math.min(targetRms / Math.sqrt(voicedSquares / voicedSamples), maximumGain, peakLimit / peak);
}

export async function decodeNarration(blob: Blob, signal: AbortSignal): Promise<AudioBuffer | undefined> {
  try {
    signal.throwIfAborted();
    const data = await blob.arrayBuffer();
    signal.throwIfAborted();
    const context = new OfflineAudioContext(1, 1, 48000);
    const audio = await context.decodeAudioData(data);
    signal.throwIfAborted();
    return audio;
  } catch {
    signal.throwIfAborted();
    return undefined;
  }
}
