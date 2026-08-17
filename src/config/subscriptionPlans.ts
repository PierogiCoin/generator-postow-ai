import { UserPlan } from '../types';
import { honestUsageLimits } from './creditCosts';
import { lifetimeMonthlyCredits, lifetimeVideoCap, type DealSource, type DealTier } from './dealTiers';
import {
  CREDIT_PACK_PRICING,
  SUBSCRIPTION_PRICING,
  creditPackBadge,
  formatCreditPackPrice,
  formatSubscriptionPrice,
  formatUsdPrice,
  formatPlnPrice,
  savingsVsRetailPercent,
  yearlyPlnFromMonthly,
  yearlyUsdFromMonthly,
  type BillingInterval,
} from './pricingMath';

export type { BillingInterval };

export type PlanStripeKey =
  | 'free'
  | 'creator'
  | 'pro'
  | 'business'
  | 'agency'
  | 'enterprise'
  | 'lifetime';

export interface PlanFeatureRow {
  id: string;
  labelPl: string;
  limit?: string;
}

export interface SubscriptionPlanConfig {
  id: UserPlan;
  stripeKey: PlanStripeKey;
  name: string;
  namePl: string;
  priceUsd: number;
  pricePln: number;
  priceUsdYearly: number;
  pricePlnYearly: number;
  credits: number;
  /** Szacunek postów tekstowych / mies. (10 kredytów/post) */
  estimatedPosts: number;
  /** Oszczędność vs pakiet detaliczny (%) — tylko plany płatne */
  savingsPercent: number;
  descriptionPl: string;
  recommended?: boolean;
  stripePriceEnv: string | null;
  stripePriceEnvYearly: string | null;
  features: PlanFeatureRow[];
  usageLimits: {
    text: number;
    image: number;
    video: number;
    campaign: number;
  };
  flags: {
    scheduling: boolean;
    analytics: boolean;
    strategist: boolean;
    brandVoices: number;
    apiAccess: boolean;
  };
  /** Enterprise i podobne — tylko kontakt, bez Stripe Checkout */
  contactSalesOnly?: boolean;
}

function withYearlyPricing(monthly: { priceUsd: number; pricePln: number; credits: number; estimatedPosts: number }) {
  return {
    ...monthly,
    priceUsdYearly: yearlyUsdFromMonthly(monthly.priceUsd),
    pricePlnYearly: yearlyPlnFromMonthly(monthly.priceUsd),
  };
}

/** Format limitu z usageLimits — ten sam string na kartach i w porównaniu */
export function formatUsageLimit(n: number): string {
  if (!Number.isFinite(n)) return '∞';
  return n.toLocaleString('pl-PL');
}

export const CREDIT_PACKS = CREDIT_PACK_PRICING.map((pack) => ({
  id: pack.id,
  name: pack.id.charAt(0).toUpperCase() + pack.id.slice(1),
  namePl: { small: 'Mały', medium: 'Średni', large: 'Duży', mega: 'Mega' }[pack.id],
  credits: pack.credits,
  priceUsd: pack.priceUsd,
  pricePln: pack.pricePln,
  stripePriceEnv: `STRIPE_CREDITS_${pack.id.toUpperCase()}_PRICE_ID`,
  badge: creditPackBadge(pack),
}));

