/**
 * Jedno źródło prawdy dla kosztów kredytowych używane przez klienta i serwer.
 * Ten moduł celowo nie importuje Reacta, API przeglądarki ani kodu płatności.
 */
export const CALENDAR_SUGGESTION_COUNT = 3;
const GENERATE_POST_CREDITS = 10;

export const CREDIT_COSTS = {
  generatePost: GENERATE_POST_CREDITS,
  generateSpeech: 10,
  /** Trzy pomysły AI dla wybranego dnia w kalendarzu. */
  calendarSuggestions: CALENDAR_SUGGESTION_COUNT * GENERATE_POST_CREDITS,
  auditText: 10,
  auditImage: 20,
  auditVideo: 50,
  planContentIdea: GENERATE_POST_CREDITS,
  generateHashtags: 5,
  generateImage: 50,
  generateVideo: 200,
  publishPost: 20,
  schedulePost: 0,
  analyticsSync: 5,
  brandVoiceAnalysis: 30,
  contentOptimization: 25,
  multiPlatformAdaptation: 2,
  competitorAnalysis: 25,
  sentimentAnalysis: 15,
  videoStoryShort: 200,
  videoStoryMedium: 350,
  videoStoryLong: 500,
  imageBasic: 50,
  imageAdvanced: 100,
  imageBatch: 40,
} as const;

export type CreditCostAction = keyof typeof CREDIT_COSTS;
