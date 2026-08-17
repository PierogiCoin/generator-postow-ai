import { loadEnv } from './env';

export interface CorsOptions {
  origin: (
    origin: string | undefined,
    callback: (err: Error | null, allow?: boolean) => void
  ) => void;
  credentials?: boolean;
}

export function isAllowedOrigin(origin: string | undefined, allowedOriginsList: string[], isProd: boolean): boolean {
  if (!origin) return true; // Allow non-browser or same-origin requests

  if (allowedOriginsList.includes(origin)) return true;

  if (!isProd) {
    // In development allow localhost and local LAN IPs
    if (/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin)) {
      return true;
    }
  }

  return false;
}

export function getCorsOptions(): CorsOptions {
  const env = loadEnv();
  const allowedList = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const isProd = process.env.NODE_ENV === 'production';

  return {
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin, allowedList, isProd)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS blocked for origin: ${origin}`), false);
      }
    },
    credentials: true,
  };
}
