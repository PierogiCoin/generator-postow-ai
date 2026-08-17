export interface MinimalRequest {
  method?: string;
  url?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'host',
]);

export function buildTargetUrl(req: MinimalRequest, pathOverride?: string): string | null {
  const backendUrl = process.env.BACKEND_URL?.trim();
  if (!backendUrl) return null;

  const base = backendUrl.replace(/\/+$/, '');
  const path = pathOverride || req.url || '';
  const cleanPath = path.startsWith('/') ? path : `/${path}`;

  return `${base}${cleanPath}`;
}

export function buildForwardHeaders(req: MinimalRequest): Headers {
  const headers = new Headers();
  if (!req.headers) return headers;

  for (const [key, value] of Object.entries(req.headers)) {
    if (!value) continue;
    const lowerKey = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lowerKey)) continue;

    if (Array.isArray(value)) {
      for (const v of value) {
        headers.append(key, v);
      }
    } else {
      headers.set(key, value);
    }
  }

  return headers;
}

export function buildRequestBody(req: MinimalRequest): string | undefined {
  if (req.method === 'GET' || req.method === 'HEAD' || !req.body) {
    return undefined;
  }
  if (typeof req.body === 'string') {
    return req.body;
  }
  return JSON.stringify(req.body);
}
