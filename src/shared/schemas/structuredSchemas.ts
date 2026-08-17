/**
 * Reusable JSON Schemas for Gemini Structured Outputs (responseSchema).
 * Ensures 100% deterministic JSON structure without syntax errors or markdown slop.
 */

export const PostVariationsSchema = {
  type: 'OBJECT',
  properties: {
    variations: {
      type: 'ARRAY',
      description: 'List of creative post variations tailored to the audience.',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          hook: { type: 'STRING', description: 'Attention-grabbing opening line.' },
          body: { type: 'STRING', description: 'Main body copy.' },
          cta: { type: 'STRING', description: 'Call to action closing line.' },
          hashtags: {
            type: 'ARRAY',
            items: { type: 'STRING' },
            description: 'Contextual hashtags for the post.',
          },
          visualSuggestion: {
            type: 'STRING',
            description: 'Prompt recommendation for visual/image generation.',
          },
        },
        required: ['id', 'hook', 'body', 'cta', 'hashtags'],
      },
    },
  },
  required: ['variations'],
} as const;

export const ContentScoreSchema = {
  type: 'OBJECT',
  properties: {
    overall: { type: 'NUMBER', description: 'Overall score from 0 to 100.' },
    engagement: {
      type: 'OBJECT',
      properties: {
        score: { type: 'NUMBER' },
        level: { type: 'STRING', enum: ['high', 'medium', 'low'] },
        feedback: { type: 'ARRAY', items: { type: 'STRING' } },
      },
      required: ['score', 'level', 'feedback'],
    },
    seo: {
      type: 'OBJECT',
      properties: {
        score: { type: 'NUMBER' },
        level: { type: 'STRING', enum: ['high', 'medium', 'low'] },
        feedback: { type: 'ARRAY', items: { type: 'STRING' } },
      },
      required: ['score', 'level', 'feedback'],
    },
    platformFit: {
      type: 'OBJECT',
      properties: {
        score: { type: 'NUMBER' },
        level: { type: 'STRING', enum: ['excellent', 'good', 'poor'] },
        feedback: { type: 'ARRAY', items: { type: 'STRING' } },
      },
      required: ['score', 'level', 'feedback'],
    },
    suggestions: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: 'Actionable recommendations for improvement.',
    },
    badge: { type: 'STRING', enum: ['green', 'yellow', 'red'] },
  },
  required: ['overall', 'engagement', 'seo', 'platformFit', 'suggestions', 'badge'],
} as const;

export const HashtagAnalysisSchema = {
  type: 'OBJECT',
  properties: {
    niche: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: 'Highly specific niche hashtags.',
    },
    trending: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: 'Broad or trending hashtags.',
    },
    brand: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: 'Community or brand-building hashtags.',
    },
  },
  required: ['niche', 'trending', 'brand'],
} as const;
