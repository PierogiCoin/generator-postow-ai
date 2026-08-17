import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/api-utils';
import { AppError } from '@server/middleware/errorHandler';
import { checkCredits, deductCredits, PRICING } from '@server/stripe';
import { runTextGeneration } from '@server/routes/generation/helpers';
import { getTemplatesByPlatform } from '@server/contentTemplates';
import { COST_ESTIMATES } from '@server/costTracking';
import { buildAntiSlopBlock } from '@server/prompts/plAntiSlop';
import logger, { logCost } from '@server/logger';

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    const body = await req.json();
    const { topic, platforms } = body as { topic?: string; platforms?: unknown };

    if (!topic || typeof topic !== 'string') {
      return NextResponse.json({ message: 'Brak tematu' }, { status: 400 });
    }
    if (!Array.isArray(platforms) || platforms.length === 0) {
      return NextResponse.json({ message: 'Podaj co najmniej jedną platformę' }, { status: 400 });
    }

    const platformList = platforms.filter((p): p is string => typeof p === 'string');
    const platformsCount = Math.max(1, platformList.length);
    const unitCost = PRICING.costs.generatePost;
    const maxCost = unitCost * platformsCount;

    const check = await checkCredits(user.id, maxCost);
    if (!check.hasEnough) {
      return NextResponse.json(
        {
          error: 'insufficient_credits',
          message: 'Brak kredytów na tę operację. Ulepsz plan lub dokup pakiet kredytów.',
          required: maxCost,
          current: check.currentCredits,
          plan: check.plan,
        },
        { status: 402 }
      );
    }

    logger.info(`[Batch Generation] User: ${user.id}, Topic: ${topic}, Platforms: ${platformList.join(', ')}`);

    const batchPromises = platformList.map(async (platform: string) => {
      try {
        const platformTemplates = getTemplatesByPlatform(platform);
        const template = platformTemplates[0];

        if (!template) {
          logger.warn(`No template found for platform: ${platform}`);
          return null;
        }

        const prompt = `Create social media content for ${platform}.
Topic: ${topic}
Tone: ${template.tone}
Style: ${template.style}
Platform: ${platform}

Requirements:
- Engaging ${template.tone.toLowerCase()} tone
- Optimized for ${platform}
- Include ${template.includeHashtags ? `${template.hashtagCount} relevant hashtags` : 'no hashtags'}
- Keep it concise and impactful

Output format:
TITLE: [Catchy title]
DESCRIPTION: [Main content]
${template.includeHashtags ? 'HASHTAGS: [Space-separated hashtags]' : ''}`;

        const currentDateStr = new Date().toLocaleDateString('pl-PL', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });
        const systemParts = [
          'You are an elite social media growth expert.',
          `CURRENT DATE: ${currentDateStr} (Ensure any temporal references align with this date).`,
          buildAntiSlopBlock(),
          template.industrySystemInstruction,
        ].filter(Boolean);

        const systemInstruction = systemParts.join('\n\n');

        const result = await runTextGeneration('gemini-flash-latest', prompt, { systemInstruction });
        const text = result.text;

        const titleMatch = text.match(/TITLE:\s*(.+)/);
        const descMatch = text.match(/DESCRIPTION:\s*([\s\S]+?)(?=HASHTAGS:|$)/);
        const hashtagsMatch = text.match(/HASHTAGS:\s*(.+)/);

        return {
          platform,
          template: template.name,
          title: titleMatch ? titleMatch[1].trim() : '',
          description: descMatch ? descMatch[1].trim() : text,
          hashtags: hashtagsMatch ? hashtagsMatch[1].trim() : '',
          aspectRatio: template.aspectRatio,
          config: {
            tone: template.tone,
            style: template.style,
            includeMusic: template.includeMusic,
            videoLength: template.videoLength,
          },
        };
      } catch (error: unknown) {
        logger.error(`Error generating for ${platform}:`, error);
        return null;
      }
    });

    const results = await Promise.all(batchPromises);
    const successful = results.filter((r) => r !== null);

    if (successful.length === 0) {
      return NextResponse.json(
        { message: 'Nie udało się wygenerować treści dla żadnej platformy.' },
        { status: 500 }
      );
    }

    const charged = unitCost * successful.length;
    const { remainingCredits } = await deductCredits(user.id, charged, 'generatePost', {
      path: req.nextUrl.pathname,
      method: req.method,
      platforms: successful.length,
    });

    await logCost(
      user.id,
      'batch_generation',
      successful.length * COST_ESTIMATES['gemini-text'],
      JSON.stringify({
        platforms: platformList.length,
        successful: successful.length,
      })
    );

    return NextResponse.json({
      count: successful.length,
      results: successful,
      topic,
      creditsRemaining: remainingCredits,
    });
  } catch (error: unknown) {
    logger.error('Batch generation error:', error);
    if (error instanceof AppError) {
      return NextResponse.json({ message: error.message }, { status: error.statusCode });
    }
    return NextResponse.json(
      { message: error instanceof Error ? error.message : 'Batch generation failed' },
      { status: 500 }
    );
  }
}
