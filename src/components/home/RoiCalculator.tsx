'use client';

import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(useGSAP, ScrollTrigger);

interface RoiCalculatorProps {
  onStart: () => void;
}

export const RoiCalculator: React.FC<RoiCalculatorProps> = ({ onStart }) => {
  const { t } = useTranslation();
  const sectionRef = useRef<HTMLElement>(null);
  const hoursValueRef = useRef<HTMLSpanElement>(null);
  const moneyValueRef = useRef<HTMLSpanElement>(null);
  const [postsPerWeek, setPostsPerWeek] = useState<number>(5);

  const hoursPerPostManually = 1.5;
  const hoursWithAI = 0.1;
  const monthlyPosts = postsPerWeek * 4.3;

  const manualHoursMonthly = Math.round(monthlyPosts * hoursPerPostManually);
  const aiHoursMonthly = Math.round(monthlyPosts * hoursWithAI);
  const hoursSavedMonthly = Math.max(1, manualHoursMonthly - aiHoursMonthly);

  const freelancerCostPerPost = 60;
  const moneySavedMonthly = Math.round(monthlyPosts * freelancerCostPerPost);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add(
        {
          reduceMotion: '(prefers-reduced-motion: reduce)',
          canAnimate: '(prefers-reduced-motion: no-preference)',
        },
        (context) => {
          if (context.conditions?.reduceMotion) {
            gsap.set('.roi-reveal', { autoAlpha: 1, y: 0 });
            return;
          }

          gsap.from('.roi-reveal', {
            autoAlpha: 0,
            y: 32,
            duration: 0.7,
            ease: 'power2.out',
            stagger: 0.12,
            scrollTrigger: {
              trigger: sectionRef.current,
              start: 'top 72%',
              toggleActions: 'play none none none',
            },
          });
        }
      );

      return () => mm.revert();
    },
    { scope: sectionRef }
  );

  useGSAP(
    () => {
      const hoursEl = hoursValueRef.current;
      const moneyEl = moneyValueRef.current;
      if (!hoursEl || !moneyEl) return;

      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduceMotion) {
        hoursEl.textContent = String(hoursSavedMonthly);
        moneyEl.textContent = moneySavedMonthly.toLocaleString('pl-PL');
        return;
      }

      const hoursState = { value: Number(hoursEl.dataset.value || 0) };
      const moneyState = { value: Number(moneyEl.dataset.value || 0) };

      gsap.to(hoursState, {
        value: hoursSavedMonthly,
        duration: 0.55,
        ease: 'power2.out',
        onUpdate: () => {
          const next = Math.round(hoursState.value);
          hoursEl.textContent = String(next);
          hoursEl.dataset.value = String(next);
        },
      });

      gsap.to(moneyState, {
        value: moneySavedMonthly,
        duration: 0.55,
        ease: 'power2.out',
        onUpdate: () => {
          const next = Math.round(moneyState.value);
          moneyEl.textContent = next.toLocaleString('pl-PL');
          moneyEl.dataset.value = String(next);
        },
      });
    },
    { dependencies: [hoursSavedMonthly, moneySavedMonthly], scope: sectionRef }
  );

  return (
    <section
      ref={sectionRef}
      className="py-20 md:py-28 relative overflow-hidden bg-[#050706] border-y border-white/10 text-white"
    >
      <div className="relative z-10 max-w-6xl mx-auto px-4">
        <div className="roi-reveal max-w-2xl space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--hero-accent)]">
            {t('home.roi.kicker')}
          </p>
          <h2 className="font-display text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight leading-tight">
            {t('home.roi.title')}
          </h2>
          <p className="text-slate-400 text-base md:text-lg leading-relaxed">
            {t('home.roi.subtitle')}
          </p>
        </div>

        <div className="roi-reveal mt-12 p-6 sm:p-8 rounded-2xl bg-white/[0.03] border border-white/10 space-y-8 max-w-3xl">
          <div className="space-y-4">
            <div className="flex justify-between items-center gap-4 text-sm font-semibold">
              <span className="text-slate-300">{t('home.roi.slider_label')}</span>
              <span className="text-lg font-extrabold text-[var(--hero-accent)] font-display shrink-0">
                {postsPerWeek} {t('home.roi.posts_unit')}
              </span>
            </div>

            <input
              type="range"
              min="1"
              max="20"
              value={postsPerWeek}
              onChange={(e) => setPostsPerWeek(Number(e.target.value))}
              className="w-full h-2 rounded-lg bg-slate-800 appearance-none cursor-pointer accent-[var(--hero-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--hero-accent)]/50"
            />

            <div className="flex justify-between text-xs text-slate-500 font-medium">
              <span>1</span>
              <span>10</span>
              <span>20</span>
            </div>
            <p className="text-sm text-slate-400">{t('home.roi.consequence')}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left">
            <div className="p-5 rounded-xl border border-[var(--hero-accent)]/25 bg-[var(--hero-accent)]/5 space-y-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {t('home.roi.hours_label')}
              </span>
              <div className="text-3xl sm:text-4xl font-extrabold text-white font-display">
                ~<span ref={hoursValueRef} data-value="0">
                  0
                </span>
                h <span className="text-xs font-medium text-slate-400">/ {t('home.roi.per_month')}</span>
              </div>
              <p className="text-xs text-slate-400">
                {t('home.roi.hours_desc', {
                  days: Math.round((hoursSavedMonthly / 8) * 10) / 10,
                })}
              </p>
            </div>

            <div className="p-5 rounded-xl border border-white/10 space-y-2 opacity-80">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {t('home.roi.money_label')}
              </span>
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-200 font-display">
                ~<span ref={moneyValueRef} data-value="0">
                  0
                </span>{' '}
                zł <span className="text-xs font-medium text-slate-400">/ {t('home.roi.per_month')}</span>
              </div>
              <p className="text-xs text-slate-400">{t('home.roi.money_desc')}</p>
            </div>
          </div>

          <div className="pt-4 border-t border-white/10 space-y-3">
            <p className="text-slate-400 text-sm">{t('home.roi.cta_note')}</p>
            <button
              type="button"
              onClick={onStart}
              className="bg-[var(--hero-accent)] hover:brightness-110 text-white font-semibold px-8 py-3 rounded-lg transition-[filter,transform] active:scale-[0.98]"
            >
              {t('home.hero.cta_try')}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
