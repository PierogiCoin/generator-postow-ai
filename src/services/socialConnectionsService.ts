import { getSupabase } from './supabaseClient';
import { getApiBaseUrl, getApiAuthHeaders } from './apiClient';
import type { SocialConnection, SocialPost, SocialPlatform } from '../types/socialPublishing';

function asConnection(row: Record<string, unknown>): SocialConnection {
  return {
    id: String(row.id ?? ''),
    userId: String(row.userId ?? ''),
    platform: String(row.platform ?? '') as SocialPlatform,
    accountId: String(row.accountId ?? ''),
    accountName: String(row.accountName ?? ''),
    accountHandle: typeof row.accountHandle === 'string' ? row.accountHandle : undefined,
    profileImageUrl: typeof row.profileImageUrl === 'string' ? row.profileImageUrl : undefined,
    isActive: row.isActive === true,
    connectedAt: row.connectedAt ? new Date(String(row.connectedAt)) : new Date(),
    lastSyncAt: row.lastSyncAt ? new Date(String(row.lastSyncAt)) : undefined,
    expiresAt: row.expiresAt ? new Date(String(row.expiresAt)) : undefined,
  };
}

function asPost(row: Record<string, unknown>): SocialPost {
  return {
    id: String(row.id ?? ''),
    platformPostId: String(row.platformPostId ?? row.id ?? ''),
    content: String(row.content ?? ''),
    publishedAt: (row.publishedAt as string) || new Date().toISOString(),
    url: typeof row.url === 'string' ? row.url : undefined,
    platform: typeof row.platform === 'string' ? row.platform : undefined,
    connectionId: typeof row.connectionId === 'string' ? row.connectionId : undefined,
    mediaUrl: typeof row.mediaUrl === 'string' ? row.mediaUrl : undefined,
    mediaUrls: Array.isArray(row.mediaUrls)
      ? row.mediaUrls.filter((u): u is string => typeof u === 'string')
      : undefined,
    metrics: (row.metrics as SocialPost['metrics']) || {
      likes: typeof row.likes === 'number' ? row.likes : undefined,
      comments: typeof row.comments === 'number' ? row.comments : undefined,
      shares: typeof row.shares === 'number' ? row.shares : undefined,
      views: typeof row.views === 'number' ? row.views : undefined,
      reach: typeof row.reach === 'number' ? row.reach : undefined,
    },
  };
}

export const socialConnectionsService = {
    async getConnections(userId: string): Promise<SocialConnection[]> {
        const headers = await getApiAuthHeaders(userId);
        const response = await fetch(`${getApiBaseUrl()}/api/social/connections`, {
            headers,
            credentials: 'include',
        });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error((err as { error?: string }).error || 'Nie udało się pobrać połączonych kont');
        }
        const data = (await response.json()) as { connections?: Record<string, unknown>[] };
        return (data.connections || []).map(asConnection);
    },

    async disconnectConnection(connectionId: string, userId: string): Promise<void> {
        const { error } = await getSupabase()
            .from('social_connections')
            .update({ is_active: false })
            .eq('id', connectionId)
            .eq('user_id', userId);

        if (error) throw error;
    },

    async getAuthUrl(platform: SocialPlatform, userId: string): Promise<string> {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        try {
            const headers = await getApiAuthHeaders(userId);
            const response = await fetch(`${getApiBaseUrl()}/api/social/auth/${platform}`, {
                headers,
                signal: controller.signal,
            });
            if (!response.ok) throw new Error(`Failed to get auth URL: ${response.statusText}`);
            const data = await response.json();
            return data.authUrl;
        } catch (err) {
            if (err instanceof Error && err.name === 'AbortError')
                throw new Error('Przekroczono czas łączenia z platformą (15s).');
            throw err;
        } finally {
            clearTimeout(timeout);
        }
    },

    async getAggregateHistory(userId: string): Promise<SocialPost[]> {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        try {
            const headers = await getApiAuthHeaders(userId);
            const response = await fetch(`${getApiBaseUrl()}/api/social/aggregate-history`, {
                headers,
                signal: controller.signal,
            });
            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.error || `Failed to fetch aggregate history: ${response.statusText}`);
            }
            const data = await response.json();
            return Array.isArray(data.posts) ? data.posts.map((p: Record<string, unknown>) => asPost(p)) : [];
        } catch (err) {
            if (err instanceof Error && err.name === 'AbortError')
                throw new Error('Przekroczono czas pobierania historii (15s).');
            throw err;
        } finally {
            clearTimeout(timeout);
        }
    }
};
