'use client';

/**
 * Lejek konwersji: wybór branż → zapis → signup / dashboard.
 * Używany jako krok „dopasuj do siebie” po problemie i rozwiązaniu.
 */

import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ModernButton } from './ui';
import { setUserNiche } from '../utils/userNiche';
import { getAllIndustryPacks, type IndustryPackId } from '../utils/industryPacks';
import {
  getPendingIndustryIds,
  getUserIndustryIds,
  setPendingCustomIndustry,
  setPendingIndustryIds,
  setUserIndustryIds,
} from '../utils/userIndustries';

const VISIBLE_PACK_COUNT = 12;

const primaryCtaClass =
  'rounded-lg px-8 py-3.5 !bg-[var(--hero-accent)] ![background-image:none] hover:brightness-110 text-white font-semibold shadow-none focus:!ring-[var(--hero-accent)]';

export interface IndustryFunnelHeroProps {
  reducedMotion: boolean;
  isLoggedIn: boolean;
  userId?: string | null;
  onContinue: (selectedIds: IndustryPackId[], customIndustry: string) => void;
}

export const IndustryFunnelHero: React.FC<IndustryFunnelHeroProps> = ({
  isLoggedIn,
  userId,
  onContinue,
}) => {
  const { t } = useTranslation();
  const packs = useMemo(() => getAllIndustryPacks(), []);

  const [selected, setSelected] = useState<IndustryPackId[]>(() => {
    if (userId) {
      const saved = getUserIndustryIds(userId);
      if (saved.length > 0) return saved;
    }
    const pending = getPendingIndustryIds();
    return pending;
  });
  const [customIndustry, setCustomIndustry] = useState('');
  const [saving, setSaving] = useState(false);
  const [showAllPacks, setShowAllPacks] = useState(false);

  const toggle = (id: IndustryPackId) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleContinue = async () => {
    if (selected.length === 0 && !customIndustry.trim()) return;
    setSaving(true);
    try {
      if (isLoggedIn && userId) {
        await setUserIndustryIds(selected, { userId, syncRemote: true });
        if (customIndustry.trim()) setUserNiche(customIndustry.trim(), userId);
      } else {
        setPendingIndustryIds(selected);
        setPendingCustomIndustry(customIndustry);
        await setUserIndustryIds(selected, { syncRemote: false });
      }
      onContinue(selected, customIndustry.trim());
    } finally {
      setSaving(false);
    }
  };

  const selectedPacks = useMemo(
    () => packs.filter((p) => selected.includes(p.id)),
    [packs, selected]
  );
  const visiblePacks = useMemo(() => {
    if (showAllPacks) return packs;
    const featured = packs.slice(0, VISIBLE_PACK_COUNT);
    const extraSelected = packs.filter(
      (p) => selected.includes(p.id) && !featured.some((f) => f.id === p.id)
    );
    return [...featured, ...extraSelected];
  }, [packs, selected, showAllPacks]);
  const hiddenCount = Math.max(0, packs.length - VISIBLE_PACK_COUNT);
  const canContinue = selected.length > 0 || Boolean(customIndustry.trim());

  return (
    <section id="branze" className="relative scroll-mt-24 py-20 md:py-28 overflow-hidden bg-[#050706] text-white">
      <div className="relative z-10 max-w-6xl mx-auto px-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--hero-accent)]">
          {t('home.funnel.kicker')}
        </p>
        <h2 className="mt-3 font-display text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight leading-tight max-w-2xl">
          {t('home.funnel.title')}
        </h2>
        <p className="mt-4 text-base md:text-lg text-slate-400 max-w-xl leading-relaxed">
          {t('home.funnel.subtitle')}
        </p>

        <div
          className="mt-10 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5 text-left"
          role="group"
          aria-label={t('home.funnel.pick_label')}
        >
          {visiblePacks.map((pack) => {
            const active = selected.includes(pack.id);
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => toggle(pack.id)}
                aria-pressed={active}
                className={`relative p-4 rounded-xl border transition-colors flex flex-col justify-between group ${
                  active
                    ? 'border-[var(--hero-accent)] bg-emerald-950/40 text-white ring-1 ring-[var(--hero-accent)]'
                    : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07] hover:border-white/20 text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between w-full mb-3">
                  <span className="text-2xl" aria-hidden="true">
                    {pack.icon}
                  </span>
                  <div
                    className={`w-5 h-5 rounded-md flex items-center justify-center text-xs font-bold transition-colors ${
                      active
                        ? 'bg-[var(--hero-accent)] text-slate-950'
                        : 'border border-white/20 text-transparent group-hover:border-white/40'
                    }`}
                  >
                    ✓
                  </div>
                </div>
                <div>
                  <h3 className="font-semibold text-sm text-white">{pack.name}</h3>
                  <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">
                    {pack.nicheKeywords.slice(0, 2).join(', ')}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {!showAllPacks && hiddenCount > 0 && (
          <div className="mt-4">
            <button
              type="button"
              onClick={() => setShowAllPacks(true)}
              className="text-sm font-semibold text-slate-400 hover:text-white transition-colors"
            >
              {t('home.funnel.show_all', { count: hiddenCount })}
            </button>
          </div>
        )}

        <div className="mt-5 max-w-xl">
          <input
            type="text"
            placeholder={t('home.funnel.custom_placeholder')}
            value={customIndustry}
            onChange={(e) => setCustomIndustry(e.target.value)}
            className="w-full px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.04] text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[var(--hero-accent)] focus:ring-1 focus:ring-[var(--hero-accent)] transition-all"
          />
        </div>

        <p className="mt-4 text-xs text-slate-400">{t('home.funnel.multi_hint')}</p>

        {canContinue && selectedPacks[0] && (
          <div className="mt-8 p-5 sm:p-6 rounded-2xl border border-white/10 bg-white/[0.03] max-w-2xl text-left space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--hero-accent)]">
              {t('home.funnel.sample_promise', { name: selectedPacks[0].name })}
            </p>
            <p className="text-sm font-medium text-white leading-relaxed">
              {selectedPacks[0].topicIdeas[0]}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {selectedPacks[0].nicheKeywords.slice(0, 4).map((kw: string) => (
                <span key={kw} className="text-[11px] text-slate-500 font-medium">
                  #{kw.replace(/\s+/g, '')}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="mt-9 flex flex-col items-start gap-3">
          <ModernButton
            variant="primary"
            size="lg"
            onClick={() => void handleContinue()}
            disabled={!canContinue || saving}
            className={`${primaryCtaClass} w-full sm:w-auto disabled:opacity-40 disabled:hover:brightness-100 transition-all`}
          >
            {saving
              ? t('home.funnel.saving')
              : isLoggedIn
                ? t('home.funnel.cta_logged_in')
                : t('home.funnel.cta')}
          </ModernButton>

          <p className="text-xs text-slate-500 max-w-md leading-relaxed">
            {t('home.funnel.proof')}
          </p>
        </div>
      </div>
    </section>
  );
};
