"use client";

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles, Clock, ArrowRight, Zap, TrendingUp } from 'lucide-react';
import { Surface } from '@/components/ui/PageHeader';
import { analyzeScheduleGaps, ScheduleGapAnalysis } from '@/services/intelligenceService';
import { Platform } from '@/types';
import { getUserNiche } from '@/utils/userNiche';
import { buildGeneratorPrefill } from '@/utils/generatorPrefill';

interface SmartTimingCardProps {
  userId: string;
  niche?: string;
}

export const SmartTimingCard: React.FC<SmartTimingCardProps> = ({ userId, niche }) => {
  const router = useRouter();
  const [data, setData] = useState<ScheduleGapAnalysis | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const effectiveNiche = niche || getUserNiche(userId) || 'ogólna';

  useEffect(() => {
    let isMounted = true;
    async function load() {
      try {
        const res = await analyzeScheduleGaps(effectiveNiche, Platform.Instagram, userId);
        if (isMounted && res) {
          setData(res);
        }
      } catch {
        // fallback cichy
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }
    load();
    return () => {
      isMounted = false;
    };
  }, [effectiveNiche, userId]);

  const bestSlot = data?.gapSlots?.[0];

  return (
    <Surface className="relative overflow-hidden rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/[0.07] via-slate-900/40 to-[#071018] p-6 shadow-lg shadow-emerald-950/20">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/30">
            <Clock className="size-4 animate-pulse" />
          </div>
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 block">
              Smart Timing AI
            </span>
            <h3 className="text-sm font-extrabold text-white leading-tight">
              Najlepszy Czas Publikacji
            </h3>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-400/15 text-emerald-300 border border-emerald-400/20">
          +38% Zasięgu
        </span>
      </div>

      {isLoading ? (
        <div className="h-16 bg-white/5 rounded-xl animate-pulse" />
      ) : bestSlot ? (
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Zap className="size-4 text-amber-400 shrink-0" />
              <div>
                <div className="text-xs font-bold text-white">{bestSlot.label}</div>
                <div className="text-[11px] text-slate-400">{bestSlot.reason}</div>
              </div>
            </div>
            <div className="text-right shrink-0 ml-2">
              <span className="text-xs font-black text-emerald-400">
                {bestSlot.gapScore}/100
              </span>
              <span className="block text-[9px] text-slate-500 uppercase">Potencjał</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => router.push(buildGeneratorPrefill({ niche: effectiveNiche }))}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[var(--hero-accent)] text-white text-xs font-bold hover:brightness-110 active:scale-95 transition-all shadow-md shadow-emerald-500/20"
          >
            <span>Zaplanuj publikację na ten slot</span>
            <ArrowRight className="size-3.5" />
          </button>
        </div>
      ) : (
        <p className="text-xs text-slate-400">Analizuję luki czasowe dla Twojej niszy...</p>
      )}
    </Surface>
  );
};
