import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, jsonError } from '@/lib/api-utils';
import { supabase } from '@server/supabase';
import { toPublicSocialPost } from '@server/lib/socialPublic';
import { syncUserSocialPosts } from '@server/socialSync';
import logger from '@server/logger';

export const maxDuration = 120;

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);

    if (user.id === 'guest_user_demo') {
      return NextResponse.json({ posts: [] });
    }

    try {
      await syncUserSocialPosts(user.id);
    } catch (syncErr) {
      logger.warn('[social/aggregate-history] sync failed, returning stored posts', syncErr);
    }

    const { data: posts, error } = await supabase
      .from('social_posts')
      .select('*')
      .eq('user_id', user.id)
      .order('published_at', { ascending: false })
      .limit(200);

    if (error) {
      return NextResponse.json({ posts: [] });
    }

    return NextResponse.json({
      posts: (posts || []).map((row) => toPublicSocialPost(row as Record<string, unknown>)),
    });
  } catch (error: unknown) {
    logger.error('[social/aggregate-history]', error);
    return NextResponse.json({ posts: [] });
  }
}
