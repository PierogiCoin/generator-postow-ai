import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, jsonError } from '@/lib/api-utils';
import { buildSocialAuthUrl, parseSocialPlatform } from '@server/lib/socialAuthUrl';
import logger from '@server/logger';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ platform: string }> }
) {
  try {
    const user = await getAuthUser(req);
    const { platform: raw } = await params;
    const platform = parseSocialPlatform(raw);
    if (!platform) {
      return NextResponse.json({ error: 'Nieznana platforma' }, { status: 400 });
    }

    const authUrl = await buildSocialAuthUrl(platform, user.id);
    return NextResponse.json({ authUrl });
  } catch (error: unknown) {
    logger.error('[social/auth]', error);
    return jsonError(error);
  }
}
