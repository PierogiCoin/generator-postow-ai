'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, SlidersHorizontal, CalendarCheck, ArrowRight, CheckCircle2 } from 'lucide-react';
import { scrollToAnchor, usePrefersReducedMotion } from '@/components/homeViewUtils';

export const HowItWorks: React.FC<{ onStart: () => void }> = ({ onStart }) => {
  const { t } = useTranslation();
  const reducedMotion = usePrefersReducedMotion();

  const steps = [
    {
      step: '01',
      icon: <SlidersHorizontal className="w-6 h-6 text-emerald-400" />,
      title: t('home.how_it_works.step1_title'),
      desc: t('home.how_it_works.step1_desc'),
      badge: t('home.how_it_works.step1_landing'),
      visual: (
        <div className="mt-4 p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-2 text-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span>Profil marki</span>
            <span className="text-emerald-400 font-semibold flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Aktywny
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[11px] font-medium">
              #Gastronomia
            </span>
            <span className="px-2 py-0.5 rounded bg-white/10 text-slate-300 text-[11px]">
              Ton: Przyjazny & Luźny
            </span>
          </div>
        </div>
      ),
    },
    {
      step: '02',
      icon: <Sparkles className="w-6 h-6 text-amber-400" />,
      title: t('home.how_it_works.step2_landing_title'),
      desc: t('home.how_it_works.step2_desc'),
      badge: t('home.how_it_works.step2_landing'),
      visual: (
        <div className="mt-4 p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-amber-400 font-mono text-[10px] uppercase font-bold">✨ Wygenerowano w 4.2s</span>
            <span className="text-[10px] text-slate-400">Instagram & Facebook</span>
          </div>
          <p className="text-slate-200 line-clamp-2 text-[11px] leading-relaxed font-sans">
            „Lunch czeka: krem z dyni + chrupiące risotto. Rezerwacja w DM...”
          </p>
        </div>
      ),
    },
    {
      step: '03',
      icon: <CalendarCheck className="w-6 h-6 text-sky-400" />,
      title: t('home.how_it_works.step4_title'),
      desc: t('home.how_it_works.step4_desc'),
      badge: t('home.how_it_works.step3_landing'),
      visual: (
        <div className="mt-4 p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-2 text-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span>Kalendarz publikacji</span>
            <span className="text-sky-400 font-medium text-[11px]">Tydzień gotowy</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 pt-1 text-center">
            <div className="p-1 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold">Pn 12:00</div>
            <div className="p-1 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold">Śr 16:30</div>
            <div className="p-1 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold">Pt 10:00</div>
          </div>
        </div>
      ),
    },
  ];

  return (
    <section
      id="how-it-works"
      className="landing-deferred scroll-mt-24 py-20 md:py-28 bg-[#050706] text-white border-t border-white/5 relative overflow-hidden"
    >
      {/* Subtle background glow */}
      <div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[350px] bg-[var(--hero-accent)]/5 rounded-full blur-3xl pointer-events-none"
        aria-hidden="true"
      />

      <div className="max-w-6xl mx-auto px-4 relative z-10">
        <div className="max-w-2xl mb-14">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--hero-accent)] flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('home.how_it_works.title')}</span>
          </p>
          <h2 className="mt-3 font-display text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight leading-tight">
            {t('home.how_it_works.landing_title')}
          </h2>
          <p className="mt-4 text-base md:text-lg text-slate-400 leading-relaxed">
            {t('home.how_it_works.subtitle')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
          {steps.map((item, idx) => (
            <div
              key={idx}
              className="relative rounded-2xl bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 hover:border-white/20 p-6 sm:p-7 flex flex-col justify-between transition-all duration-300 group hover:-translate-y-1 shadow-lg shadow-black/30"
            >
              <div className="flex items-center justify-between">
                <div className="p-3 rounded-xl bg-white/[0.05] border border-white/10 group-hover:border-[var(--hero-accent)]/40 transition-colors">
                  {item.icon}
                </div>
                <span className="font-display text-3xl sm:text-4xl font-extrabold text-white/10 group-hover:text-white/20 transition-colors select-none">
                  {item.step}
                </span>
              </div>

              <div className="mt-6 space-y-2 flex-1">
                <h3 className="font-display text-xl font-bold text-white tracking-tight group-hover:text-[var(--hero-accent)] transition-colors">
                  {item.title}
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  {item.desc}
                </p>
              </div>

              {item.visual}

              <div className="mt-4 pt-3 border-t border-white/5 text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--hero-accent)]" />
                <span>{item.badge}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col sm:flex-row items-center justify-between gap-6 p-6 rounded-2xl bg-gradient-to-r from-emerald-950/40 via-emerald-900/20 to-black border border-[var(--hero-accent)]/30">
          <div className="text-center sm:text-left">
            <h4 className="text-base sm:text-lg font-bold text-white">
              Gotowy, by sprawdzić to na własnej marce?
            </h4>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Wybierz branżę poniżej i odbierz darmowy pakiet startowy.
            </p>
          </div>
          <button
            type="button"
            onClick={() => scrollToAnchor('branze', reducedMotion)}
            className="px-6 py-3 rounded-xl bg-[var(--hero-accent)] hover:brightness-110 text-white font-bold text-sm shrink-0 flex items-center gap-2 active:scale-95 transition-all shadow-md shadow-emerald-500/20"
          >
            <span>Dopasuj branżę</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
};

export default HowItWorks;
