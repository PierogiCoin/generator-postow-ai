"use client";

import React, { useState, useEffect, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useDataStore } from '@/stores/dataStore';
import { useNotifications } from '@/hooks/useNotifications';
import { useAppHandlers } from '@/hooks/useAppHandlers';
import { recordActivity, getStreakData } from '@/services/streakService';
import { getUserNiche } from '@/utils/userNiche';
import { matchIndustryPack } from '@/utils/industryPacks';
import { NotificationType, UserPlan } from '@/types';

import { DashboardHero } from '@/components/dashboard/DashboardHero';
import { StatsGrid } from '@/components/StatsGrid';
import { TrialBanner } from '@/components/TrialBanner';
import { DealActivationBanner } from '@/components/DealActivationBanner';
import { UpcomingFeed, RecentFeed } from '@/components/dashboard/DashboardFeed';
import { DashIslandFallback, DashKicker } from '@/components/dashboard/DashboardPrimitives';

const WeeklySummary = dynamic(
  () => import('@/components/WeeklySummary').then((m) => m.WeeklySummary),
  { loading: () => <DashIslandFallback className="h-36" /> }
);
const ApprovalQueuePanel = dynamic(
  () => import('@/components/ApprovalQueuePanel').then((m) => m.ApprovalQueuePanel),
  { loading: () => <DashIslandFallback className="h-40" /> }
);
const EngagementInboxPanel = dynamic(
  () => import('@/components/EngagementInboxPanel').then((m) => m.EngagementInboxPanel),
  { loading: () => <DashIslandFallback className="h-40" /> }
);
const RssToPostPanel = dynamic(
  () => import('@/components/RssToPostPanel').then((m) => m.RssToPostPanel),
  { loading: () => <DashIslandFallback className="h-28" /> }
);
const ProductToPostPanel = dynamic(
  () => import('@/components/ProductToPostPanel').then((m) => m.ProductToPostPanel),
  { loading: () => <DashIslandFallback className="h-28" /> }
);
const BrandMemoryQuickCard = dynamic(
  () => import('@/components/BrandMemoryQuickCard').then((m) => m.BrandMemoryQuickCard),
  { loading: () => <DashIslandFallback className="h-28" /> }
);
const StrategyAssistant = dynamic(
  () => import('@/components/dashboard/StrategyAssistant').then((m) => m.StrategyAssistant),
  { loading: () => <DashIslandFallback className="h-48" /> }
);
const OnboardingChecklist = dynamic(
  () => import('@/components/OnboardingChecklist').then((m) => m.OnboardingChecklist),
  { loading: () => <DashIslandFallback className="h-40" /> }
);
const LivePulse = dynamic(
  () => import('@/components/LivePulse').then((m) => m.LivePulse),
  { loading: () => <DashIslandFallback className="h-24" /> }
);
const SocialStatusCard = dynamic(
  () => import('@/components/SocialStatusCard').then((m) => m.SocialStatusCard),
  { loading: () => <DashIslandFallback className="h-36" /> }
);
const ReferralCard = dynamic(
  () => import('@/components/ReferralCard').then((m) => m.ReferralCard),
  { loading: () => <DashIslandFallback className="h-28" /> }
);
const IndustryPacks = dynamic(
  () => import('@/components/dashboard/IndustryPacks').then((m) => m.IndustryPacks),
  { loading: () => <DashIslandFallback className="h-64" /> }
);
const QuickCommandBar = dynamic(
  () => import('@/components/QuickCommandBar').then((m) => m.QuickCommandBar),
  { loading: () => <DashIslandFallback className="h-16" /> }
);

const SmartTimingCard = dynamic(
  () => import('@/components/dashboard/SmartTimingCard').then((m) => m.SmartTimingCard),
  { loading: () => <DashIslandFallback className="h-28" /> }
);
const TrendingHighlightsCard = dynamic(
  () => import('@/components/dashboard/TrendingHighlightsCard').then((m) => m.TrendingHighlightsCard),
  { loading: () => <DashIslandFallback className="h-44" /> }
);

