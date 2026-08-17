"use client";

import React, { useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Sparkles, Send, CalendarDays, TrendingUp, Rocket, ArrowRight } from 'lucide-react';
import { User, UserPlan } from '@/types';
import type { IndustryPack } from '@/utils/industryPacks';
import { PageHeader, Surface } from '@/components/ui/PageHeader';

const PLAN_LABEL: Record<UserPlan, string> = {
  [UserPlan.Free]: 'Free',
  [UserPlan.Creator]: 'Creator',
  [UserPlan.Pro]: 'Pro',
  [UserPlan.Agency]: 'Agency',
  [UserPlan.Business]: 'Business',
  [UserPlan.Enterprise]: 'Enterprise',
  [UserPlan.Lifetime]: 'Lifetime',
};

interface DashboardHeroProps {
  user: User;
  streak: { currentStreak: number; longestStreak: number };
  nichePack: IndustryPack | null | undefined;
}

const QUICK_LINKS = [
  { href: '/calendar', label: 'Kalendarz', icon: CalendarDays },
  { href: '/analytics', label: 'Analityka', icon: TrendingUp },
  { href: '/trends', label: 'Trendy', icon: Rocket },
  { href: '/strategist', label: 'Strateg AI', icon: Sparkles },
] as const;

export const DashboardHero: React.FC<DashboardHeroProps> = ({ user, streak, nichePack }) => {
  const router = useRouter();
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedPlatform, setSelectedPlatform] = React.useState<string>('instagram');

  const firstName = user.name.split(' ')[0];
  const quickPlaceholder =
    nichePack?.topicIdeas[0] ?? 'Np. Nowe menu weekendowe i regeneracja po lecie…';
  const credits = typeof user.credits === 'number' ? user.credits : null;

  const navigateToGenerator = (topic: string) => {
    const params = new URLSearchParams();
    if (topic) params.set('topic', topic);
    if (nichePack) params.set('niche', nichePack.id);
    if (selectedPlatform) params.set('platform', selectedPlatform);
    router.push(`/generator?${params.toString()}`);
  };

  const submitComposer = () => {
    const val = inputRef.current?.value.trim() || quickPlaceholder;
    navigateToGenerator(val);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Top Banner / Welcome Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--hero-accent)]">
              {nichePack ? `Studio Branżowe: ${nichePack.name}` : 'AI Content Hub'}
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
            Witaj ponownie, {firstName}! 👋
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium">
            Gotowy na publikację? Wpisz temat lub wybierz gotowy prompt poniżej.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-xs font-bold shadow-sm">
            <span>⚡</span>
            <span>{credits !== null ? `${credits.toLocaleString('pl-PL')} kredytów` : '500 kredytów'}</span>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#071018] border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-200 text-xs font-bold shadow-sm">
            <span className="text-slate-400 font-medium">Plan: </span>
            <span className="text-[var(--hero-accent)]">{PLAN_LABEL[user.plan] ?? user.plan}</span>
          </div>
          {streak.currentStreak > 0 && (
            <div className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-500 text-xs font-bold shadow-sm">
              <span>🔥</span>
              <span>{t('dashboard.streakDays', { count: streak.currentStreak })}</span>
            </div>
          )}
        </div>
      </div>

      {/* AI Quick Generator Box */}
      <div className="relative rounded-2xl bg-white/90 dark:bg-[#080d0b]/95 border-2 border-slate-200/90 dark:border-white/15 p-3 sm:p-4 shadow-xl shadow-slate-900/5 backdrop-blur-xl">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submitComposer();
          }}
        >
          <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs font-bold">
            <span className="text-slate-400 text-[11px] uppercase tracking-wider shrink-0 mr-1">Platforma:</span>
            {[
              { id: 'instagram', label: '📸 Instagram' },
              { id: 'facebook', label: '👥 Facebook' },
              { id: 'linkedin', label: '💼 LinkedIn' },
              { id: 'tiktok', label: '🎵 TikTok' },
              { id: 'x', label: '𝕏 Post' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPlatform(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 ${
                  selectedPlatform === p.id
                    ? 'bg-[var(--hero-accent)] text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
            <div className="flex flex-1 items-center gap-3 px-3.5 py-1.5 rounded-xl bg-slate-50 dark:bg-black/40 border border-slate-200/80 dark:border-white/10 focus-within:border-[var(--hero-accent)] transition-colors">
              <Sparkles className="size-5 shrink-0 text-[var(--hero-accent)]" aria-hidden />
              <label htmlFor="dash-composer" className="sr-only">
                Temat posta
              </label>
              <input
                id="dash-composer"
                ref={inputRef}
                type="text"
                placeholder={quickPlaceholder}
                className="w-full min-w-0 bg-transparent text-slate-900 dark:text-white placeholder:text-slate-400 text-sm md:text-base font-medium focus:outline-none py-2"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 text-sm font-extrabold text-white rounded-xl shadow-lg shadow-emerald-500/20 hover:brightness-110 active:scale-[0.98] transition-all bg-[var(--hero-accent)] shrink-0"
            >
              <Send className="size-4" data-icon="inline-start" />
              Generuj post AI
            </button>
          </div>
        </form>

        {/* Quick Topic Chips */}
        {nichePack?.topicIdeas && nichePack.topicIdeas.length > 0 && (
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-white/5 flex items-center gap-2 overflow-x-auto text-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
              ⚡ Szybki pomysł:
            </span>
            {nichePack.topicIdeas.slice(0, 3).map((idea, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => navigateToGenerator(idea)}
                className="px-2.5 py-1 rounded-md bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-[var(--hero-accent)]/40 hover:text-[var(--hero-accent)] transition-colors truncate max-w-xs shrink-0 font-medium"
              >
                {idea}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Navigation Shortcuts */}
      <nav className="flex flex-wrap items-center gap-2" aria-label="Szybkie skróty">
        {QUICK_LINKS.map(({ href, label, icon: Icon }) => (
          <button
            key={href}
            type="button"
            onClick={() => router.push(href)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-white/70 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white shadow-sm transition-all"
          >
            <Icon className="size-3.5 text-[var(--hero-accent)]" />
            <span>{label}</span>
            <ArrowRight className="size-3 opacity-40 ml-0.5" />
          </button>
        ))}
      </nav>
    </div>
  );
};
