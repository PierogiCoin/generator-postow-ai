/** Publiczny kształt połączenia social — bez access/refresh tokenów. */

export type PublicSocialConnection = {
  id: string;
  userId: string;
  platform: string;
  accountId: string;
  accountName: string;
  accountHandle?: string;
  profileImageUrl?: string;
  isActive: boolean;
  connectedAt?: string;
  lastSyncAt?: string | null;
  expiresAt?: string | null;
};

type ConnectionRow = Record<string, unknown>;

function str(row: ConnectionRow, camel: string, snake: string): string {
  const v = row[camel] ?? row[snake];
  return typeof v === 'string' ? v : '';
}

export function toPublicConnection(row: ConnectionRow): PublicSocialConnection {
  return {
    id: str(row, 'id', 'id'),
    userId: str(row, 'userId', 'user_id'),
    platform: str(row, 'platform', 'platform'),
    accountId: str(row, 'accountId', 'account_id'),
    accountName: str(row, 'accountName', 'account_name'),
    accountHandle: str(row, 'accountHandle', 'account_handle') || undefined,
    profileImageUrl: str(row, 'profileImageUrl', 'profile_image_url') || undefined,
    isActive: row.isActive === true || row.is_active === true,
    connectedAt: str(row, 'connectedAt', 'created_at') || str(row, 'connectedAt', 'connected_at') || undefined,
    lastSyncAt: (row.lastSyncAt as string | null | undefined) ?? (row.last_sync_at as string | null | undefined) ?? null,
    expiresAt: (row.expiresAt as string | null | undefined) ?? (row.expires_at as string | null | undefined) ?? null,
  };
}

export type PublicSocialPost = {
  id: string;
  content: string;
  url: string;
  publishedAt: string;
  mediaUrl?: string;
  mediaUrls?: string[];
  platform?: string;
  connectionId?: string;
  platformPostId?: string;
  likes?: number;
  comments?: number;
  shares?: number;
  views?: number;
  reach?: number;
  impressions?: number;
  metrics?: {
    likes?: number;
    comments?: number;
    shares?: number;
    views?: number;
    reach?: number;
    impressions?: number;
  };
};

export function toPublicSocialPost(row: ConnectionRow): PublicSocialPost {
  const metrics = (row.metrics && typeof row.metrics === 'object' ? row.metrics : {}) as Record<
    string,
    number | undefined
  >;
  const mediaUrl = str(row, 'mediaUrl', 'media_url') || undefined;
  const mediaUrls = Array.isArray(row.media_urls)
    ? (row.media_urls as unknown[]).filter((u): u is string => typeof u === 'string')
    : mediaUrl
      ? [mediaUrl]
      : undefined;

  return {
    id: str(row, 'id', 'id'),
    content: str(row, 'content', 'content'),
    url: str(row, 'url', 'url'),
    publishedAt: str(row, 'publishedAt', 'published_at'),
    mediaUrl,
    mediaUrls,
    platform: str(row, 'platform', 'platform') || undefined,
    connectionId: str(row, 'connectionId', 'connection_id') || undefined,
    platformPostId: str(row, 'platformPostId', 'platform_post_id') || undefined,
    likes: metrics.likes,
    comments: metrics.comments,
    shares: metrics.shares,
    views: metrics.views,
    reach: metrics.reach,
    impressions: metrics.impressions,
    metrics,
  };
}
