'use client';

import React, { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import type { PerformancePrediction } from '../../types';
import { useGenerationStore } from '../../stores/generationStore';
import { TrendingUpIcon } from '../icons/TrendingUpIcon';
import { SparklesIcon } from '../icons/SparklesIcon';
import { BulbIcon } from '../icons/BulbIcon';
import { SkeletonCard } from '../ui/LoadingStates';

gsap.registerPlugin(useGSAP);

export const PerformancePredictionDisplay: React.FC<{
  result: PerformancePrediction | null;
  isLoading: boolean;
}> = ({ result, isLoading }) => {
  const { isPredictingPerformance } = useGenerationStore();
  const rootRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!result) return;

      const mm = gsap.matchMedia();

      mm.add(
        {
          reduceMotion: '(prefers-reduced-motion: reduce)',
          canAnimate: '(prefers-reduced-motion: no-preference)',
        },
        (context) => {
          if (context.conditions?.reduceMotion) {
            gsap.set('.perf-metric, .perf-tip, .perf-insight', { autoAlpha: 1, y: 0 });
            gsap.set('.perf-bar-fill', { width: (i, el) => `${(el as HTMLElement).dataset.value}%` });
            return;
          }

          gsap.set('.perf-bar-fill', { width: '0%' });

          const tl = gsap.timeline({ defaults: { ease: 'power2.out' } });

          tl.from('.perf-header', { autoAlpha: 0, y: 16, duration: 0.45 })
            .from('.perf-metric', { autoAlpha: 0, y: 20, duration: 0.5, stagger: 0.1 }, '-=0.2')
            .to(
              '.perf-bar-fill',
              {
                width: (i, el) => `${(el as HTMLElement).dataset.value}%`,
                duration: 0.9,
                stagger: 0.1,
                ease: 'power2.out',
              },
              '-=0.35'
            )
            .from('.perf-tip', { autoAlpha: 0, y: 12, duration: 0.4, stagger: 0.06 }, '-=0.4')
            .from('.perf-insight', { autoAlpha: 0, y: 12, duration: 0.4, stagger: 0.06 }, '<');
        }
      );

      return () => mm.revert();
    },
    {
      scope: rootRef,
      dependencies: [
        result
          ? `${result.reach.score}-${result.engagement.score}-${result.virality.score}`
          : 'none',
      ],
    }
  );

  if (isLoading || isPredictingPerformance) return <SkeletonCard />;
  if (!result) return null;

  const metrics = [
    { label: 'Zasięg (Reach)', value: result.reach.score, text: result.reach.label, color: 'from-blue-400 to-indigo-600' },
    {
      label: 'Zaangażowanie',
      value: result.engagement.score,
      text: result.engagement.label,
      color: 'from-pink-400 to-rose-600',
    },
    {
      label: 'Viralowość',
      value: result.virality.score,
      text: result.virality.label,
      color: 'from-amber-400 to-orange-600',
    },
  ];

  return (
    <div
      ref={rootRef}
      className="bg-white/80 dark:bg-[#070e14]/90 backdrop-blur-xl rounded-2xl border border-slate-200/90 dark:border-white/10 p-6 space-y-6 shadow-xl shadow-slate-900/5 animate-fade-in"
    >
      {/* Header */}
      <div className="perf-header flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-tr from-emerald-500 to-teal-700 rounded-xl flex items-center justify-center text-white shadow-md shadow-emerald-500/20">
            <TrendingUpIcon className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-base font-black text-slate-900 dark:text-white tracking-tight">
              Prognoza Wyników AI
            </h4>
            <p className="text-xs text-slate-400 font-medium">
              Predykcja zaangażowania i potencjału viralowego
            </p>
          </div>
        </div>
        <div className="px-3 py-1 bg-emerald-500/10 border border-emerald-500/25 rounded-full text-emerald-400 text-xs font-bold uppercase tracking-wider">
          AI Analiza
        </div>
      </div>

      {/* 3 Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {metrics.map((m) => (
          <div key={`metric-${m.label}`} className="perf-metric p-4 rounded-xl bg-slate-50/80 dark:bg-white/[0.02] border border-slate-200/60 dark:border-white/5">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">{m.label}</span>
              <span className="text-xl font-black text-slate-900 dark:text-white tabular-nums">{m.value}%</span>
            </div>
            <div className="h-2 bg-slate-200 dark:bg-white/10 rounded-full overflow-hidden">
              <div
                className={`perf-bar-fill h-full rounded-full bg-gradient-to-r ${m.color}`}
                data-value={m.value}
                style={{ width: `${m.value}%` }}
              />
            </div>
            <div className="mt-2 flex items-center gap-1.5">
              <span className="text-[11px] font-extrabold uppercase text-[var(--hero-accent)]">{m.text}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Tips & Insights Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
        {/* Tips */}
        <div className="space-y-2.5">
          <h5 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <SparklesIcon className="w-3.5 h-3.5 text-amber-400" />
            <span>Wskazówki Optymalizacyjne</span>
          </h5>
          <div className="space-y-2">
            {result.tips.map((tip, idx) => (
              <div
                key={idx}
                className="perf-tip flex gap-3 p-3 bg-white dark:bg-white/[0.03] rounded-xl border border-slate-200/70 dark:border-white/10 shadow-sm"
              >
                <span
                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md uppercase self-start shrink-0 ${
                    tip.impact === 'High' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-sky-500/10 text-sky-400 border border-sky-500/20'
                  }`}
                >
                  {tip.impact}
                </span>
                <p className="text-xs text-slate-700 dark:text-slate-200 font-medium leading-relaxed">{tip.text}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Insights */}
        <div className="space-y-2.5">
          <h5 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <BulbIcon className="w-3.5 h-3.5 text-sky-400" />
            <span>Wnioski i Potencjał</span>
          </h5>
          <div className="space-y-2">
            {result.insights.map((ins, idx) => (
              <div
                key={idx}
                className="perf-insight p-3 bg-white dark:bg-white/[0.03] rounded-xl border border-slate-200/70 dark:border-white/10 shadow-sm"
              >
                <p className="text-xs text-slate-700 dark:text-slate-200 font-medium flex gap-2">
                  <span className="text-[var(--hero-accent)] font-bold shrink-0">✦</span>
                  <span>{ins.text}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
