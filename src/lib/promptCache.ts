import { Redis } from '@upstash/redis';
import crypto from 'crypto';
import logger from '@server/logger';

// Check if Upstash Redis is configured
const hasUpstash = Boolean(
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
);

const redis = hasUpstash
  ? new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL!,
      token: process.env.UPSTASH_REDIS_REST_TOKEN!,
    })
  : null;

export interface PromptCacheKeyParams {
  model: string;
  contents: unknown;
  systemInstruction?: string;
  config?: Record<string, unknown>;
  userId?: string;
  scope?: 'global' | 'user';
}

export interface CachedPromptResult {
  text: string;
  candidates?: unknown;
  usageMetadata?: unknown;
  cachedAt: number;
}

const DEFAULT_CACHE_TTL = 86400; // 24 hours in seconds
const CACHE_PREFIX = 'aicp:prompt_cache:';

/**
 * Deterministically generates a SHA-256 cache key from prompt parameters.
 */
export function generatePromptCacheKey(params: PromptCacheKeyParams): string {
  const { model, contents, systemInstruction, config, userId, scope = 'global' } = params;

  // Normalize contents
  const normalizedContents =
    typeof contents === 'string'
      ? contents.trim().toLowerCase()
      : JSON.stringify(contents);

  // Normalize system instruction
  const normalizedInstruction = systemInstruction?.trim().toLowerCase() || '';

  // Extract key config options affecting output
  const relevantConfig = {
    temperature: config?.temperature ?? 0.7,
    responseMimeType: config?.responseMimeType,
  };

  const payload = JSON.stringify({
    model,
    contents: normalizedContents,
    systemInstruction: normalizedInstruction,
    config: relevantConfig,
    ...(scope === 'user' && userId ? { userId } : {}),
  });

  const hash = crypto.createHash('sha256').update(payload).digest('hex');
  return `${CACHE_PREFIX}${scope}:${hash}`;
}

/**
 * Retrieves a cached LLM response if available.
 */
export async function getCachedPromptResult(
  params: PromptCacheKeyParams
): Promise<CachedPromptResult | null> {
  if (!redis) return null;

  try {
    const key = generatePromptCacheKey(params);
    const cached = await redis.get<CachedPromptResult>(key);

    if (cached && typeof cached === 'object' && 'text' in cached) {
      logger.info(`[PromptCache] HIT for key: ${key.slice(0, 32)}...`);
      return cached;
    }
  } catch (error) {
    logger.warn('[PromptCache] Failed to read from cache (non-blocking)', {
      error: error instanceof Error ? error.message : String(error),
    });
  }

  return null;
}

/**
 * Stores an LLM prompt response in Redis with TTL.
 */
export async function setCachedPromptResult(
  params: PromptCacheKeyParams,
  result: { text: string; candidates?: unknown; usageMetadata?: unknown },
  ttlSeconds: number = DEFAULT_CACHE_TTL
): Promise<void> {
  if (!redis) return;

  try {
    const key = generatePromptCacheKey(params);
    const data: CachedPromptResult = {
      text: result.text,
      candidates: result.candidates,
      usageMetadata: result.usageMetadata,
      cachedAt: Date.now(),
    };

    await redis.set(key, data, { ex: ttlSeconds });
    logger.info(`[PromptCache] Stored key: ${key.slice(0, 32)}... (TTL: ${ttlSeconds}s)`);
  } catch (error) {
    logger.warn('[PromptCache] Failed to write to cache (non-blocking)', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Checks whether the client requested to bypass the cache (e.g. for regeneration).
 */
export function isCacheBypassRequested(
  headers: Headers,
  body?: { noCache?: boolean; forceRefresh?: boolean }
): boolean {
  if (headers.get('x-no-cache') === 'true' || headers.get('cache-control') === 'no-cache') {
    return true;
  }
  return Boolean(body?.noCache || body?.forceRefresh);
}
