import { supabase } from './supabase';
import {
    FacebookPublisher,
    InstagramPublisher,
    LinkedInPublisher,
    TwitterPublisher,
    TikTokPublisher
} from './socialPublishing';
import logger from './logger';

const twitterConfig = {
    appKey: process.env.TWITTER_APP_KEY || '',
    appSecret: process.env.TWITTER_APP_SECRET || '',
};

const tiktokConfig = {
    clientKey: process.env.TIKTOK_CLIENT_KEY || '',
    clientSecret: process.env.TIKTOK_CLIENT_SECRET || '',
    redirectUri: process.env.TIKTOK_REDIRECT_URI || '',
};

type ConnectionRow = {
    id: string;
    platform: string;
    access_token: string;
    refresh_token?: string | null;
    account_id: string;
};

type PlatformPost = {
    id: string | number;
    content?: string;
    title?: string;
    publishedAt?: string | Date;
    url?: string;
    mediaUrl?: string;
    likes?: number;
    comments?: number;
    shares?: number;
    reach?: number;
    impressions?: number;
    views?: number;
};

export async function syncAllActiveConnections() {
    try {
        const { data: users, error } = await supabase
            .from('social_connections')
            .select('user_id')
            .eq('is_active', true);

        if (error) throw error;
        if (!users || users.length === 0) return;

        const uniqueUserIds = [...new Set(users.map((u: { user_id: string }) => u.user_id))];
        logger.info(`[AutoSync] Synchronizuję ${uniqueUserIds.length} użytkowników...`);

        for (const uid of uniqueUserIds) {
            try {
                const result = await syncUserSocialPosts(uid);
                if (result.errors.length > 0) {
                    logger.warn(`[AutoSync] Błędy dla użytkownika ${uid}:`, result.errors);
                } else {
                    logger.info(`[AutoSync] Zsynchronizowano ${result.synced} postów dla ${uid}`);
                }
            } catch (e: unknown) {
                logger.error(`[AutoSync] Błąd dla użytkownika ${uid}:`, e);
            }
        }
    } catch (error: unknown) {
        logger.error('[AutoSync] Błąd podczas pobierania aktywnych połączeń:', error);
    }
}

async function fetchPlatformPosts(conn: ConnectionRow): Promise<PlatformPost[]> {
    switch (conn.platform) {
        case 'facebook': {
            const fb = new FacebookPublisher(conn.access_token);
            return fb.getPosts(conn.account_id, conn.access_token);
        }
        case 'instagram': {
            const ig = new InstagramPublisher(conn.access_token);
            return ig.getPosts(conn.account_id);
        }
        case 'linkedin': {
            const li = new LinkedInPublisher({
                clientId: process.env.LINKEDIN_CLIENT_ID || '',
                clientSecret: process.env.LINKEDIN_CLIENT_SECRET || '',
                redirectUri: process.env.LINKEDIN_REDIRECT_URI || '',
            });
            return li.getPosts(conn.access_token, conn.account_id);
        }
        case 'twitter': {
            const tw = new TwitterPublisher(
                twitterConfig.appKey,
                twitterConfig.appSecret,
                conn.access_token,
                conn.refresh_token || ''
            );
            return tw.getPosts(conn.account_id);
        }
        case 'tiktok': {
            const tt = new TikTokPublisher(tiktokConfig);
            return tt.getPosts(conn.access_token);
        }
        default:
            return [];
    }
}

export async function syncOneConnection(
    userId: string,
    conn: ConnectionRow
): Promise<{ synced: number }> {
    const posts = await fetchPlatformPosts(conn);

    if (posts.length > 0) {
        const dbPosts = posts.map((p) => ({
            user_id: userId,
            connection_id: conn.id,
            platform_post_id: p.id.toString(),
            content: p.content || p.title || '',
            published_at: p.publishedAt,
            url: p.url,
            media_url: p.mediaUrl,
            platform: conn.platform,
            metrics: {
                likes: p.likes || 0,
                comments: p.comments || 0,
                shares: p.shares || 0,
                reach: p.reach || 0,
                impressions: p.impressions || 0,
                views: p.views || 0,
            },
            last_synced_at: new Date().toISOString(),
        }));

        const { error: upsertError } = await supabase
            .from('social_posts')
            .upsert(dbPosts, { onConflict: 'connection_id,platform_post_id' });

        if (upsertError) {
            throw upsertError;
        }
    }

    await supabase
        .from('social_connections')
        .update({ last_sync_at: new Date().toISOString() })
        .eq('id', conn.id);

    return { synced: posts.length };
}

export async function syncUserSocialPosts(userId: string) {
    try {
        const { data: connections, error } = await supabase
            .from('social_connections')
            .select('*')
            .eq('user_id', userId)
            .eq('is_active', true);

        if (error) throw error;
        if (!connections || connections.length === 0) return { synced: 0, errors: [] as string[] };

        let totalSynced = 0;
        const errors: string[] = [];

        for (const conn of connections) {
            try {
                const result = await syncOneConnection(userId, conn);
                totalSynced += result.synced;
            } catch (e: unknown) {
                const errMsg = e instanceof Error ? e.message : String(e);
                logger.error(`Sync error for connection ${conn.id} (${conn.platform}):`, e);
                errors.push(`${conn.platform}: ${errMsg}`);

                const isAuthError =
                    (e as { response?: { status?: number } }).response?.status === 401 ||
                    (e as { response?: { status?: number } }).response?.status === 403 ||
                    /token.*expired|invalid.*token|OAuthException|access.*denied/i.test(errMsg);

                if (isAuthError) {
                    await supabase
                        .from('social_connections')
                        .update({
                            is_active: false,
                            metadata: { expired_at: new Date().toISOString(), error: errMsg },
                        })
                        .eq('id', conn.id);
                    logger.warn(`[Sync] Token wygasł dla ${conn.platform} (${conn.id}) – oznaczono jako nieaktywne`);
                }
            }
        }

        return { synced: totalSynced, errors };
    } catch (error: unknown) {
        logger.error('Sync process failed:', error);
        throw error;
    }
}
