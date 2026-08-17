import { describe, expect, it } from 'vitest';
import { toPublicConnection, toPublicSocialPost } from '../server/lib/socialPublic';

describe('toPublicConnection', () => {
  it('mapuje snake_case i nie kopiuje tokenów', () => {
    const pub = toPublicConnection({
      id: 'c1',
      user_id: 'u1',
      platform: 'instagram',
      account_id: 'ig-1',
      account_name: 'Studio',
      access_token: 'SECRET',
      refresh_token: 'SECRET2',
      is_active: true,
    });
    expect(pub).toMatchObject({
      id: 'c1',
      userId: 'u1',
      platform: 'instagram',
      accountName: 'Studio',
      isActive: true,
    });
    expect(JSON.stringify(pub)).not.toContain('SECRET');
  });
});

describe('toPublicSocialPost', () => {
  it('wypłaszcza metrics', () => {
    const post = toPublicSocialPost({
      id: 'p1',
      content: 'hello',
      url: 'https://x.com/1',
      published_at: '2026-01-01T00:00:00Z',
      metrics: { likes: 3, comments: 1 },
    });
    expect(post.likes).toBe(3);
    expect(post.comments).toBe(1);
    expect(post.publishedAt).toBe('2026-01-01T00:00:00Z');
  });
});