export const SUBSCRIPTION_PLANS: SubscriptionPlanConfig[] = [
  {
    id: UserPlan.Free,
    stripeKey: 'free',
    name: 'Free',
    namePl: 'Darmowy',
    ...withYearlyPricing(SUBSCRIPTION_PRICING.free),
    savingsPercent: 0,
    descriptionPl: 'Poznaj AI bez karty — posty i 2 obrazy, bez wideo.',
    stripePriceEnv: null,
    stripePriceEnvYearly: null,
    features: [
      { id: 'credits', labelPl: 'Kredyty / mies.', limit: formatUsageLimit(SUBSCRIPTION_PRICING.free.credits) },
      { id: 'text', labelPl: 'Posty tekstowe', limit: formatUsageLimit(10) },
      { id: 'image', labelPl: 'Obrazy AI', limit: formatUsageLimit(2) },
      { id: 'schedule', labelPl: 'Planowanie (podstawowe)' },
      { id: 'campaign', labelPl: 'Kampanie AI', limit: formatUsageLimit(1) },
    ],
    usageLimits: honestUsageLimits(SUBSCRIPTION_PRICING.free.credits, 0, 1),
    flags: {
      scheduling: true,
      analytics: false,
      strategist: false,
      brandVoices: 1,
      apiAccess: false,
    },
  },
  {
    id: UserPlan.Creator,
    stripeKey: 'creator',
    name: 'Creator',
    namePl: 'Creator',
    ...withYearlyPricing(SUBSCRIPTION_PRICING.creator),
    savingsPercent: savingsVsRetailPercent(
      SUBSCRIPTION_PRICING.creator.priceUsd,
      SUBSCRIPTION_PRICING.creator.credits
    ),
    descriptionPl: 'Freelancerzy i twórcy — kalendarz, 2 wideo i głos marki (79 zł).',
    stripePriceEnv: 'STRIPE_CREATOR_PRICE_ID',
    stripePriceEnvYearly: 'STRIPE_CREATOR_YEARLY_PRICE_ID',
    features: [
      { id: 'credits', labelPl: 'Kredyty / mies.', limit: formatUsageLimit(SUBSCRIPTION_PRICING.creator.credits) },
      { id: 'text', labelPl: 'Posty tekstowe', limit: formatUsageLimit(80) },
      { id: 'image', labelPl: 'Obrazy AI', limit: formatUsageLimit(16) },
      { id: 'video', labelPl: 'Wideo AI', limit: formatUsageLimit(2) },
      { id: 'schedule', labelPl: 'Planowanie i kalendarz' },
      { id: 'brand', labelPl: 'Profile głosu marki', limit: '1' },
    ],
    usageLimits: honestUsageLimits(SUBSCRIPTION_PRICING.creator.credits, 2, 5),
    flags: {
      scheduling: true,
      analytics: false,
      strategist: false,
      brandVoices: 1,
      apiAccess: false,
    },
  },
  {
    id: UserPlan.Pro,
    stripeKey: 'pro',
    name: 'Pro',
    namePl: 'Pro',
    ...withYearlyPricing(SUBSCRIPTION_PRICING.pro),
    savingsPercent: savingsVsRetailPercent(
      SUBSCRIPTION_PRICING.pro.priceUsd,
      SUBSCRIPTION_PRICING.pro.credits
    ),
    recommended: true,
    descriptionPl: 'Najlepszy wybór solo — analityka, strategista i 5 profili marki.',
    stripePriceEnv: 'STRIPE_PRO_PRICE_ID',
    stripePriceEnvYearly: 'STRIPE_PRO_YEARLY_PRICE_ID',
    features: [
      { id: 'credits', labelPl: 'Kredyty / mies.', limit: formatUsageLimit(SUBSCRIPTION_PRICING.pro.credits) },
      { id: 'text', labelPl: 'Posty tekstowe', limit: formatUsageLimit(220) },
      { id: 'image', labelPl: 'Obrazy AI', limit: formatUsageLimit(44) },
      { id: 'video', labelPl: 'Wideo AI', limit: formatUsageLimit(4) },
      { id: 'analytics', labelPl: 'Analityka i strategista AI' },
      { id: 'brand', labelPl: 'Profile głosu marki', limit: '5' },
    ],
    usageLimits: honestUsageLimits(SUBSCRIPTION_PRICING.pro.credits, 4, 20),
    flags: {
      scheduling: true,
      analytics: true,
      strategist: true,
      brandVoices: 5,
      apiAccess: false,
    },
  },
  {
    id: UserPlan.Business,
    stripeKey: 'business',
    name: 'Business',
    namePl: 'Business',
    ...withYearlyPricing(SUBSCRIPTION_PRICING.business),
    savingsPercent: savingsVsRetailPercent(
      SUBSCRIPTION_PRICING.business.priceUsd,
      SUBSCRIPTION_PRICING.business.credits
    ),
    descriptionPl: 'Zespoły marketingowe — 6 000 kredytów, teams i 20 profili marki.',
    stripePriceEnv: 'STRIPE_BUSINESS_PRICE_ID',
    stripePriceEnvYearly: 'STRIPE_BUSINESS_YEARLY_PRICE_ID',
    features: [
      { id: 'credits', labelPl: 'Kredyty / mies.', limit: formatUsageLimit(SUBSCRIPTION_PRICING.business.credits) },
      { id: 'text', labelPl: 'Posty tekstowe', limit: formatUsageLimit(600) },
      { id: 'image', labelPl: 'Obrazy AI', limit: formatUsageLimit(120) },
      { id: 'video', labelPl: 'Wideo AI', limit: formatUsageLimit(10) },
      { id: 'teams', labelPl: 'Zespoły i zaproszenia' },
      { id: 'brand', labelPl: 'Profile głosu marki', limit: '20' },
    ],
    usageLimits: honestUsageLimits(SUBSCRIPTION_PRICING.business.credits, 10, 50),
    flags: {
      scheduling: true,
      analytics: true,
      strategist: true,
      brandVoices: 20,
      apiAccess: false,
    },
  },
  {
    id: UserPlan.Agency,
    stripeKey: 'agency',
    name: 'Agency',
    namePl: 'Agency',
    ...withYearlyPricing(SUBSCRIPTION_PRICING.agency),
    savingsPercent: savingsVsRetailPercent(
      SUBSCRIPTION_PRICING.agency.priceUsd,
      SUBSCRIPTION_PRICING.agency.credits
    ),
    descriptionPl: 'Agencje — 18 000 kredytów, 20 wideo / mies., ∞ kampanii.',
    stripePriceEnv: 'STRIPE_AGENCY_PRICE_ID',
    stripePriceEnvYearly: 'STRIPE_AGENCY_YEARLY_PRICE_ID',
    features: [
      { id: 'credits', labelPl: 'Kredyty / mies.', limit: formatUsageLimit(SUBSCRIPTION_PRICING.agency.credits) },
      { id: 'text', labelPl: 'Posty tekstowe', limit: formatUsageLimit(1800) },
      { id: 'image', labelPl: 'Obrazy AI', limit: formatUsageLimit(360) },
      { id: 'video', labelPl: 'Wideo AI', limit: formatUsageLimit(20) },
      { id: 'campaign', labelPl: 'Kampanie AI', limit: '∞' },
      { id: 'brand', labelPl: 'Profile głosu marki', limit: '∞' },
    ],
    usageLimits: honestUsageLimits(SUBSCRIPTION_PRICING.agency.credits, 20, Infinity),
    flags: {
      scheduling: true,
      analytics: true,
      strategist: true,
      brandVoices: -1,
      apiAccess: false,
    },
  },
  {
    id: UserPlan.Enterprise,
    stripeKey: 'enterprise',
    name: 'Enterprise',
    namePl: 'Enterprise',
    ...withYearlyPricing(SUBSCRIPTION_PRICING.enterprise),
    savingsPercent: savingsVsRetailPercent(
      SUBSCRIPTION_PRICING.enterprise.priceUsd,
      SUBSCRIPTION_PRICING.enterprise.credits
    ),
    descriptionPl: 'Umowa indywidualna — limity, SLA i priorytetowy support. Od 1 999 zł.',
    stripePriceEnv: 'STRIPE_ENTERPRISE_PRICE_ID',
    stripePriceEnvYearly: 'STRIPE_ENTERPRISE_YEARLY_PRICE_ID',
    contactSalesOnly: true,
    features: [
      { id: 'credits', labelPl: 'Kredyty / mies.', limit: 'umowa' },
      { id: 'teams', labelPl: 'Zespoły i zaproszenia' },
      { id: 'support', labelPl: 'Priorytetowy support' },
      { id: 'video', labelPl: 'Wideo AI', limit: formatUsageLimit(20) },
    ],
    usageLimits: honestUsageLimits(SUBSCRIPTION_PRICING.enterprise.credits, 20, Infinity),
    flags: {
      scheduling: true,
      analytics: true,
      strategist: true,
      brandVoices: -1,
      apiAccess: false,
    },
  },
  {
    id: UserPlan.Lifetime,
    stripeKey: 'lifetime',
    name: 'Lifetime',
    namePl: 'Lifetime',
    ...withYearlyPricing(SUBSCRIPTION_PRICING.lifetime),
    savingsPercent: 0,
    descriptionPl: 'Jednorazowo 999 zł — 1 200 kredytów / mies., max 2 wideo, funkcje jak Pro.',
    stripePriceEnv: 'STRIPE_LIFETIME_PRICE_ID',
    stripePriceEnvYearly: null,
    features: [
      { id: 'credits', labelPl: 'Kredyty / mies.', limit: formatUsageLimit(SUBSCRIPTION_PRICING.lifetime.credits) },
      { id: 'text', labelPl: 'Posty tekstowe', limit: formatUsageLimit(120) },
      { id: 'image', labelPl: 'Obrazy AI', limit: formatUsageLimit(24) },
      { id: 'video', labelPl: 'Wideo AI', limit: formatUsageLimit(2) },
      { id: 'analytics', labelPl: 'Analityka i strategista AI' },
      { id: 'brand', labelPl: 'Profile głosu marki', limit: '5' },
    ],
    usageLimits: honestUsageLimits(SUBSCRIPTION_PRICING.lifetime.credits, 2, 20),
    flags: {
      scheduling: true,
      analytics: true,
      strategist: true,
      brandVoices: 5,
      apiAccess: false,
    },
  },
];

