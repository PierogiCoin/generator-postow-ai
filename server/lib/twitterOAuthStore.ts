import { supabase } from '../supabase';

const TWITTER_OAUTH_TTL_MS = 10 * 60 * 1000;

type TwitterOAuthEntry = {
  secret: string;
  userId: string;
  expiresAt: number;
};

const twitterOAuthSecrets = new Map<string, TwitterOAuthEntry>();

export function storeTwitterOAuthSecret(oauthToken: string, secret: string, userId: string): void {
  twitterOAuthSecrets.set(oauthToken, {
    secret,
    userId,
    expiresAt: Date.now() + TWITTER_OAUTH_TTL_MS,
  });
}

export async function persistTwitterOAuthSecret(
  oauthToken: string,
  secret: string,
  userId: string
): Promise<void> {
  storeTwitterOAuthSecret(oauthToken, secret, userId);
  const expiresAt = new Date(Date.now() + TWITTER_OAUTH_TTL_MS).toISOString();
  try {
    await supabase.from('oauth_temp').upsert({
      key: oauthToken,
      user_id: userId,
      secret,
      expires_at: expiresAt,
    });
  } catch {
    // tabela opcjonalna — memory fallback (nie działa między instancjami Vercel)
  }
}

export function consumeTwitterOAuthSecret(oauthToken: string): string | null {
  const ctx = consumeTwitterOAuthContext(oauthToken);
  return ctx?.secret ?? null;
}

export function consumeTwitterOAuthContext(
  oauthToken: string
): { secret: string; userId: string } | null {
  const stored = twitterOAuthSecrets.get(oauthToken);
  if (!stored || Date.now() > stored.expiresAt) {
    twitterOAuthSecrets.delete(oauthToken);
    return null;
  }
  twitterOAuthSecrets.delete(oauthToken);
  return { secret: stored.secret, userId: stored.userId };
}

export async function loadTwitterOAuthContext(
  oauthToken: string
): Promise<{ secret: string; userId: string } | null> {
  const mem = consumeTwitterOAuthContext(oauthToken);
  if (mem) return mem;

  try {
    const { data } = await supabase
      .from('oauth_temp')
      .select('secret, user_id, expires_at')
      .eq('key', oauthToken)
      .maybeSingle();

    if (!data) return null;
    await supabase.from('oauth_temp').delete().eq('key', oauthToken);

    if (new Date(data.expires_at).getTime() < Date.now()) return null;
    return { secret: data.secret as string, userId: data.user_id as string };
  } catch {
    return null;
  }
}

export function startTwitterOAuthCleanup(): void {
  setInterval(() => {
    const now = Date.now();
    for (const [key, val] of twitterOAuthSecrets.entries()) {
      if (now > val.expiresAt) twitterOAuthSecrets.delete(key);
    }
  }, TWITTER_OAUTH_TTL_MS);
}
