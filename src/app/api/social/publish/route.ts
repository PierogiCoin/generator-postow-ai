import { NextRequest, NextResponse } from 'next/server';
import { jsonError, withCredits } from '@/lib/api-utils';
import { supabase } from '@server/supabase';
import { publishToConnection } from '@server/lib/publishToConnection';
import { formatPublishCaption, normalizeCtaUrl } from '@server/lib/publishCaption';
import { validatePublishBody } from '@server/lib/socialPublishGuards';
import logger from '@server/logger';

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const creditCheck = await withCredits(req, 'publishPost');
    if ('error' in creditCheck) return creditCheck.error;

    const { user, deduct } = creditCheck;
    const parsed = validatePublishBody(await req.json());
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error, message: parsed.error }, { status: parsed.status });
    }

    const body = parsed.data;
    const { data: connection, error } = await supabase
      .from('social_connections')
      .select('id, platform, access_token, refresh_token, account_id, account_name, is_active, user_id')
      .eq('id', body.connectionId)
      .eq('user_id', user.id)
      .eq('is_active', true)
      .maybeSingle();

    if (error || !connection) {
      return NextResponse.json(
        { error: 'Nie znaleziono aktywnego połączenia.', message: 'Nie znaleziono aktywnego połączenia.' },
        { status: 404 }
      );
    }

    const caption = formatPublishCaption({
      postText: body.postText,
      hashtags: body.hashtags,
      callToAction: body.callToAction,
      ctaUrl: normalizeCtaUrl(body.ctaUrl),
    });

    const result = await publishToConnection(
      {
        id: connection.id,
        platform: connection.platform,
        access_token: connection.access_token,
        refresh_token: connection.refresh_token,
        account_id: connection.account_id,
        account_name: connection.account_name,
      },
      {
        caption,
        imageUrl: body.imageUrl,
        mediaUrls: body.mediaUrls,
        videoUrl: body.videoUrl,
        linkUrl: normalizeCtaUrl(body.ctaUrl),
        publishFormat: body.publishFormat,
      }
    );

    const remaining = await deduct(req.nextUrl.pathname, req.method);

    return NextResponse.json({
      success: true,
      id: result.id,
      url: result.url,
      creditsRemaining: remaining,
    });
  } catch (error: unknown) {
    logger.error('[social/publish]', error);
    return jsonError(error);
  }
}
