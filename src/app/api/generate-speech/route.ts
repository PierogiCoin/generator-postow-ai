import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withCredits } from '@/lib/api-utils';
import { withIdempotentPost } from '@/lib/idempotentPost';
import { CREDIT_COSTS } from '@/shared/config/creditCosts';
import { GENERATION_SERVER_MS } from '@/shared/config/generationDeadlines';
import { SCENE_SPEECH_MAX_CHARS } from '@/shared/storyboardSpeech';
import { generateVertexContent, isVertexConfigured } from '@server/lib/googleVertex';

export const maxDuration = 75;
const cost = CREDIT_COSTS.generateSpeech;
const model = 'gemini-2.5-flash-tts';
const schema = z.object({ text: z.string().trim().min(1).max(SCENE_SPEECH_MAX_CHARS), acceptedCost: z.literal(cost) });

function validPcm(mime: string, data: string) {
  const [format, ...parameters] = mime.toLowerCase().replace(/\s/g, '').split(';');
  if (!['audio/l16', 'audio/pcm'].includes(format) || !parameters.includes('rate=24000') ||
      parameters.some(p => !['codec=pcm', 'rate=24000', 'channels=1'].includes(p))) return false;
  if (!data.length || data.length > 3_840_000 || data.length % 4 !== 0) return false;
  const bytes = Buffer.from(data, 'base64');
  return bytes.length > 0 && bytes.length % 2 === 0 && bytes.toString('base64') === data;
}

export const POST = withIdempotentPost(async (req: NextRequest) => {
  const input = schema.safeParse(await req.json().catch(() => null));
  if (!input.success) return NextResponse.json({ message: `Podaj tekst sceny (1–${SCENE_SPEECH_MAX_CHARS} znaków) i zaakceptuj koszt nagrania.` }, { status: 400 });
  if (!isVertexConfigured()) return NextResponse.json({ message: 'Synteza głosu Vertex nie jest skonfigurowana.' }, { status: 503 });
  const credits = await withCredits(req, 'generateSpeech', cost);
  if ('error' in credits) return credits.error;
  let audioBase64: string;
  try {
    const response = await generateVertexContent(model, `Przeczytaj po polsku naturalnym głosem lektorskim dokładnie poniższy tekst:\n\n${input.data.text}`, {
      responseModalities: ['AUDIO'],
      speechConfig: { languageCode: 'pl-PL', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
    }, GENERATION_SERVER_MS.speech);
    const candidate = response.candidates?.[0];
    const audio = candidate?.content?.parts?.filter(part => !part.thought && part.inlineData).map(part => part.inlineData!);
    const recording = audio?.[0];
    if (candidate?.finishReason !== 'STOP' || audio?.length !== 1 || !recording?.data ||
        !validPcm(recording.mimeType ?? '', recording.data)) throw new Error('Incomplete speech');
    audioBase64 = recording.data;
  } catch {
    return NextResponse.json({ message: 'Nie udało się uzyskać kompletnego nagrania lektora. Spróbuj ponownie.' }, { status: 502 });
  }
  const creditsRemaining = await credits.deduct(req.nextUrl.pathname, req.method, cost, { operation: 'generate-speech', provider: 'vertex', model });
  return NextResponse.json({ audioBase64, creditsRemaining });
}, undefined, { accountRequired: true });
