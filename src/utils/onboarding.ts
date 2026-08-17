import { Platform, Tone, GenerationType, type FormData } from '../types';
import { STORAGE_KEYS } from './storageUtils';
import {
  matchIndustryPack,
  industryPackToFormPrefill,
  buildIndustryFirstPostTopic,
} from './industryPacks';

const LEGACY_KEY = STORAGE_KEYS.ONBOARDING;
const GUIDE_KEY_PREFIX = 'onboarding_guide_active_';

export interface OnboardingData {
  niche: string;
  platform: Platform;
  tone: string;
  brandVoice: string;
  firstPostTopic?: string;
}

const PENDING_FIRST_GEN_PREFIX = 'onboarding_pending_first_gen_';

export function buildFirstPostTopic(niche: string, platform: Platform): string {
  const fromPack = buildIndustryFirstPostTopic(niche, platform);
  if (fromPack) return fromPack;
  const trimmed = niche.trim();
  return `<p>Pierwszy post w niszy <strong>${trimmed}</strong>: przedstaw się, powiedz czego obserwujący mogą się spodziewać i zachęć do śledzenia na ${platform}.</p>`;
}

const TONE_MAP: Record<string, Tone> = {
  casual: Tone.Casual,
  professional: Tone.Professional,
  inspirational: Tone.Inspirational,
  humorous: Tone.Witty,
};

export function onboardingKey(userId?: string): string {
  return userId ? `${LEGACY_KEY}_${userId}` : LEGACY_KEY;
}

export function isOnboardingDone(userId?: string): boolean {
  if (userId && localStorage.getItem(onboardingKey(userId)) === 'true') return true;
  return localStorage.getItem(LEGACY_KEY) === 'true';
}

export function markOnboardingDone(userId?: string): void {
  localStorage.setItem(LEGACY_KEY, 'true');
  if (userId) localStorage.setItem(onboardingKey(userId), 'true');
}

export function activateOnboardingGuide(userId: string): void {
  localStorage.setItem(`${GUIDE_KEY_PREFIX}${userId}`, 'true');
}

export function isOnboardingGuideActive(userId: string): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(`${GUIDE_KEY_PREFIX}${userId}`) === 'true';
}

export function dismissOnboardingGuide(userId: string): void {
  localStorage.removeItem(`${GUIDE_KEY_PREFIX}${userId}`);
}

export function setOnboardingPendingFirstGenerate(userId: string): void {
  localStorage.setItem(`${PENDING_FIRST_GEN_PREFIX}${userId}`, 'true');
}

export function isOnboardingPendingFirstGenerate(userId: string): boolean {
  return localStorage.getItem(`${PENDING_FIRST_GEN_PREFIX}${userId}`) === 'true';
}

export function clearOnboardingPendingFirstGenerate(userId: string): void {
  localStorage.removeItem(`${PENDING_FIRST_GEN_PREFIX}${userId}`);
}

const PREFILL_KEY_PREFIX = 'onboarding_form_prefill_';

export function saveOnboardingPrefill(userId: string, data: OnboardingData): void {
  const prefill = mapOnboardingToFormData(data);
  localStorage.setItem(`${PREFILL_KEY_PREFIX}${userId}`, JSON.stringify(prefill));
}

export function consumeOnboardingPrefill(userId: string): Partial<FormData> | null {
  const raw = localStorage.getItem(`${PREFILL_KEY_PREFIX}${userId}`);
  localStorage.removeItem(`${PREFILL_KEY_PREFIX}${userId}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Partial<FormData>;
  } catch {
    return null;
  }
}

export function mapOnboardingToFormData(data: OnboardingData): Partial<FormData> {
  const pack = matchIndustryPack(data.niche);
  const topic = data.firstPostTopic?.trim() || buildFirstPostTopic(data.niche, data.platform);

  if (pack) {
    const packPrefill = industryPackToFormPrefill(pack, topic.replace(/<[^>]*>?/gm, '').trim() || pack.topicIdeas[0]);
    return {
      ...packPrefill,
      // Prefer user's explicit platform/tone from onboarding when set
      platform: data.platform || pack.platform,
      tone: TONE_MAP[data.tone] ?? pack.tone,
      audience: data.niche,
      keywords: data.brandVoice,
      topic,
      generationType: GenerationType.PostWithImage,
    };
  }

  return {
    topic,
    platform: data.platform,
    tone: TONE_MAP[data.tone] ?? Tone.Casual,
    audience: data.niche,
    keywords: data.brandVoice,
    generationType: GenerationType.PostWithImage,
  };
}
