import logger from '../logger';
import { loadEnv } from '../config/env';

export interface RateLimitConfig {
  tokens: number;
  windowMs: number;
  envTokenKey: string;
  envWindowKey: string;
}

export const rateLimitConfigs: Record<string, RateLimitConfig> = {
  contact: {
    tokens: 5,
    windowMs: 60000,
    envTokenKey: 'RATE_LIMIT_CONTACT_TOKENS',
    envWindowKey: 'RATE_LIMIT_CONTACT_WINDOW',
  },
  auth: {
    tokens: 10,
    windowMs: 60000,
    envTokenKey: 'RATE_LIMIT_AUTH_TOKENS',
    envWindowKey: 'RATE_LIMIT_AUTH_WINDOW',
  },
};

export interface RateLimitResult {
  success: boolean;
  isServiceUnavailable?: boolean;
  limit: number;
  remaining: number;
  reset: number;
}

export async function checkRateLimit(
  _identifier: string,
  configName: keyof typeof rateLimitConfigs = 'contact'
): Promise<RateLimitResult> {
  const env = loadEnv();
  const isProd = env.NODE_ENV === 'production' || process.env.NODE_ENV === 'production';
  const hasRedis = Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

  if (isProd && !hasRedis) {
    logger.warn('[rateLimit] Fail-closed: Redis not configured in production');
    return {
      success: false,
      isServiceUnavailable: true,
      limit: 0,
      remaining: 0,
      reset: Date.now() + 60000,
    };
  }

  const cfg = rateLimitConfigs[configName] || rateLimitConfigs.contact;
  return {
    success: true,
    limit: cfg.tokens,
    remaining: cfg.tokens - 1,
    reset: Date.now() + cfg.windowMs,
  };
}

export function createRateLimitResponse(res: any, resetTime: number) {
  const retrySeconds = Math.max(1, Math.ceil((resetTime - Date.now()) / 1000));
  if (typeof res.set === 'function') {
    res.set('Retry-After', String(retrySeconds));
  } else if (typeof res.setHeader === 'function') {
    res.setHeader('Retry-After', String(retrySeconds));
  }
  return res.status(429).json({
    error: 'rate_limit_exceeded',
    message: 'Zbyt wiele żądań. Spróbuj ponownie za chwilę.',
    retryAfter: retrySeconds,
  });
}

export function createRedisFailureResponse(res: any) {
  return res.status(503).json({
    error: 'service_unavailable',
    message: 'Usługa tymczasowo niedostępna.',
  });
}
