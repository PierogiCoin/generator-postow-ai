import {
  LinkedInPublisher,
  TwitterPublisher,
  FacebookPublisher,
  TikTokPublisher,
  YouTubePublisher,
  ThreadsPublisher,
} from '../socialPublishing';
import {
  linkedInConfig,
  twitterConfig,
  facebookConfig,
  tiktokConfig,
  youtubeConfig,
  threadsConfig,
} from '../config/social';
import { signOAuthState } from './oauthState';
import { persistTwitterOAuthSecret } from './twitterOAuthStore';
import { resolveOAuthCallbackUrl } from './publicUrl';
import { normalizeSocialPlatform } from './socialPublishGuards';

export const SOCIAL_OAUTH_PLATFORMS = [
  'linkedin',
  'facebook',
  'instagram',
  'twitter',
  'tiktok',
  'youtube',
  'threads',
] as const;

export type SocialOAuthPlatform = (typeof SOCIAL_OAUTH_PLATFORMS)[number];

export function parseSocialPlatform(raw: string | undefined): SocialOAuthPlatform | null {
  const p = normalizeSocialPlatform(raw);
  if ((SOCIAL_OAUTH_PLATFORMS as readonly string[]).includes(p)) {
    return p as SocialOAuthPlatform;
  }
  return null;
}

function requireEnv(value: string, name: string): string {
  if (!value) {
    throw new Error(`Brak ${name} w konfiguracji serwera.`);
  }
  return value;
}

export async function buildSocialAuthUrl(platform: SocialOAuthPlatform, userId: string): Promise<string> {
  const state = signOAuthState(userId);

  switch (platform) {
    case 'linkedin': {
      requireEnv(linkedInConfig.clientId, 'LINKEDIN_CLIENT_ID');
      return new LinkedInPublisher(linkedInConfig).getAuthUrl(state);
    }
    case 'facebook': {
      requireEnv(facebookConfig.appId, 'FACEBOOK_APP_ID');
      return FacebookPublisher.getAuthUrl(facebookConfig.appId, facebookConfig.redirectUri, state, false);
    }
    case 'instagram': {
      requireEnv(facebookConfig.appId, 'FACEBOOK_APP_ID');
      return FacebookPublisher.getAuthUrl(
        facebookConfig.appId,
        resolveOAuthCallbackUrl('instagram'),
        state,
        true
      );
    }
    case 'twitter': {
      requireEnv(twitterConfig.appKey, 'TWITTER_APP_KEY');
      const { url, oauthToken, oauthTokenSecret } = await TwitterPublisher.getAuthUrl(
        twitterConfig.appKey,
        twitterConfig.appSecret,
        twitterConfig.callbackUrl
      );
      await persistTwitterOAuthSecret(oauthToken, oauthTokenSecret, userId);
      return url;
    }
    case 'tiktok': {
      requireEnv(tiktokConfig.clientKey, 'TIKTOK_CLIENT_KEY');
      return TikTokPublisher.getAuthUrl(tiktokConfig.clientKey, tiktokConfig.redirectUri, state);
    }
    case 'youtube': {
      requireEnv(youtubeConfig.clientId, 'YOUTUBE_CLIENT_ID');
      return YouTubePublisher.getAuthUrl(youtubeConfig.clientId, youtubeConfig.redirectUri, state);
    }
    case 'threads': {
      requireEnv(threadsConfig.appId, 'THREADS_APP_ID');
      return ThreadsPublisher.getAuthUrl(threadsConfig.appId, threadsConfig.redirectUri, state);
    }
    default:
      throw new Error(`Nieznana platforma: ${platform}`);
  }
}
