import { Router, Request, Response } from 'express';
import { scoreImageVisual, VisualScoringUnavailableError } from '../visualScoring';

function isSafeUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();

    // Reject loopback / private IP ranges / metadata
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      host === '169.254.169.254' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }

    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function createScoringRouter(): Router {
  const router = Router();

  router.post('/api/score-image', async (req: Request, res: Response) => {
    try {
      const {
        imageUrl,
        base64: rawBase64,
        mimeType: rawMime,
        platform = 'Instagram',
        briefSummary = '',
        postText = '',
        negativePrompt,
        contentIntent = {},
      } = req.body || {};

      let base64 = rawBase64;
      let mimeType = rawMime || 'image/jpeg';

      if (imageUrl) {
        if (imageUrl.startsWith('data:')) {
          const match = imageUrl.match(/^data:([^;]+);base64,(.+)$/);
          if (match) {
            mimeType = match[1];
            base64 = match[2];
          } else {
            return res.status(400).json({ error: 'Invalid data URL', code: 'INVALID_DATA_URL' });
          }
        } else {
          if (!isSafeUrl(imageUrl)) {
            return res.status(400).json({
              error: 'Unsafe image URL',
              code: 'UNSAFE_IMAGE_URL',
            });
          }
        }
      }

      if (!base64) {
        return res.status(400).json({ error: 'No image provided', code: 'NO_IMAGE' });
      }

      const score = await scoreImageVisual({
        base64,
        mimeType,
        platform,
        briefSummary,
        postText,
        negativePrompt,
        contentIntent,
      });

      return res.json({ success: true, score });
    } catch (error: unknown) {
      if (error instanceof VisualScoringUnavailableError) {
        return res.status(503).json({
          error: 'Visual scoring unavailable',
          code: 'VISUAL_SCORING_UNAVAILABLE',
        });
      }
      const message = error instanceof Error ? error.message : 'Scoring failed';
      return res.status(500).json({ error: message });
    }
  });

  return router;
}

export default createScoringRouter;
