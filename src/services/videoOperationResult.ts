import type { VideoOperation } from './mediaService';

export class VideoOperationFailed extends Error {}

export function isExpiredVideoRequest(error: unknown): error is Error & { code: 'VEO_OPERATION_EXPIRED' | 'IDEMPOTENCY_EXPIRED' } {
  return error instanceof Error && 'code' in error &&
    (error.code === 'VEO_OPERATION_EXPIRED' || error.code === 'IDEMPOTENCY_EXPIRED');
}

function playableVideo(operation: VideoOperation) {
  for (const result of [operation.response?.generatedVideos?.[0], operation.response?.videos?.[0]]) {
    const video = result?.video;
    if (video?.uri) return { videoUrl: video.uri, privateVideoPath: video.privateVideoPath };
    if (video?.videoBytes) return { videoUrl: `data:${video.mimeType || 'video/mp4'};base64,${video.videoBytes}` };
  }
}

function waitForPoll(delay: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, delay);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', abort, { once: true });
  });
}

export async function waitForVideoResult(
  start: VideoOperation,
  readStatus: (operation: VideoOperation, signal: AbortSignal) => Promise<VideoOperation>,
  cancel?: AbortSignal,
) {
  const deadline = AbortSignal.timeout(10 * 60 * 1000);
  const signal = cancel ? AbortSignal.any([deadline, cancel]) : deadline;
  let operation = start;
  let delay = 5000;
  // Older start responses could report done before the status route saved the file.
  let needsFile = Boolean(start.done && !playableVideo(start) && (start.name || start.operation?.name));
  try {
    signal.throwIfAborted();
    while (!operation.error && (!operation.done || needsFile)) {
      if (!needsFile) {
        await waitForPoll(delay, signal);
        delay = Math.min(delay * 1.5, 20_000);
      }
      signal.throwIfAborted();
      operation = await readStatus(operation, signal);
      signal.throwIfAborted();
      needsFile = false;
    }
  } catch (cause) {
    if (deadline.aborted && !cancel?.aborted) {
      throw new Error('Upłynął czas oczekiwania na klip Veo.', { cause });
    }
    throw cause;
  }
  if (operation.error) throw new VideoOperationFailed(operation.error.message || 'Generowanie klipu Veo nie powiodło się.');
  const video = playableVideo(operation);
  if (!video) throw new VideoOperationFailed('Dostawca zakończył zadanie bez pliku wideo.');
  return { ...video, operationName: operation.name || operation.operation?.name || start.name || start.operation?.name, metadata: operation.metadata };
}
