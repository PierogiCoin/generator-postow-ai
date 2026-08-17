import { UserPlan } from '../types';
import { SUBSCRIPTION_PRICING } from './pricingMath';

export type DealSource = 'appsumo' | 'own';
export type DealTier = 1 | 2 | 3;

export interface DealTierConfig {
  tier: DealTier;
  name: string;
  namePl: string;
  /** Efektywny poziom funkcji (do planMeets / feature gates) */
  effectivePlan: UserPlan;
  monthlyCredits: number;
  /** Twardy cap wideo / mies. — 0 = brak wideo (COGS) */
  videoCap: number;
  descriptionPl: string;
}

/**
 * Tiery AppSumo / stack. Kredyty celowo niższe niż SaaS — LTD nie może
 * odwzorowywać Pro/Business/Agency 1:1 (koszt API wideo).
 * T1 ≈ Creator, T2 ≈ Pro, T3 ≈ Business.
 */
export const DEAL_TIERS: Record<DealTier, DealTierConfig> = {
  1: {
    tier: 1,
    name: 'Lifetime Starter',
    namePl: 'Lifetime Starter',
    effectivePlan: UserPlan.Creator,
    monthlyCredits: 400,
    videoCap: 0,
    descriptionPl: 'Lifetime Starter: kalendarz, 400 kredytów / mies., bez wideo AI.',
  },
  2: {
    tier: 2,
    name: 'Lifetime Growth',
    namePl: 'Lifetime Growth',
    effectivePlan: UserPlan.Pro,
    monthlyCredits: 900,
    videoCap: 2,
    descriptionPl: 'Lifetime Growth ≈ Pro: analityka, 900 kredytów / mies., 2 wideo.',
  },
  3: {
    tier: 3,
    name: 'Lifetime Scale',
    namePl: 'Lifetime Scale',
    effectivePlan: UserPlan.Business,
    monthlyCredits: 1600,
    videoCap: 5,
    descriptionPl: 'Lifetime Scale ≈ Business: teams, 1 600 kredytów / mies., 5 wideo.',
  },
};

/** Własny LTD (Stripe one-time) — deal_tier=1, deal_source=own; limity wyższe niż AppSumo T1 */
export const OWN_LTD_TIER: DealTier = 1;

export const OWN_LTD_PRICE_PLN = SUBSCRIPTION_PRICING.lifetime.pricePln;

export const OWN_LTD_VIDEO_CAP = 2;

export function parseDealTier(value: unknown): DealTier | null {
  const n = typeof value === 'string' ? Number(value) : value;
  if (n === 1 || n === 2 || n === 3) return n;
  return null;
}

export function getDealTierConfig(tier: DealTier | null | undefined): DealTierConfig | null {
  if (!tier) return null;
  return DEAL_TIERS[tier] ?? null;
}

/** Plan używany do feature gates gdy user ma Lifetime + tier */
export function resolveEffectivePlan(
  plan: UserPlan,
  dealTier?: DealTier | null,
  dealSource?: DealSource | null
): UserPlan {
  if (plan !== UserPlan.Lifetime) return plan;
  if (dealSource === 'own' && (!dealTier || dealTier === 1)) return UserPlan.Pro;
  return getDealTierConfig(dealTier)?.effectivePlan ?? UserPlan.Pro;
}

/** Pula kredytów Lifetime — własny LTD T1 ma 1 200 kr, nie AppSumo 400. */
export function lifetimeMonthlyCredits(
  source: DealSource | null | undefined,
  tier: DealTier | null | undefined
): number {
  const ownPool = SUBSCRIPTION_PRICING.lifetime.credits;
  if (source === 'own' && (!tier || tier === 1)) return ownPool;
  if (tier) {
    const appsumoPool = DEAL_TIERS[tier].monthlyCredits;
    return source === 'own' ? Math.max(ownPool, appsumoPool) : appsumoPool;
  }
  return ownPool;
}

export function lifetimeVideoCap(
  source: DealSource | null | undefined,
  tier: DealTier | null | undefined
): number {
  if (source === 'own' && (!tier || tier === 1)) return OWN_LTD_VIDEO_CAP;
  if (tier) return DEAL_TIERS[tier].videoCap;
  return OWN_LTD_VIDEO_CAP;
}
