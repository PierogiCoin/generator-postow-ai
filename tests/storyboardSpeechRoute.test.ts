import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { CREDIT_COSTS } from '@/shared/config/creditCosts';
import { SCENE_SPEECH_MAX_CHARS } from '@/shared/storyboardSpeech';

const mocks = vi.hoisted(() => ({ generate: vi.fn(), configured: vi.fn(), credits: vi.fn(), deduct: vi.fn() }));
vi.mock('@/lib/idempotentPost', () => ({ withIdempotentPost: (handler: unknown) => handler }));
vi.mock('@/lib/api-utils', () => ({ withCredits: mocks.credits }));
vi.mock('@server/lib/googleVertex', () => ({ isVertexConfigured: mocks.configured, generateVertexContent: mocks.generate }));
import { POST } from '@/app/api/generate-speech/route';

const text = 'Zażółć gęślą jaźń.';
const cost = CREDIT_COSTS.generateSpeech;
const audio = { data: 'AAA=', mimeType: 'audio/L16;codec=pcm;rate=24000' };
function request(script = text, acceptedCost = Number(cost)) {
  return new NextRequest('http://localhost/api/generate-speech', { method: 'POST', body: JSON.stringify({ text: script, acceptedCost }) });
}
function result(inlineData: typeof audio, finishReason = 'STOP') {
  return { candidates: [{ finishReason, content: { parts: [{ inlineData }] } }] };
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.configured.mockReturnValue(true);
  mocks.credits.mockResolvedValue({ deduct: mocks.deduct });
  mocks.deduct.mockResolvedValue(90);
  mocks.generate.mockResolvedValue(result(audio));
});

describe('Polish storyboard narration', () => {
  it('sends Polish voice settings and returns validated PCM with the settled balance', async () => {
    const res = await POST(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ audioBase64: audio.data, creditsRemaining: 90 });
    expect(mocks.generate).toHaveBeenCalledWith('gemini-2.5-flash-tts', expect.stringContaining(text), {
      responseModalities: ['AUDIO'], speechConfig: { languageCode: 'pl-PL', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
    }, expect.any(Number));
    expect(mocks.deduct).toHaveBeenCalledWith('/api/generate-speech', 'POST', cost, expect.objectContaining({ provider: 'vertex' }));
  });
  it.each([[' ', cost], ['a'.repeat(SCENE_SPEECH_MAX_CHARS + 1), cost], [text, 0]] as const)('rejects invalid input or cost', async (script, price) => {
    expect((await POST(request(script, price))).status).toBe(400);
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it.each([401, 402])('respects billing gate %s', async status => {
    mocks.credits.mockResolvedValue({ error: NextResponse.json({}, { status }) });
    expect((await POST(request())).status).toBe(status);
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it.each([
    result(audio, 'MAX_TOKENS'), result({ ...audio, data: '' }), result({ ...audio, data: 'AA==' }),
    result({ ...audio, data: '!!!=' }), result({ ...audio, mimeType: 'audio/mpeg' }),
    result({ ...audio, mimeType: 'audio/L16;rate=44100' }), { candidates: [] },
  ])('does not charge for incomplete or unsupported audio', async response => {
    mocks.generate.mockResolvedValue(response);
    expect((await POST(request())).status).toBe(502);
    expect(mocks.deduct).not.toHaveBeenCalled();
  });
});
