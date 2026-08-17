import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockGetUser = vi.fn();
const mockCheckCredits = vi.fn();
const mockDeductCredits = vi.fn();
const mockAssertVideoCap = vi.fn();

vi.mock('@server/supabase', () => ({
  supabase: {
    auth: {
      getUser: (...args: unknown[]) => mockGetUser(...args),
    },
  },
}));

vi.mock('@server/stripe', () => ({
  checkCredits: (...args: unknown[]) => mockCheckCredits(...args),
  deductCredits: (...args: unknown[]) => mockDeductCredits(...args),
  PRICING: {
    costs: {
      generatePost: 10,
      generateImage: 50,
      generateVideo: 200,
    },
  },
}));

vi.mock('@/lib/videoCap', () => ({
  assertVideoCap: (...args: unknown[]) => mockAssertVideoCap(...args),
}));

import { withCredits, getAuthUser } from '../src/lib/api-utils';

describe('withCredits & getAuthUser Next.js API utils', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAssertVideoCap.mockResolvedValue({ ok: true });
  });

  it('rzuca 401, gdy brak tokenu Bearer', async () => {
    const req = new NextRequest('http://localhost:3000/api/generate');
    await expect(getAuthUser(req)).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rzuca 403, gdy x-user-id nie zgadza się z tokenem', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'real-id' } }, error: null });
    const req = new NextRequest('http://localhost:3000/api/generate', {
      headers: {
        authorization: 'Bearer valid-token',
        'x-user-id': 'fake-id',
      },
    });
    await expect(getAuthUser(req)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('zwraca 402, gdy użytkownik nie ma wystarczająco kredytów', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    mockCheckCredits.mockResolvedValue({ hasEnough: false, currentCredits: 5, plan: 'free' });

    const req = new NextRequest('http://localhost:3000/api/generate', {
      headers: { authorization: 'Bearer valid-token' },
    });

    const result = await withCredits(req, 'generatePost');
    expect('error' in result).toBe(true);
    if ('error' in result && result.error) {
      expect(result.error.status).toBe(402);
      const json = await result.error.json();
      expect(json.error).toBe('insufficient_credits');
    }
  });

  it('zwraca user i deduct, gdy kredyty są wystarczające', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    mockCheckCredits.mockResolvedValue({ hasEnough: true, currentCredits: 100, plan: 'pro' });
    mockDeductCredits.mockResolvedValue({ remainingCredits: 90 });

    const req = new NextRequest('http://localhost:3000/api/generate', {
      headers: { authorization: 'Bearer valid-token' },
    });

    const result = await withCredits(req, 'generatePost');
    expect('user' in result).toBe(true);
    if ('user' in result) {
      expect(result.user.id).toBe('user-1');
      expect(result.cost).toBe(10);

      const remaining = await result.deduct('/api/generate', 'POST');
      expect(remaining).toBe(90);
      expect(mockDeductCredits).toHaveBeenCalledWith('user-1', 10, 'generatePost', {
        path: '/api/generate',
        method: 'POST',
      });
    }
  });
});
