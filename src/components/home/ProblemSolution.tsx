'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { scrollToAnchor, usePrefersReducedMotion } from '@/components/homeViewUtils';

const PAIN_KEYS = ['pain_1', 'pain_2', 'pain_3'] as const;
const COMPARE_KEYS = [
  { before: 'compare_1_before', after: 'compare_1_after' },
  { before: 'compare_2_before', after: 'compare_2_after' },
  { before: 'compare_3_before', after: 'compare_3_after' },
] as const;

export const ProblemSolution: React.FC = () => {
  const { t } = useTranslation();
  const reducedMotion = usePrefersReducedMotion();

  const PAIN_POINTS = [
    {
      num: '01',
      title: 'Brak czasu na regularne postowanie',
      desc: 'Siedzisz wieczorem przed pustą kartką i zastanawiasz się, co wrzucić. Kończy się na publikacji raz w miesiącu albo losowym zdjęciu bez strategii.',
      highlight: '90% profili umiera z braku regularności',
    },
    {
      num: '02',
      title: 'Sztuczne, „botowe” posty z ChatGPT',
      desc: '„W dzisiejszym dynamicznym świecie...” – Twoi odbiorcy natychmiast wyczuwają szablonowe teksty z darmowych AI. Tracisz zaufanie i status eksperta.',
      highlight: 'Zero zaangażowania i komentarzy',
    },
    {
      num: '03',
      title: 'Kosztowne agencje i brak kontroli',
      desc: 'Płacisz 2 500 – 4 000 zł miesięcznie agencji, która nie rozumie specyfiki Twojej branży i wymaga tygodniowych akceptacji każdego zdania.',
      highlight: 'Wysokie koszty stałe bez gwarancji ROI',
    },
  ];

  const COMPARISONS = [
    {
      label: 'Pisanie postów',
      before: '2-3 godziny męczarni, szukania inspiracji i pisania od zera.',
      after: '30 sekund: gotowy post z haczykiem, rozwinięciem i CTA.',
    },
    {
      label: 'Jakość i Ton',
      before: 'Generyczne teksty brzmiące jak encyklopedia lub korpo-żargon.',
      after: 'Dopasowany Brand Voice — teksty w 100% w Twoim stylu i branży.',
    },
    {
      label: 'Grafiki i Format',
      before: 'Szukanie na stockach lub zabawa w Canvie przez kolejne 40 minut.',
      after: 'Dopasowana grafika FLUX Ultra generowana wprost do posta.',
    },
    {
      label: 'Planowanie',
      before: 'Chaos, przypomnienia w telefonie i brak spójnej strategii.',
      after: 'Automatyczny kalendarz na 30 dni w przód za 1 kliknięciem.',
    },
  ];

  return (
    <section
      id="problem"
      className="landing-deferred scroll-mt-24 py-20 md:py-28 bg-[#050706] text-white border-t border-white/5 relative overflow-hidden"
    >
      <div className="max-w-6xl mx-auto px-4 relative z-10">
        <div className="max-w-2xl">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[var(--hero-accent)]">
            Dlaczego większość profili nie sprzedaje?
          </p>
          <h2 className="mt-3 font-display text-3xl sm:text-4xl md:text-5xl font-black tracking-tight leading-tight">
            Social media powinny przynosić klientów, <span className="text-slate-400 font-medium">a nie pożerać Twój wolny czas.</span>
          </h2>
          <p className="mt-4 text-base md:text-lg text-slate-400 leading-relaxed font-normal">
            Tworzenie treści to pełnoetatowa praca: strategia, copy, grafika, formatowanie pod algorytmy. Jeśli prowadzisz firmę, nie masz na to 20 godzin w tygodniu.
          </p>
        </div>

        {/* 3 Pain Cards */}
        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
          {PAIN_POINTS.map((item) => (
            <div
              key={item.num}
              className="p-6 sm:p-7 rounded-2xl bg-white/[0.02] border border-white/8 hover:border-white/20 transition-all flex flex-col justify-between"
            >
              <div>
                <span className="font-mono text-2xl font-black text-rose-500/70">
                  {item.num}
                </span>
                <h3 className="mt-3 text-lg font-bold text-white tracking-tight">{item.title}</h3>
                <p className="mt-2.5 text-sm text-slate-400 leading-relaxed font-normal">{item.desc}</p>
              </div>
              <div className="mt-6 pt-4 border-t border-white/5">
                <span className="text-xs font-semibold text-rose-400/90 flex items-center gap-1.5">
                  ⚠️ {item.highlight}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Before vs After Transformation Table */}
        <div className="mt-20 border-t border-white/10 pt-14">
          <div className="max-w-2xl mb-8">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[var(--hero-accent)]">
              Transformacja
            </p>
            <h3 className="mt-2 font-display text-2xl md:text-3xl font-black tracking-tight">
              Zobacz różnicę: Tradycyjna męka vs Studio AI Content Pro
            </h3>
          </div>

          <div className="overflow-hidden rounded-2xl border border-white/10 divide-y divide-white/10 bg-[#080d0b]">
            <div className="hidden sm:grid grid-cols-12 bg-black/40">
              <div className="col-span-3 px-5 py-3 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
                Obszar
              </div>
              <div className="col-span-4 px-5 py-3 text-[11px] font-bold uppercase tracking-[0.16em] text-rose-400/90 border-l border-white/10">
                ❌ Zwykłe pisanie / ChatGPT
              </div>
              <div className="col-span-5 px-5 py-3 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-400 bg-[var(--hero-accent)]/10 border-l border-white/10">
                ✨ Z AI Content Pro
              </div>
            </div>

            {COMPARISONS.map((row) => (
              <div key={row.label} className="grid grid-cols-1 sm:grid-cols-12 divide-y sm:divide-y-0 sm:divide-x divide-white/10 text-sm">
                <div className="sm:col-span-3 px-5 py-4 font-bold text-white bg-white/[0.01]">
                  {row.label}
                </div>
                <div className="sm:col-span-4 px-5 py-4 text-slate-400 leading-relaxed font-normal">
                  <span className="sm:hidden block text-xs font-bold text-rose-400 mb-1">❌ Przed:</span>
                  {row.before}
                </div>
                <div className="sm:col-span-5 px-5 py-4 text-slate-100 bg-[var(--hero-accent)]/[0.04] leading-relaxed font-medium">
                  <span className="sm:hidden block text-xs font-bold text-emerald-400 mb-1">✨ Po:</span>
                  {row.after}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-8 flex justify-center sm:justify-start">
            <button
              type="button"
              onClick={() => scrollToAnchor('cennik', reducedMotion)}
              className="inline-flex items-center gap-2 text-sm font-bold text-[var(--hero-accent)] hover:brightness-125 transition-all group"
            >
              <span>Sprawdź proste plany cenowe bez ukrytych opłat</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
