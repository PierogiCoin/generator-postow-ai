import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, jsonError } from '@/lib/api-utils';
import { supabase } from '@server/supabase';
import { FacebookPublisher, InstagramPublisher } from '@server/socialPublishing';
import logger from '@server/logger';

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    const connectionId = req.nextUrl.searchParams.get('connectionId')?.trim();
    const platformPostId = req.nextUrl.searchParams.get('platformPostId')?.trim();

    if (!connectionId || !platformPostId) {
      return NextResponse.json(
        { error: 'Wymagane connectionId i platformPostId' },
        { status: 400 }
      );
    }

    const { data: connection, error } = await supabase
      .from('social_connections')
      .select('id, platform, access_token, user_id, is_active')
      .eq('id', connectionId)
      .eq('user_id', user.id)
      .eq('is_active', true)
      .maybeSingle();

    if (error || !connection) {
      return NextResponse.json({ error: 'Nie znaleziono połączenia' }, { status: 404 });
    }

    const platform = String(connection.platform).toLowerCase();
    let comments: Array<{ id: string; message: string; authorName: string; createdAt: string }> = [];

    if (platform === 'facebook') {
      const fb = new FacebookPublisher(connection.access_token);
      comments = await fb.getComments(platformPostId, connection.access_token);
    } else if (platform === 'instagram') {
      const ig = new InstagramPublisher(connection.access_token);
      comments = await ig.getComments(platformPostId);
    }

    return NextResponse.json({ comments });
  } catch (error: unknown) {
    logger.error('[social/comments]', error);
    return jsonError(error);
  }
}
