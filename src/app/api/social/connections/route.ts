import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, jsonError } from '@/lib/api-utils';
import { supabase } from '@server/supabase';
import { toPublicConnection } from '@server/lib/socialPublic';
import logger from '@server/logger';

const PUBLIC_COLUMNS =
  'id, user_id, platform, account_id, account_name, account_handle, profile_image_url, is_active, created_at, last_sync_at, expires_at';

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);

    if (user.id === 'guest_user_demo') {
      return NextResponse.json({ connections: [] });
    }

    const { data, error } = await supabase
      .from('social_connections')
      .select(PUBLIC_COLUMNS)
      .eq('user_id', user.id)
      .eq('is_active', true);

    if (error) {
      return NextResponse.json({ connections: [] });
    }
    return NextResponse.json({
      connections: (data || []).map((row) => toPublicConnection(row as Record<string, unknown>)),
    });
  } catch (error: unknown) {
    logger.error('[social/connections]', error);
    return NextResponse.json({ connections: [] });
  }
}
