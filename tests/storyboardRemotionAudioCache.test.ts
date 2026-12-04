import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

const duration = 1024 / 48000;

function decodedSample(timestamp: number) {
  return {
    timestamp,
    duration,
    numberOfFrames: 1024,
    numberOfChannels: 1,
    format: 'f32',
    close: vi.fn(),
  };
}

type Sample = ReturnType<typeof decodedSample>;
type AudioIterator = {
  getSamples: (timestamp: number, duration: number) => Promise<Sample[]>;
  getCacheStats: () => { count: number; size: number };
  prepareForDeletion: () => void;
};

it('keeps exporting past duplicate WebKit timestamps and closes each sample once', async () => {
  const require = createRequire(import.meta.url);
  const manifest = pathToFileURL(require.resolve('@remotion/media/package.json'));
  const bundle = readFileSync(new URL('dist/esm/index.mjs', manifest), 'utf8');
  // Run the installed renderer's actual iterator with a deterministic decoder output.
  const start = bundle.indexOf('// src/audio-extraction/audio-cache.ts');
  const end = bundle.indexOf('// src/audio-extraction/audio-manager.ts', start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  const makeAudioIterator = runInNewContext(
    bundle.slice(start, end) + '\nmakeAudioIterator2;',
  ) as (options: {
    audioSampleSink: { samples: () => AsyncGenerator<Sample> };
    isMatroska: boolean;
    startTimestamp: number;
    actualMatroskaTimestamps: {
      getRealTimestamp: () => null;
      observeTimestamp: (timestamp: number) => void;
    };
  }) => AudioIterator;

  const first = decodedSample(16.106645833333335);
  const duplicate = decodedSample(first.timestamp);
  const adjacent = decodedSample(first.timestamp + duration);
  const later = decodedSample(first.timestamp + 0.5);
  const iterator = makeAudioIterator({
    audioSampleSink: {
      async *samples() {
        yield* [first, duplicate, adjacent, later];
      },
    },
    isMatroska: false,
    startTimestamp: first.timestamp,
    actualMatroskaTimestamps: { getRealTimestamp: () => null, observeTimestamp: vi.fn() },
  });

  const firstFrame = await iterator.getSamples(first.timestamp, duration);
  const nextFrame = await iterator.getSamples(later.timestamp, duration);
  expect(firstFrame).toEqual([first]);
  expect(nextFrame).toEqual([later]);
  expect(iterator.getCacheStats()).toEqual({ count: 1, size: 4096 });
  iterator.prepareForDeletion();
  for (const sample of [first, duplicate, adjacent, later]) {
    expect(sample.close).toHaveBeenCalledTimes(1);
  }
});
