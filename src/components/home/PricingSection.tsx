'use client';

import React from 'react';
import { Check, ShieldCheck, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { UserPlan } from '@/types';
import { getPlanByUserPlan } from '@/config/subscriptionPlans';
import { supportMailto } from '@/config/contact';

interface PricingSectionProps {
  onStartFree: () => void;
  onStartCreator: () => void;
  onStartPro: () => void;
}

const AGENCY_MAIL = supportMailto('Agency AI Content Pro');

const freePlan = getPlanByUserPlan(UserPlan.Free);
const creatorPlan = getPlanByUserPlan(UserPlan.Creator);
const proPlan = getPlanByUserPlan(UserPlan.Pro);
const agencyPlan = getPlanByUserPlan(UserPlan.Agency);

export const PricingSection: React.FC<PricingSectionProps> = ({
  onStartFree,
  onStartCreator,
  onStartPro,
}) => {
  const { t, i18n } = useTranslation();
  const useEn = i18n.language?.startsWith('en');

  const plans = [
    {
      id: 'free',
      name: useEn ? freePlan.name : freePlan.namePl,
      price: '0 zł',
      period: 'na start',
      description: 'Przetestuj generator i stwórz swoje pierwsze posty bez żadnych zobowiązań.',
      features: [
        '50 darmowych kredytów na start',
        'Generator postów (LinkedIn, FB, IG)',
        'Głos marki (1 profil Brand Voice)',
        'Podstawowy kalendarz postów',
      ],
      cta: 'Rozpocznij za darmo',
      badge: null as string | null,
      highlighted: false,
    },
    {
      id: 'creator',
      name: useEn ? creatorPlan.name : creatorPlan.namePl,
      price: `${creatorPlan.pricePln} zł`,
      period: '/ miesiąc',
      description: 'Idealny dla twórców, freelancerów i właścicieli małych firm.',
      features: [
        '500 kredytów co miesiąc (~50 postów)',
        'Generator grafik FLUX Ultra w cenie',
        'Zaawansowany Brand Voice i Haczyki',
        'Inteligentny kalendarz i harmonogram',
        'Eksport i automatyczne formatowanie',
      ],
      cta: 'Wybieram Plan Creator',
      badge: 'NAJPOPULARNIEJSZY',
      highlighted: true,
    },
    {
      id: 'pro',
      name: useEn ? proPlan.name : proPlan.namePl,
      price: `${proPlan.pricePln} zł`,
      period: '/ miesiąc',
      description: 'Dla agencji, marek osobistych i intensywnego skalowania profilu.',
      features: [
        '1 500 kredytów co miesiąc (~150 postów)',
        'Nielimitowane profile marek (Multi-Brand)',
        'Generator wideo i karuzeli wieloslajdowych',
        'Dedykowany Strateg AI i audyt niszy',
        'Priorytetowe generowanie 24/7',
      ],
      cta: 'Wybieram Plan Pro',
      badge: null,
      highlighted: false,
    },
  ];

  const handleCta = (id: string) => {
    if (id === 'free') onStartFree();
    else if (id === 'creator') onStartCreator();
    else onStartPro();
  };

  return (
    <section id="cennik" className="scroll-mt-24 py-20 md:py-28 bg-[#050706] border-t border-white/5 text-white relative">
      <div className="max-w-6xl mx-auto px-4">
        <div className="max-w-2xl mb-14">
          <p
            className="text-[11px] font-extrabold uppercase tracking-[0.2em]"
            style={{ color: 'var(--hero-accent)' }}
          >
            Przejrzyste zasady
          </p>
          <h2 className="mt-2.5 font-display text-3xl sm:text-4xl md:text-5xl font-black tracking-tight">
            Inwestycja, która zwraca się <span className="text-[var(--hero-accent)]">po 1 nowym kliencie.</span>
          </h2>
          <p className="mt-3 text-slate-400 text-sm md:text-base leading-relaxed font-normal">
            Brak umów długoterminowych. Anulujesz w dowolnym momencie jednym kliknięciem.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 items-stretch">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className={`relative flex flex-col rounded-2xl border p-7 transition-all duration-300 ${
                plan.highlighted
                  ? 'border-2 border-[var(--hero-accent)] bg-gradient-to-b from-[var(--hero-accent)]/15 via-[#0a1210] to-[#080d0b] shadow-2xl shadow-[var(--hero-accent)]/15 md:-translate-y-2 z-10'
                  : 'border-white/10 bg-white/[0.02] hover:border-white/20'
              }`}
            >
              {plan.badge && (
                <span
                  className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-4 py-1 text-[10px] font-black uppercase tracking-widest text-white rounded-full shadow-md"
                  style={{ backgroundColor: 'var(--hero-accent)' }}
                >
                  ★ {plan.badge}
                </span>
              )}
              <h3 className="font-display text-2xl font-black text-white">{plan.name}</h3>
              <div className="mt-4 flex items-baseline gap-1.5 py-2 border-y border-white/5">
                <span className="text-4xl sm:text-5xl font-black text-white">{plan.price}</span>
                {plan.period && <span className="text-slate-400 text-xs font-semibold">{plan.period}</span>}
              </div>
              <p className="mt-4 text-xs sm:text-sm text-slate-400 min-h-[2.5rem] leading-relaxed">{plan.description}</p>
              
              <ul className="mt-6 space-y-3 flex-1">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-200">
                    <Check className="w-4 h-4 mt-0.5 shrink-0 text-[var(--hero-accent)]" />
                    <span className="leading-snug">{f}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => handleCta(plan.id)}
                className={`mt-8 w-full min-h-[46px] rounded-xl text-xs sm:text-sm font-extrabold transition-all shadow-md active:scale-[0.98] ${
                  plan.highlighted
                    ? 'text-white hover:brightness-110 shadow-emerald-500/25'
                    : 'border border-white/15 text-white hover:bg-white/10'
                }`}
                style={plan.highlighted ? { backgroundColor: 'var(--hero-accent)' } : undefined}
              >
                {plan.cta}
              </button>
            </div>
          ))}
        </div>

        <p className="mt-10 text-center text-xs text-slate-400 font-medium">
          {t('home.pricing.agency_footnote', { price: agencyPlan.pricePln })}{' '}
          <a href={AGENCY_MAIL} className="underline decoration-white/30 underline-offset-2 hover:text-white font-bold">
            {t('home.pricing.agency_cta', 'Porozmawiaj z nami')}
          </a>
        </p>

        <div className="mt-8 pt-6 border-t border-white/5 flex flex-wrap items-center justify-center gap-6 text-xs text-slate-400 font-medium">
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Płatności Stripe & BLIK (Faktura VAT 23%)
          </span>
          <span className="inline-flex items-center gap-2">
            <XCircle className="w-4 h-4 text-slate-500" />
            Anuluj subskrypcję w dowolnym momencie
          </span>
        </div>
      </div>
    </section>
  );
};

export default PricingSection;
