"use client";

import React, { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Trend, AppError } from '@/types';
import { discoverTrends } from '@/services/geminiService';
import { SparklesIcon } from '@/components/icons/SparklesIcon';
import { ClipboardIcon } from '@/components/icons/ClipboardIcon';
import { LightbulbIcon } from '@/components/icons/LightbulbIcon';
import { PostIcon } from '@/components/icons/PostIcon';
import { QuoteIcon } from '@/components/icons/QuoteIcon';
import { HashIcon } from '@/components/icons/HashIcon';
import { useAuth } from '@/contexts/AuthContext';
import { PageHeader } from '@/components/ui/PageHeader';
import { getUserNiche, setUserNiche } from '@/utils/userNiche';
import { matchIndustryPack, industryPackToFormPrefill } from '@/utils/industryPacks';
import { persistIndustryNiche } from '@/utils/nicheContext';
import { useDataStore } from '@/stores/dataStore';

const CopyButton: React.FC<{ textToCopy: string }> = ({ textToCopy }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(textToCopy).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <button
      onClick={handleCopy}
      className="p-1.5 text-slate-400 hover:text-[var(--hero-accent)] hover:bg-slate-100 dark:hover:bg-white/5 rounded-md transition-colors"
    >
      {copied ? (
        <span className="text-xs px-1" style={{ color: 'var(--hero-accent)' }}>
          Skopiowano!
        </span>
      ) : (
        <ClipboardIcon className="w-4 h-4" />
      )}
    </button>
  );
};

