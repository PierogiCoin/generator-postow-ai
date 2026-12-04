/** End-to-end limits: every provider fallback shares one server deadline. */
export const GENERATION_SERVER_MS = {
  text: 90_000,
  image: 125_000,
  speech: 45_000,
  videoStart: 35_000,
  variants: 50_000,
  batch: 150_000,
} as const;

// Includes request claim, result persistence, credit settlement and response transfer.
export const GENERATION_CLIENT_GRACE_MS = 25_000;

export class GenerationDeadlineExceeded extends Error {
  readonly status = 504;
  readonly code = 'GENERATION_TIMEOUT';

  constructor() {
    super('Czas generowania minął. Spróbuj ponownie.');
    this.name = 'GenerationDeadlineExceeded';
  }
}

export function remainingGenerationMs(deadlineAt: number, perAttemptLimit = Number.POSITIVE_INFINITY): number {
  const remaining = deadlineAt - Date.now();
  if (remaining <= 0) throw new GenerationDeadlineExceeded();
  return Math.max(1, Math.min(perAttemptLimit, remaining));
}

/** Called once per operation, never once per provider attempt. */
export function generationDeadline(durationMs: number) {
  const at = Date.now() + durationMs;
  return { at, remaining: (perAttemptLimit?: number) => remainingGenerationMs(at, perAttemptLimit) };
}

export function clientGenerationTimeoutMs(endpoint: string, payload?: Record<string, unknown>): number {
  if (endpoint === 'generate-images') return GENERATION_SERVER_MS.image + GENERATION_CLIENT_GRACE_MS;
  if (endpoint.startsWith('planning/') || endpoint === 'generate-content' || endpoint === 'generate-content-stream' || endpoint === 'generate-json' || endpoint === 'generate' || /^premium\/(analytics|strategist)\/generate-content$/.test(endpoint)) {
    return GENERATION_SERVER_MS.text + GENERATION_CLIENT_GRACE_MS;
  }
  if (endpoint === 'generate-speech') return GENERATION_SERVER_MS.speech + GENERATION_CLIENT_GRACE_MS;
  if (endpoint === 'generate-videos') return GENERATION_SERVER_MS.videoStart + GENERATION_CLIENT_GRACE_MS;
  if (endpoint === 'generate-ab-variants') return GENERATION_SERVER_MS.variants + GENERATION_CLIENT_GRACE_MS;
  if (endpoint === 'generate-batch') return GENERATION_SERVER_MS.batch + GENERATION_CLIENT_GRACE_MS;
  if (endpoint === 'optimize-multi-platform') {
    return multiPlatformClientTimeoutMs(Array.isArray(payload?.targetPlatforms) ? payload.targetPlatforms.length : 1);
  }
  if (endpoint === 'get-videos-operation') return 180_000;
  if (endpoint === 'studio-assistant') return 85_000;
  if (endpoint === 'score-image') return 45_000;
  return 30_000;
}

export function multiPlatformClientTimeoutMs(platformCount: number): number {
  return Math.min(180_000, 45_000 + Math.max(1, platformCount) * 25_000);
}
