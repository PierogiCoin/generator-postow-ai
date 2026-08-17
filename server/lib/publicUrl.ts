/**
 * Publiczny URL backendu — używany do OAuth redirect URI.
 * Next.js jest same-origin: FRONTEND_URL / VERCEL_URL = API.
 */
export function resolvePublicBackendUrl(): string | null {
  const candidates = [
    process.env.PUBLIC_BACKEND_URL,
    process.env.BACKEND_URL,
    process.env.RAILWAY_STATIC_URL,
    process.env.RENDER_EXTERNAL_URL,
  ];

  for (const raw of candidates) {
    const url = raw?.trim().replace(/\/$/, '');
    if (url && /^https?:\/\//.test(url)) return url;
  }

  return null;
}

function vercelHttpsUrl(): string | null {
  const host = process.env.VERCEL_URL?.trim().replace(/\/$/, '');
  if (!host) return null;
  if (/^https?:\/\//.test(host)) return host;
  return `https://${host}`;
}

export function resolveOAuthCallbackUrl(platform: string): string {
  const redirectUrls: Record<string, string | undefined> = {
    linkedin: process.env.LINKEDIN_REDIRECT_URI,
    twitter: process.env.TWITTER_CALLBACK_URL,
    facebook: process.env.FACEBOOK_REDIRECT_URI,
    instagram: process.env.INSTAGRAM_REDIRECT_URI,
    tiktok: process.env.TIKTOK_REDIRECT_URI,
    youtube: process.env.YOUTUBE_REDIRECT_URI,
    threads: process.env.THREADS_REDIRECT_URI,
  };
  const explicit = redirectUrls[platform];

  if (explicit?.trim()) return explicit.trim();

  const base = resolvePublicBackendUrl() || resolveFrontendUrl();
  return `${base}/api/social/callback/${platform}`;
}

export function resolveFrontendUrl(): string {
  const url = process.env.FRONTEND_URL?.trim().replace(/\/$/, '');
  if (url) return url;
  const vercel = vercelHttpsUrl();
  if (vercel) return vercel;
  return 'http://localhost:3000';
}