const TrendCard: React.FC<{ trend: Trend; onGenerate: () => void }> = ({ trend, onGenerate }) => (
  <div className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-[#0a1220]/80 backdrop-blur-xl p-6 sm:p-7 space-y-6 shadow-xl shadow-slate-900/5 hover:-translate-y-1 hover:shadow-2xl hover:border-sky-500/30 transition-all duration-300 animate-fade-in group">
    <div>
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-display text-xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-snug group-hover:text-sky-500 transition-colors">{trend.topic}</h3>
        <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 shrink-0">
          🔥 Wirusowy Trend
        </span>
      </div>
      <p className="mt-2.5 text-slate-600 dark:text-slate-300 text-sm leading-relaxed">{trend.summary}</p>
    </div>

    <div>
      <h4 className="font-bold text-xs uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500 flex items-center gap-2 mb-2.5">
        <HashIcon className="w-3.5 h-3.5 text-sky-400" />
        Wschodzące hashtagi
      </h4>
      <div className="flex flex-wrap gap-1.5">
        {trend.hashtags?.map((tag) => (
          <span
            key={tag}
            className="px-3 py-1 rounded-xl text-xs font-bold bg-slate-100 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-sky-400/50 transition cursor-default"
          >
            {`#${tag}`}
          </span>
        )) || <span className="text-sm text-slate-500">Brak dostępnych hashtagów</span>}
      </div>
    </div>

    <div>
      <h4 className="font-bold text-xs uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500 flex items-center gap-2 mb-2.5">
        <LightbulbIcon className="w-3.5 h-3.5 text-amber-400" />
        Pytania od publiczności
      </h4>
      <ul className="space-y-2 text-sm">
        {trend.questions?.map((q) => (
          <li key={`question-${q.slice(0, 20)}`} className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300 bg-slate-50/80 dark:bg-white/[0.02] p-2.5 rounded-xl border border-slate-200/50 dark:border-white/5">
            <span className="mt-0.5 text-sky-400 font-bold shrink-0">?</span>
            <span>{q}</span>
          </li>
        )) || <li className="text-sm text-slate-500">Brak dostępnych pytań</li>}
      </ul>
    </div>

    <div>
      <h4 className="font-bold text-xs uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500 flex items-center gap-2 mb-2.5">
        <QuoteIcon className="w-3.5 h-3.5 text-violet-400" />
        Cytaty / kąty
      </h4>
      <div className="space-y-2">
        {trend.quotes?.map((q) => (
          <div key={`quote-${q.slice(0, 20)}`} className="flex items-start justify-between gap-2 bg-slate-50/80 dark:bg-white/[0.02] p-2.5 rounded-xl border border-slate-200/50 dark:border-white/5">
            <div className="min-w-0">
              <p className="italic text-xs font-medium text-slate-700 dark:text-slate-300">"{q}"</p>
            </div>
            <CopyButton textToCopy={q} />
          </div>
        )) || <div className="text-sm text-slate-500">Brak dostępnych cytatów</div>}
      </div>
    </div>

    <div className="pt-4 border-t border-slate-200/80 dark:border-white/10 flex items-center gap-3">
      <button
        onClick={onGenerate}
        className="w-full flex items-center justify-center gap-2 text-white font-bold py-3 px-5 rounded-xl bg-[var(--hero-accent)] hover:brightness-110 active:scale-95 transition-all shadow-lg shadow-sky-500/20 text-sm"
      >
        <PostIcon className="w-4 h-4" />
        Stwórz Post z tego Trendu
      </button>
    </div>
  </div>
);

function TrendsContent() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { brandVoiceProfiles, activeBrandVoiceId } = useDataStore();
  const activeBv = brandVoiceProfiles.find((p) => p.id === activeBrandVoiceId);

  const initialNiche =
    searchParams?.get('prefillNiche')?.trim() ||
    activeBv?.settings?.niche?.trim() ||
    getUserNiche(user?.id);

  const [niche, setNiche] = useState(initialNiche === 'marketing' ? '' : initialNiche);
  const [trends, setTrends] = useState<Trend[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  useEffect(() => {
    const fromNav = searchParams?.get('prefillNiche')?.trim();
    if (fromNav) setNiche(fromNav);
  }, [searchParams]);

  const onGenerateFromTrend = (topic: string, hashtags: string[]) => {
    const hashtagsText = hashtags.join(' ');
    const fullTopic = `${topic}\n\nSugerowane hashtagi: ${hashtagsText}`;
    const nicheValue = niche.trim();
    if (nicheValue) setUserNiche(nicheValue, user?.id);
    const pack = matchIndustryPack(nicheValue);

    const queryParams = new URLSearchParams();
    
    if (pack) {
      const audience = persistIndustryNiche(pack, user?.id, nicheValue);
      const prefill = industryPackToFormPrefill(pack, fullTopic, audience);
      if (prefill.topic) queryParams.set('topic', prefill.topic);
      if (prefill.audience) queryParams.set('audience', prefill.audience);
    } else {
      queryParams.set('topic', fullTopic);
      if (nicheValue) queryParams.set('audience', nicheValue);
    }

    router.push(`/generator?${queryParams.toString()}`);
  };

  const handleDiscover = async () => {
    if (!niche.trim() || !user) return;
    setIsLoading(true);
    setError(null);
    setTrends([]);
    try {
      setUserNiche(niche.trim(), user.id);
      const result = await discoverTrends(niche, user.id);
      setTrends(result);
    } catch (e: unknown) {
      const errorMessage = e instanceof Error ? e.message : 'Wystąpił nieznany błąd podczas wyszukiwania trendów.';
      const errorType = e instanceof Error && e.name === 'ApiError' ? 'api' : 'unknown';
      setError({ message: errorMessage, type: errorType });
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleDiscover();
  };

  return (
    <div className="page-shell-narrow space-y-6 animate-fade-in">
      <PageHeader
        eyebrow="Research & Viral Intelligence"
        title="Centrum Trendów AI"
        subtitle="Wykrywaj rosnące tematy, pytania odbiorców i wirusowe kąty narracyjne w swojej branży — zanim podchwyci je konkurencja."
      />

      {/* Main Search Panel */}
      <div className="p-6 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white/90 dark:bg-[#080d0b]/95 shadow-xl shadow-slate-900/5 backdrop-blur-xl space-y-4">
        <label htmlFor="niche-input" className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Wpisz swoją branżę, produkt lub niszę
        </label>
        
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            id="niche-input"
            value={niche || ''}
            onChange={(e) => setNiche(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="np. Trener personalny, Kawiarnia speciality, E-commerce moda, Prawo dla firm"
            className="flex-grow w-full bg-slate-50 dark:bg-black/40 border border-slate-200/80 dark:border-white/10 rounded-xl px-4 py-3 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--hero-accent)] transition-all"
          />
          <button
            onClick={handleDiscover}
            disabled={isLoading || !niche?.trim()}
            className="flex items-center justify-center gap-2 text-white font-extrabold py-3 px-7 rounded-xl bg-[var(--hero-accent)] hover:brightness-110 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-emerald-500/20 transition-all text-sm shrink-0"
          >
            {isLoading ? (
              <>
                <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                <span>Analizowanie rynku...</span>
              </>
            ) : (
              <>
                <SparklesIcon className="w-4 h-4" />
                <span>Odkryj Trendy</span>
              </>
            )}
          </button>
        </div>

        {/* Quick Industry Pills */}
        <div className="pt-2 flex items-center gap-2 overflow-x-auto text-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider shrink-0">Popularne nisze:</span>
          {[
            'Fitness & Zdrowie',
            'Gastronomia & Restauracje',
            'B2B & Marketing',
            'Nieruchomości',
            'E-commerce & Moda',
            'Finanse & Inwestycje',
          ].map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setNiche(item);
                if (user) {
                  setIsLoading(true);
                  setError(null);
                  setTrends([]);
                  setUserNiche(item, user.id);
                  void discoverTrends(item, user.id)
                    .then((res) => setTrends(res))
                    .catch((err) => setError({ message: err instanceof Error ? err.message : 'Błąd', type: 'api' }))
                    .finally(() => setIsLoading(false));
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200/60 dark:border-white/5 text-slate-600 dark:text-slate-300 hover:text-[var(--hero-accent)] hover:border-[var(--hero-accent)]/40 transition-all shrink-0 font-medium"
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-4 border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 text-xs font-bold rounded-xl">
          {error.message}
        </div>
      )}

      {/* Results Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {trends.map((trend) => (
          <div key={trend.topic} className="min-w-0">
            <TrendCard
              trend={trend}
              onGenerate={() => onGenerateFromTrend(trend.topic, trend.hashtags || [])}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export function TrendsClient() {
    return (
        <Suspense fallback={<div className="p-8 text-center text-slate-500">Ładowanie trendów...</div>}>
            <TrendsContent />
        </Suspense>
    );
}