export const PAID_SUBSCRIPTION_PLANS = SUBSCRIPTION_PLANS.filter(
  (p) => p.priceUsd > 0 && p.id !== UserPlan.Lifetime && !p.contactSalesOnly
);

export function getPlanByUserPlan(plan: UserPlan): SubscriptionPlanConfig {
  return SUBSCRIPTION_PLANS.find((p) => p.id === plan) ?? SUBSCRIPTION_PLANS[0];
}

export function getPlanByStripeKey(key: string): SubscriptionPlanConfig | undefined {
  return SUBSCRIPTION_PLANS.find((p) => p.stripeKey === key);
}

export function creditPoolForUser(
  plan: UserPlan,
  dealSource?: DealSource | null,
  dealTier?: DealTier | null
): number {
  if (plan === UserPlan.Lifetime) return lifetimeMonthlyCredits(dealSource, dealTier);
  return getPlanByUserPlan(plan).credits;
}

export function videoCapForUser(
  plan: UserPlan,
  dealSource?: DealSource | null,
  dealTier?: DealTier | null
): number {
  if (plan === UserPlan.Lifetime) return lifetimeVideoCap(dealSource, dealTier);
  const cap = getPlanByUserPlan(plan).usageLimits.video;
  return Number.isFinite(cap) ? cap : 20;
}

export {
  formatUsdPrice,
  formatPlnPrice,
  formatSubscriptionPrice,
  formatCreditPackPrice,
  yearlyUsdFromMonthly,
  yearlyPlnFromMonthly,
  ANNUAL_MONTHS_BILLED,
} from './pricingMath';

export function buildUsageLimitsRecord(): Record<
  UserPlan,
  { text: number; image: number; video: number; campaign: number }
> {
  return SUBSCRIPTION_PLANS.reduce(
    (acc, plan) => {
      acc[plan.id] = plan.usageLimits;
      return acc;
    },
    {} as Record<UserPlan, { text: number; image: number; video: number; campaign: number }>
  );
}

export function buildCreditsByPlan(): Record<UserPlan, number> {
  return SUBSCRIPTION_PLANS.reduce(
    (acc, plan) => {
      acc[plan.id] = plan.credits;
      return acc;
    },
    {} as Record<UserPlan, number>
  );
}
