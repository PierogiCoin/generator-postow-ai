import { describe, expect, it } from 'vitest';
import { honestUsageLimits } from '@/config/creditCosts';
import {
  DEAL_TIERS,
  OWN_LTD_PRICE_PLN,
  OWN_LTD_VIDEO_CAP,
  lifetimeMonthlyCredits,
  lifetimeVideoCap,
  resolveEffectivePlan,
} from '@/config/dealTiers';
import { SUBSCRIPTION_PRICING } from '@/config/pricingMath';
import { creditPoolForUser, getPlanByUserPlan, videoCapForUser } from '@/config/subscriptionPlans';
import { UserPlan } from '@/types';

describe('dealTiers — AppSumo vs własny LTD', () => {
  it('AppSumo T1 nie odwzorowuje Pro (400 kr, 0 wideo, Creator)', () => {
    expect(DEAL_TIERS[1].monthlyCredits).toBe(400);
    expect(DEAL_TIERS[1].videoCap).toBe(0);
    expect(DEAL_TIERS[1].effectivePlan).toBe(UserPlan.Creator);
  });

  it('AppSumo T2/T3 = Pro/Business z capem wideo, nie pełną pulą SaaS', () => {
    expect(DEAL_TIERS[2].monthlyCredits).toBe(900);
    expect(DEAL_TIERS[2].videoCap).toBe(2);
    expect(DEAL_TIERS[2].effectivePlan).toBe(UserPlan.Pro);
    expect(DEAL_TIERS[3].monthlyCredits).toBe(1600);
    expect(DEAL_TIERS[3].videoCap).toBe(5);
    expect(DEAL_TIERS[3].effectivePlan).toBe(UserPlan.Business);
  });

  it('własny LTD T1 ma 1200 kr i 2 wideo — nie AppSumo 400/0', () => {
    expect(lifetimeMonthlyCredits('own', 1)).toBe(1200);
    expect(lifetimeVideoCap('own', 1)).toBe(OWN_LTD_VIDEO_CAP);
    expect(lifetimeMonthlyCredits('appsumo', 1)).toBe(400);
    expect(lifetimeVideoCap('appsumo', 1)).toBe(0);
  });

  it('własny LTD kosztuje 999 zł (5× Pro, nie 2,5×)', () => {
    expect(OWN_LTD_PRICE_PLN).toBe(999);
    expect(SUBSCRIPTION_PRICING.lifetime.pricePln).toBe(999);
    expect(SUBSCRIPTION_PRICING.lifetime.credits).toBe(1200);
    expect(OWN_LTD_PRICE_PLN).toBeGreaterThan(SUBSCRIPTION_PRICING.pro.pricePln * 2.5);
    expect(Math.round(OWN_LTD_PRICE_PLN / SUBSCRIPTION_PRICING.pro.pricePln)).toBe(5);
  });

  it('resolveEffectivePlan: własny LTD T1 = Pro, AppSumo T1 = Creator', () => {
    expect(resolveEffectivePlan(UserPlan.Lifetime, null)).toBe(UserPlan.Pro);
    expect(resolveEffectivePlan(UserPlan.Lifetime, 1, 'own')).toBe(UserPlan.Pro);
    expect(resolveEffectivePlan(UserPlan.Lifetime, 1, 'appsumo')).toBe(UserPlan.Creator);
    expect(resolveEffectivePlan(UserPlan.Lifetime, 2, 'appsumo')).toBe(UserPlan.Pro);
    expect(resolveEffectivePlan(UserPlan.Lifetime, 3, 'appsumo')).toBe(UserPlan.Business);
    expect(resolveEffectivePlan(UserPlan.Pro, 1)).toBe(UserPlan.Pro);
  });
});

describe('creditPoolForUser / videoCapForUser', () => {
  it('Lifetime own T1 vs AppSumo T1', () => {
    expect(creditPoolForUser(UserPlan.Lifetime, 'own', 1)).toBe(1200);
    expect(videoCapForUser(UserPlan.Lifetime, 'own', 1)).toBe(2);
    expect(creditPoolForUser(UserPlan.Lifetime, 'appsumo', 1)).toBe(400);
    expect(videoCapForUser(UserPlan.Lifetime, 'appsumo', 1)).toBe(0);
  });

  it('plany SaaS biorą pulę z cennika', () => {
    expect(creditPoolForUser(UserPlan.Free)).toBe(100);
    expect(creditPoolForUser(UserPlan.Creator)).toBe(800);
    expect(creditPoolForUser(UserPlan.Pro)).toBe(2200);
    expect(videoCapForUser(UserPlan.Free)).toBe(0);
    expect(videoCapForUser(UserPlan.Creator)).toBe(2);
    expect(videoCapForUser(UserPlan.Pro)).toBe(4);
  });
});

describe('honestUsageLimits', () => {
  it('Free: 100 kr → 10 postów, 2 obrazy, 0 wideo', () => {
    expect(honestUsageLimits(100, 0, 1)).toEqual({ text: 10, image: 2, video: 0, campaign: 1 });
  });

  it('Pro: 2200 kr + cap 4 wideo (nie dump 11 z kredytów)', () => {
    const limits = honestUsageLimits(2200, 4, 20);
    expect(limits.text).toBe(220);
    expect(limits.image).toBe(44);
    expect(limits.video).toBe(4);
    const plan = getPlanByUserPlan(UserPlan.Pro);
    expect(plan.usageLimits).toEqual(limits);
  });

  it('AppSumo T1: 400 kr i cap 0 → zero wideo nawet gdy kredyty by starczyły', () => {
    expect(honestUsageLimits(400, 0, 5).video).toBe(0);
  });
});
