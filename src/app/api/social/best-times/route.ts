import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, jsonError } from '@/lib/api-utils';
import { fetchPublishingHeatmap } from '@server/lib/schedulingAnalytics';
import logger from '@server/logger';

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    const tz =
      req.headers.get('x-timezone') ||
      req.nextUrl.searchParams.get('timezone') ||
      'UTC';
    const limitRaw = Number(req.nextUrl.searchParams.get('limit') || '400');
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 50), 500) : 400;

    const result = await fetchPublishingHeatmap(user.id, tz, limit);
    return NextResponse.json(result);
  } catch (error: unknown) {
    logger.error('[social/best-times]', error);
    return jsonError(error);
  }
}
