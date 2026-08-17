'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Star, CheckCircle2, Quote, Sparkles } from 'lucide-react';

export const TestimonialsSection: React.FC = () => {
  const { t } = useTranslation();

  const testimonials = [
    {
      name: t('home.testimonials.t1_name'),
      role: t('home.testimonials.t1_role'),
      quote: t('home.testimonials.t1_quote'),
      metric: t('home.testimonials.t1_metric'),
      initials: 'KW',
      gradient: 'from-pink-500 to-rose-500',
    },
    {
      name: t('home.testimonials.t2_name'),
      role: t('home.testimonials.t2_role'),
      quote: t('home.testimonials.t2_quote'),
      metric: t('home.testimonials.t2_metric'),
      initials: 'TK',
      gradient: 'from-sky-500 to-indigo-500',
    },
    {
      name: t('home.testimonials.t3_name'),
      role: t('home.testimonials.t3_role'),
      quote: t('home.testimonials.t3_quote'),
      metric: t('home.testimonials.t3_metric'),
      initials: 'MP',
      gradient: 'from-amber-500 to-emerald-500',
    },
    {
      name: t('home.testimonials.t4_name'),
      role: t('home.testimonials.t4_role'),
      quote: t('home.testimonials.t4_quote'),
      metric: t('home.testimonials.t4_metric'),
      initials: 'RD',
      gradient: 'from-emerald-500 to-teal-400',
    },
  ];

  return (
    <section
      id="testimonials"
      className="landing-deferred scroll-mt-24 py-20 md:py-28 bg-[#050706] text-white border-t border-white/5 relative overflow-hidden"
    >
      {/* Background ambient lighting */}
      <div
        className="absolute top-0 right-1/4 w-[500px] h-[300px] bg-emerald-500/5 rounded-full blur-3xl pointer-events-none"
        aria-hidden="true"
      />

      <div className="max-w-6xl mx-auto px-4 relative z-10">
        <div className="max-w-2xl mb-14">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--hero-accent)] flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('home.testimonials.kicker')}</span>
          </p>
          <h2 className="mt-3 font-display text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight leading-tight">
            {t('home.testimonials.title')}
          </h2>
          <p className="mt-4 text-base md:text-lg text-slate-400 leading-relaxed">
            {t('home.testimonials.subtitle')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {testimonials.map((item, idx) => (
            <div
              key={idx}
              className="relative rounded-2xl bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 hover:border-white/20 p-6 sm:p-8 flex flex-col justify-between transition-all duration-300 group shadow-lg shadow-black/20"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  {/* Rating Stars */}
                  <div className="flex items-center gap-1 text-amber-400">
                    {[...Array(5)].map((_, i) => (
                      <Star key={i} className="w-4 h-4 fill-amber-400" />
                    ))}
                  </div>

                  {/* Impact Metric Pill */}
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-[var(--hero-accent)]/15 border border-[var(--hero-accent)]/30 text-[var(--hero-accent)]">
                    {item.metric}
                  </span>
                </div>

                <div className="relative pt-2">
                  <Quote className="absolute -top-1 -left-2 w-6 h-6 text-white/10 pointer-events-none" />
                  <p className="text-sm sm:text-base text-slate-200 leading-relaxed pl-3 font-normal italic">
                    „{item.quote}”
                  </p>
                </div>
              </div>

              {/* Author footer */}
              <div className="mt-6 pt-4 border-t border-white/8 flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-full bg-gradient-to-tr ${item.gradient} p-0.5 shrink-0`}
                >
                  <div className="w-full h-full rounded-full bg-[#08120f] flex items-center justify-center text-xs font-bold text-white">
                    {item.initials}
                  </div>
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-bold text-white truncate">{item.name}</h3>
                    <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 fill-sky-400/20 shrink-0" />
                  </div>
                  <p className="text-xs text-slate-400 truncate">{item.role}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default TestimonialsSection;
