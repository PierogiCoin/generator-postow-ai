import { NextRequest, NextResponse } from 'next/server';
import { withCredits } from '@/lib/api-utils';
import { runTextGeneration, modelsWithFallback } from '@server/routes/generation/helpers';
import { mapModel } from '@server/lib/mapModel';
import { isGeminiQuotaError, geminiErrorMessage } from '@server/lib/geminiErrors';
import { startGenerationTrace } from '@server/lib/langfuse';
import {
  getCachedPromptResult,
  setCachedPromptResult,
  isCacheBypassRequested,
} from '@/lib/promptCache';
import logger from '@server/logger';

export async function POST(req: NextRequest) {
  try {
    const creditCheck = await withCredits(req, 'generatePost');
    if ('error' in creditCheck) return creditCheck.error;

    const { user, deduct } = creditCheck;
    const body = await req.json();
    const { model = 'gemini-flash-latest', contents, config, systemInstruction } = body;
    
    const primaryModel = mapModel(model);
    const candidates = modelsWithFallback(primaryModel);
    const inputPreview = typeof contents === 'string' ? contents : JSON.stringify(contents)?.slice(0, 1500);

    const mergedConfig = {
      ...config,
      ...(systemInstruction && !config?.systemInstruction ? { systemInstruction } : {}),
    };

    const cacheParams = {
      model: primaryModel,
      contents,
      systemInstruction: mergedConfig.systemInstruction,
      config: mergedConfig,
      userId: user.id,
      scope: 'user' as const,
    };

    const bypassCache = isCacheBypassRequested(req.headers, body);

    if (!bypassCache) {
      const cached = await getCachedPromptResult(cacheParams);
      if (cached) {
        const remaining = await deduct(req.nextUrl.pathname, req.method);
        return NextResponse.json(
          {
            text: cached.text,
            ...(cached.candidates ? { candidates: cached.candidates } : {}),
            ...(cached.usageMetadata ? { usageMetadata: cached.usageMetadata } : {}),
            creditsRemaining: remaining,
            cached: true,
          },
          {
            headers: {
              'X-Credits-Remaining': String(remaining),
              'X-Cache': 'HIT',
            },
          }
        );
      }
    }

    const trace = startGenerationTrace({
      name: 'generate-content',
      userId: user.id,
      model: primaryModel,
      inputPreview,
      tags: ['generate-content', 'text'],
      metadata: { candidates },
    });

    let lastError: unknown;
    for (const modelName of candidates) {
      try {
        const result = await runTextGeneration(modelName, contents, mergedConfig);
        if (modelName !== primaryModel) {
          logger.info(`[generate-content] Fallback ${primaryModel} → ${modelName} succeeded`);
        }
        trace.end({ output: result.text, model: modelName });
        
        // Cache result for future identical prompts
        void setCachedPromptResult(cacheParams, result);

        const remaining = await deduct(req.nextUrl.pathname, req.method);
        
        return NextResponse.json({
          text: result.text,
          ...(result.candidates ? { candidates: result.candidates } : {}),
          ...(result.usageMetadata ? { usageMetadata: result.usageMetadata } : {}),
          creditsRemaining: remaining,
          cached: false,
        }, {
          headers: {
            'X-Credits-Remaining': String(remaining),
            'X-Cache': 'MISS',
          }
        });
      } catch (error) {
        lastError = error;
        if (!isGeminiQuotaError(error) || modelName === candidates[candidates.length - 1]) {
          break;
        }
        logger.warn(`[generate-content] Quota on ${modelName}, trying ${candidates[candidates.indexOf(modelName) + 1]}`);
      }
    }

    trace.end({
      level: 'ERROR',
      statusMessage: geminiErrorMessage(lastError),
      model: primaryModel,
    });
    
    return NextResponse.json({
      message: geminiErrorMessage(lastError),
      code: isGeminiQuotaError(lastError) ? 'GEMINI_QUOTA_EXCEEDED' : undefined,
    }, { status: 500 });
    
  } catch (error: unknown) {
    const errMessage = error instanceof Error ? error.message : 'unknown';
    logger.error('generate-content error:', error);
    return NextResponse.json({ error: errMessage }, { status: 500 });
  }
}
