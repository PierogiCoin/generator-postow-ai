import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, jsonError } from '@/lib/api-utils';
import { supabase } from '@server/supabase';
import { toPublicSocialPost } from '@server/lib/socialPublic';
import { syncOneConnection } from '@server/socialSync';
import logger from '@server/logger';

export const maxDuration = 120;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ connectionId: string }> }
) {
  try {
    const user = await getAuthUser(req);
    const { connectionId } = await params;

    const { data: connection, error } = await supabase
      .from('social_connections')
      .select('*')
      .eq('id', connectionId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (error || !connection) {
      return NextResponse.json({ error: 'Nie znaleziono połączenia' }, { status: 404 });
    }

    try {
      await syncOneConnection(user.id, connection);
    } catch (syncErr) {
      logger.warn('[social/history] sync failed, returning stored posts', syncErr);
    }

    const { data: posts, error: postsError } = await supabase
      .from('social_posts')
      .select('*')
      .eq('connection_id', connectionId)
      .eq('user_id', user.id)
      .order('published_at', { ascending: false })
      .limit(100);

    if (postsError) throw postsError;

    return NextResponse.json({
      posts: (posts || []).map((row) => toPublicSocialPost(row as Record<string, unknown>)),
    });
  } catch (error: unknown) {
    logger.error('[social/history]', error);
    return jsonError(error);
  }
}
