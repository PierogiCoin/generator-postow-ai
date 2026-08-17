import { describe, it, expect } from 'vitest';
import { generatePromptCacheKey, isCacheBypassRequested } from '../src/lib/promptCache';

describe('promptCache', () => {
  it('generates consistent deterministic hash for identical prompt params', () => {
    const paramsA = {
      model: 'gemini-2.5-flash',
      contents: 'Generate a lunch special post for restaurant',
      systemInstruction: 'You are a social media copywriter.',
      config: { temperature: 0.7 },
      userId: 'user-123',
    };

    const paramsB = {
      model: 'gemini-2.5-flash',
      contents: '  Generate a lunch special post for restaurant  ',
      systemInstruction: ' You are a social media copywriter. ',
      config: { temperature: 0.7 },
      userId: 'user-123',
    };

    const keyA = generatePromptCacheKey(paramsA);
    const keyB = generatePromptCacheKey(paramsB);

    expect(keyA).toBe(keyB);
    expect(keyA).toContain('aicp:prompt_cache:global:');
  });

  it('generates different hash when prompt or model differs', () => {
    const key1 = generatePromptCacheKey({
      model: 'gemini-2.5-flash',
      contents: 'Topic 1',
    });

    const key2 = generatePromptCacheKey({
      model: 'gemini-2.5-flash',
      contents: 'Topic 2',
    });

    const key3 = generatePromptCacheKey({
      model: 'gemini-flash-latest',
      contents: 'Topic 1',
    });

    expect(key1).not.toBe(key2);
    expect(key1).not.toBe(key3);
  });

  it('correctly handles user-scoped cache keys', () => {
    const keyUser1 = generatePromptCacheKey({
      model: 'gemini-2.5-flash',
      contents: 'Topic',
      userId: 'user-1',
      scope: 'user',
    });

    const keyUser2 = generatePromptCacheKey({
      model: 'gemini-2.5-flash',
      contents: 'Topic',
      userId: 'user-2',
      scope: 'user',
    });

    expect(keyUser1).toContain('aicp:prompt_cache:user:');
    expect(keyUser1).not.toBe(keyUser2);
  });

  it('detects cache bypass from headers or body', () => {
    const headersEmpty = new Headers();
    expect(isCacheBypassRequested(headersEmpty)).toBe(false);

    const headersBypass = new Headers({ 'x-no-cache': 'true' });
    expect(isCacheBypassRequested(headersBypass)).toBe(true);

    const headersControl = new Headers({ 'cache-control': 'no-cache' });
    expect(isCacheBypassRequested(headersControl)).toBe(true);

    expect(isCacheBypassRequested(headersEmpty, { noCache: true })).toBe(true);
    expect(isCacheBypassRequested(headersEmpty, { forceRefresh: true })).toBe(true);
  });
});
