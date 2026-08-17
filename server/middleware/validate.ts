import { z } from 'zod';

export const textGenerationSchema = z.object({
  contents: z.union([z.string().min(1), z.array(z.any()).min(1)]),
  model: z.string().optional(),
  systemInstruction: z.string().optional(),
  config: z
    .object({
      temperature: z.number().min(0).max(2).optional(),
      maxOutputTokens: z.number().positive().optional(),
      topP: z.number().min(0).max(1).optional(),
      topK: z.number().positive().optional(),
      stopSequences: z.array(z.string()).optional(),
      responseMimeType: z.string().optional(),
      responseSchema: z.any().optional(),
      thinkingConfig: z.any().optional(),
    })
    .optional(),
});

export const imageGenerationSchema = z.object({
  prompt: z.string().min(1),
  quality: z.enum(['standard', 'typography', 'hd']).optional(),
  provider: z.enum(['auto', 'together', 'imagen']).optional(),
  negativePrompt: z.string().optional(),
  referenceImages: z.array(z.string().url()).max(5).optional(),
  config: z
    .object({
      aspectRatio: z.string().optional(),
      numberOfImages: z.number().min(1).max(4).optional(),
      outputMimeType: z.string().optional(),
      quality: z.string().optional(),
    })
    .optional(),
});

export const videoGenerationSchema = z.object({
  postText: z.string().min(1),
  platform: z.string().min(1),
  aspectRatio: z.enum(['16:9', '9:16', '1:1', '4:5']).optional(),
  duration: z.number().optional(),
  referenceImageUrl: z.string().url().optional(),
});

export const multiPlatformSchema = z.object({
  originalText: z.string().min(1),
  targetPlatforms: z.array(z.string()).min(1),
  brandVoice: z.any().optional(),
});

export const batchGenerationSchema = z.object({
  topic: z.string().min(1),
  platforms: z.array(z.string()).min(1),
  style: z.string().default('Professional'),
  tone: z.string().default('Casual'),
});

export const chatGenerationSchema = z.object({
  prompt: z.string().min(1),
  history: z.array(z.any()).optional(),
});

export const abVariantsSchema = z.object({
  originalText: z.string().min(1),
  platform: z.string().min(1),
  tone: z.string().min(1),
  count: z.number().min(1).max(5).optional(),
});

export const veoVideoGenerationSchema = z.object({
  prompt: z.string().min(1),
  config: z.object({ aspectRatio: z.string().optional() }).optional(),
});

export const getVideosOperationSchema = z.object({
  operation: z.object({
    name: z.string().regex(/^models\/[a-zA-Z0-9_.-]+\/operations\/[a-zA-Z0-9_.-]+$/),
  }),
});

export const brandVoiceExtractUrlSchema = z.object({
  url: z.string().min(3).refine(
    (val) =>
      /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(val) ||
      /^https?:\/\/[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(val),
    { message: 'Invalid URL' }
  ),
});

export const brandVoiceLearnSchema = z
  .object({
    samples: z.array(z.string()).optional(),
  })
  .optional()
  .default({});

export const scoreContentSchema = z.object({
  content: z.string().min(5),
  platform: z.string().min(1),
  context: z.any().optional(),
});

export const scoreImageSchema = z
  .object({
    platform: z.string().optional(),
    briefSummary: z.string().optional(),
    imageUrl: z.string().url().optional(),
    base64: z.string().optional(),
    mimeType: z.string().optional(),
  })
  .refine((data) => Boolean(data.imageUrl || data.base64), {
    message: 'Either imageUrl or base64 must be provided',
  });

export const benchmarkContentSchema = z.object({
  content: z.string().min(1),
  platform: z.string().min(1),
  niche: z.string().min(1),
  competitorContent: z.string().optional(),
});

export const applyTemplateSchema = z.object({
  templateId: z.string().min(1),
  variables: z.record(z.string(), z.any()).optional(),
});

export const templateCategoryParamSchema = z.object({
  category: z.string().min(1),
});
