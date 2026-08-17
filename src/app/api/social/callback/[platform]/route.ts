import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, jsonError } from '@/lib/api-utils';
import {
  oauthErrorRedirect,
  oauthSuccessRedirect,
  processSocialOAuthCallback,
  resolveOAuthUserId,
  type OAuthCallbackParams,
} from '@server/lib/socialOAuthHandler';
import { parseSocialPlatform } from '@server/lib/socialAuthUrl';
import { loadTwitterOAuthContext } from '@server/lib/twitterOAuthStore';
import logger from '@server/logger';

function callbackParams(source: URLSearchParams | Record<string, unknown>): OAuthCallbackParams {
  const get = (key: string): string | undefined => {
    if (source instanceof URLSearchParams) {
      return source.get(key) ?? undefined;
    }
    const v = source[key];
    return typeof v === 'string' ? v : undefined;
  };
  return {
    code: get('code'),
    state: get('state'),
    oauth_token: get('oauth_token'),
    oauth_verifier: get('oauth_verifier'),
  };
}

async function runCallback(platformRaw: string, params: OAuthCallbackParams, authedUserId?: string) {
  const platform = parseSocialPlatform(platformRaw);
  if (!platform) {
    throw new Error('Nieznana platforma społecznościowa');
  }

  const twitterCtx = params.oauth_token ? await loadTwitterOAuthContext(params.oauth_token) : null;
  const userId = resolveOAuthUserId(platform, params, twitterCtx);

  if (!userId) {
    throw new Error('Nie udało się zweryfikować sesji OAuth. Spróbuj połączyć konto ponownie.');
  }
  if (authedUserId && authedUserId !== userId) {
    throw new Error('Sesja OAuth nie zgadza się z zalogowanym użytkownikiem.');
  }

  await processSocialOAuthCallback(platform, userId, params, twitterCtx?.secret);
  return platform;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ platform: string }> }
) {
  const { platform: raw } = await params;
  const qs = req.nextUrl.searchParams;
  const providerError = qs.get('error') || qs.get('error_description');
  if (providerError) {
    return NextResponse.redirect(oauthErrorRedirect(raw, providerError));
  }

  try {
    const platform = await runCallback(raw, callbackParams(qs));
    return NextResponse.redirect(oauthSuccessRedirect(platform));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Błąd OAuth';
    logger.error('[social/callback GET]', error);
    return NextResponse.redirect(oauthErrorRedirect(raw, message));
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ platform: string }> }
) {
  try {
    const user = await getAuthUser(req);
    const { platform: raw } = await params;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const platform = await runCallback(raw, callbackParams(body), user.id);
    return NextResponse.json({ success: true, platform });
  } catch (error: unknown) {
    logger.error('[social/callback POST]', error);
    return jsonError(error);
  }
}