function DashboardClientInner() {
  const { user, refreshUserCredits } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const { history, scheduledPosts, brandVoiceProfiles, activeBrandVoiceId } = useDataStore();
  const notificationSystem = useNotifications();
  const handlers = useAppHandlers(notificationSystem.addToast, notificationSystem.addNotification);

  const [streak, setStreak] = useState(() => getStreakData());

  useEffect(() => {
    if (user) {
      const updated = recordActivity();
      setStreak(updated);
    }
  }, [user]);

  useEffect(() => {
    const socialSuccess = searchParams?.get('socialSuccess');
    const socialError = searchParams?.get('socialError');
    const platform = searchParams?.get('platform');
    const checkout = searchParams?.get('checkout');

    if (checkout === 'lifetime' || checkout === 'success' || checkout === 'trial') {
      notificationSystem.addToast(
        checkout === 'lifetime'
          ? 'Lifetime Deal aktywowany! Czas na pierwszy brief.'
          : checkout === 'trial'
            ? 'Trial Pro aktywowany.'
            : 'Płatność zakończona sukcesem.',
        NotificationType.Success
      );
      void refreshUserCredits();
      router.replace('/dashboard');
      return;
    }

    if (socialSuccess === 'true') {
      notificationSystem.addToast(
        platform ? `Połączono konto ${platform}!` : 'Konto social zostało połączone!',
        NotificationType.Success
      );
      router.replace('/dashboard');
    } else if (socialError) {
      notificationSystem.addToast(decodeURIComponent(socialError), NotificationType.Error);
      router.replace('/dashboard');
    }
  }, [searchParams, router, notificationSystem, refreshUserCredits]);

  if (!user) return null;

  const bvNiche = brandVoiceProfiles.find((p) => p.id === activeBrandVoiceId)?.settings?.niche?.trim();
  const niche = bvNiche || getUserNiche(user.id) || 'ogólna';
  const nichePack = matchIndustryPack(niche);
  const upcoming = scheduledPosts.filter((p) => p.status === 'scheduled').slice(0, 3);

  return (
    <div className="page-shell space-y-8 animate-fade-in">
      <DealActivationBanner />
      {user.plan !== UserPlan.Lifetime && <TrialBanner />}

      <DashboardHero user={user} streak={streak} nichePack={nichePack} />
      <StatsGrid />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Lewa kolumna - Strategia, Trendy i Automatyzacje */}
        <div className="lg:col-span-8 flex flex-col gap-4 min-w-0">
          <TrendingHighlightsCard userId={user.id} niche={niche} />
          <StrategyAssistant />

          <div className="flex flex-col gap-3">
            <DashKicker>Automatyzacja & Źródła</DashKicker>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <RssToPostPanel />
              <ProductToPostPanel />
            </div>
            <BrandMemoryQuickCard />
          </div>

          <WeeklySummary />
        </div>

        {/* Prawa kolumna - Smart Timing, Stan konta, Publikacje */}
        <aside className="lg:col-span-4 flex flex-col gap-4 min-w-0 lg:sticky lg:top-24">
          <SmartTimingCard userId={user.id} niche={niche} />
          <SocialStatusCard />
          <UpcomingFeed
            posts={upcoming}
            onPublishNow={(result, platform) => handlers.handlePublishNow(result, platform)}
          />
          <RecentFeed items={history.slice(0, 3)} />
          <ReferralCard />
        </aside>
      </div>

      <section className="flex flex-col gap-6 pt-4" aria-label="Eksploracja i komendy">
        <IndustryPacks niche={niche} userId={user.id} />
        <div className="flex flex-col gap-2">
          <DashKicker>Szybkie Polecenie</DashKicker>
          <QuickCommandBar />
        </div>
      </section>
    </div>
  );
}

export function DashboardClient() {
  return (
    <Suspense
      fallback={
        <div className="page-shell">
          <DashIslandFallback className="h-40" />
          <DashIslandFallback className="h-28" />
        </div>
      }
    >
      <DashboardClientInner />
    </Suspense>
  );
}
