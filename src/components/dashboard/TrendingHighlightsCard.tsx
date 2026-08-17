"use client";

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles, TrendingUp, ArrowRight, Hash } from 'lucide-react';
import { Surface } from '@/components/ui/PageHeader';
import { discoverTrends } from '@/services/analysisService';
import type { Trend } from '@/types';

interface TrendingHighlightsCardProps {
  userId: string;
  niche: string;
}

export const TrendingHighlightsCard: React.FC<TrendingHighlightsCardProps> = ({ userId, niche }) => {
  const router = useRouter();
  const [trends, setTrends] = useState<Trend[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    async function load() {
      try {
        const res = await discoverTrends(niche || 'marketing', userId);
        if (isMounted && res && res.length > 0) {
          setTrends(res.slice(0, 2));
        }
      } catch {
        // cichy fallback
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }
    load();
    return () => {
      isMounted = false;
    };
  }, [niche, userId]);

  const onUseTrend = (topic: string) => {
    const params = new URLSearchParams();
    params.set('topic', topic);
    params.set('niche', niche);
    router.push(`/generator?${params.toString()}`);
  };

  return (
    <Surface className="p-5 sm:p-6 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white/90 dark:bg-[#071018]/90 shadow-xl shadow-slate-900/5 backdrop-blur-xl">
      <div className="flex items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-sky-500/20 to-emerald-500/20 text-[var(--hero-accent)] flex items-center justify-center border border-sky-500/30">
            <TrendingUp className="size-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[10px] font-black uppercase tracking-wider text-sky-400">
                Wirusowe Trendy Dnia
              </span>
            </div>
            <h3 className="text-base font-black text-slate-900 dark:text-white leading-tight">
              Gorące Tematy w Twojej Niszy
            </h3>
          </div>
        </div>

        <button
          type="button"
          onClick={() => router.push(`/trends?prefillNiche=${encodeURIComponent(niche)}`)}
          className="text-xs font-bold text-slate-400 hover:text-[var(--hero-accent)] transition-colors flex items-center gap-1"
        >
          <span>Zobacz wszystkie</span>
          <ArrowRight className="size-3" />
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-2.5">
          <div className="h-20 bg-slate-100 dark:bg-white/5 rounded-xl animate-pulse" />
          <div className="h-20 bg-slate-100 dark:bg-white/5 rounded-xl animate-pulse" />
        </div>
      ) : trends.length > 0 ? (
        <div className="space-y-3">
          {trends.map((t, idx) => (
            <div
              key={t.id || idx}
              className="group p-4 rounded-xl bg-slate-50 dark:bg-black/30 border border-slate-200/70 dark:border-white/5 hover:border-[var(--hero-accent)]/50 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    🔥 Trend
                  </span>
                  <h4 className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100 leading-snug group-hover:text-[var(--hero-accent)] transition-colors">
                    {t.topic}
                  </h4>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                  {t.summary}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onUseTrend(t.topic)}
                className="px-3.5 py-2 rounded-xl bg-[var(--hero-accent)] text-white text-xs font-bold shadow-sm hover:brightness-110 active:scale-95 transition-all shrink-0 flex items-center justify-center gap-1.5"
              >
                <Sparkles className="size-3.5" />
                <span>Generuj post</span>
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-400 py-3 text-center">Brak nowych trendów na dziś dla tej niszy.</p>
      )}
    </Surface>
  );
};
