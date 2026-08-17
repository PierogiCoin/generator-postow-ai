"use client";

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { matchIndustryPack, getAllIndustryPacks, getGastroSubNiches, applySubNicheToPack, type IndustryPack } from '@/utils/industryPacks';
import { persistIndustryNiche } from '@/utils/nicheContext';
import { setUserNiche } from '@/utils/userNiche';
import { getUserIndustryIds, toggleUserIndustry, addUserIndustry, formatIndustriesLabel } from '@/utils/userIndustries';
import type { IndustrySubNicheDef, IndustryPackId } from '@/shared/industryPacks';
import { Utensils, Scissors, Rocket, ShoppingCart, Dumbbell, Shirt, BookOpen, Wallet, Plus, ArrowRight } from 'lucide-react';

const PACK_LUCIDE_ICONS: Record<string, React.ElementType> = {
  'pl-lokal': Utensils,
  'pl-uroda': Scissors,
  'pl-it': Rocket,
  'pl-ecommerce': ShoppingCart,
  'pl-fitness': Dumbbell,
  'pl-fashion': Shirt,
  'pl-edukacja': BookOpen,
  'pl-finanse': Wallet,
};

const UserIndustriesManager: React.FC<{ userId: string; onChange: () => void }> = ({ userId, onChange }) => {
  const packs = getAllIndustryPacks();
  const [selected, setSelected] = useState<IndustryPackId[]>(() => getUserIndustryIds(userId));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSelected(getUserIndustryIds(userId));
  }, [userId]);

  const handleToggle = async (id: IndustryPackId) => {
    setBusy(true);
    try {
      const next = await toggleUserIndustry(id, { userId, syncRemote: true });
      setSelected(next);
      onChange();
    } finally {
      setBusy(false);
    }
  };

  const label = formatIndustriesLabel(selected);

  return (
    <div className="flex flex-col gap-2.5" aria-label="Twoje branże">
      <p className="text-xs text-slate-400">
        {label
          ? <>Aktywne branże: <span className="font-semibold" style={{ color: 'var(--hero-accent)' }}>{label}</span>. Kliknij, żeby zmienić.</>
          : 'Zaznacz branże — treści i pomysły dopasują się do Twojego konta.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {packs.map((pack) => {
          const active = selected.includes(pack.id);
          const LucideIcon = PACK_LUCIDE_ICONS[pack.id];
          return (
            <button
              key={pack.id}
              type="button"
              disabled={busy}
              onClick={() => void handleToggle(pack.id)}
              aria-pressed={active}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border transition-colors disabled:opacity-50 ${
                active
                  ? 'text-[var(--hero-accent)] bg-[var(--hero-accent-soft)] border-[color-mix(in_srgb,var(--hero-accent)_40%,transparent)]'
                  : 'border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 bg-white/50 dark:bg-white/[0.03] hover:border-[color-mix(in_srgb,var(--hero-accent)_40%,transparent)] hover:text-[var(--hero-accent)]'
              }`}
            >
              {LucideIcon
                ? <LucideIcon className="w-3 h-3" aria-hidden />
                : <span aria-hidden className="text-xs">{pack.icon}</span>
              }
              {pack.name}
              {active
                ? <span className="size-3.5 text-[9px] font-black flex items-center justify-center" style={{ color: 'var(--hero-accent)' }}>✓</span>
                : <Plus className="w-3 h-3 opacity-50" aria-hidden />
              }
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const IndustryPacks: React.FC<{ niche: string; userId?: string | null }> = ({ niche, userId }) => {
  const router = useRouter();
  const [nicheTick, setNicheTick] = useState(0);

  const matched = matchIndustryPack(niche);
  const packs = matched ? [matched, ...getAllIndustryPacks().filter((p) => p.id !== matched.id)] : getAllIndustryPacks();
  const primary = packs[0];
  
  const [activeSub, setActiveSub] = useState<IndustrySubNicheDef | null>(null);
  const gastroSubs = primary.id === 'pl-lokal' || matched?.id === 'pl-lokal' ? getGastroSubNiches() : [];

  useEffect(() => {
    if (matched?.subNicheId) {
      const sub = getGastroSubNiches().find((s) => s.id === matched.subNicheId) ?? null;
      setActiveSub(sub);
    } else {
      setActiveSub(null);
    }
  }, [matched?.subNicheId, matched?.id]);

  const activePack: IndustryPack =
    activeSub && (matched?.id === 'pl-lokal' || primary.id === 'pl-lokal')
      ? applySubNicheToPack(matched?.id === 'pl-lokal' ? matched : primary, activeSub)
      : matched ?? primary;

  const topicIdeas = activePack.topicIdeas.slice(0, 8);

  const openPack = (pack: IndustryPack, topic?: string) => {
    const audience = persistIndustryNiche(pack, userId, niche);
    if (userId) {
      void addUserIndustry(pack.id, { userId, syncRemote: true });
    }
    const params = new URLSearchParams();
    if (topic) params.set('topic', topic);
    params.set('niche', pack.id);
    params.set('audience', audience);
    router.push(`/generator?${params.toString()}`);
  };

  return (
    <section className="flex flex-col gap-4" aria-label="Dla Twojej branży">
      <div>
        <p className="dash-kicker mb-1.5">Branże</p>
        <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
          Dla Twojej branży
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          {matched
            ? <>Gotowe formaty i pomysły dla: <span className="font-semibold" style={{ color: 'var(--hero-accent)' }}>{matched.subNicheLabel ? `${matched.name} · ${matched.subNicheLabel}` : matched.name}</span></>
            : 'Wybierz starter pack branżowy — temat, platforma i ton wypełnią się same.'}
        </p>
      </div>

      {userId && <UserIndustriesManager userId={userId} onChange={() => setNicheTick(n => n + 1)} />}

      <div key={nicheTick} className="grid-auto-fit-md">
        {packs.slice(0, 8).map((pack) => {
          const isPrimary = matched?.id === pack.id;
          const LucideIcon = PACK_LUCIDE_ICONS[pack.id];
          return (
            <button
              key={pack.id}
              type="button"
              onClick={() => openPack(pack)}
              className={`text-left p-5 border transition-colors group ${
                isPrimary
                  ? 'border-[color-mix(in_srgb,var(--hero-accent)_45%,transparent)] bg-[var(--hero-accent-soft)]'
                  : 'border-slate-200/80 dark:border-white/10 bg-white/70 dark:bg-[#0a1220]/70 hover:border-[color-mix(in_srgb,var(--hero-accent)_40%,transparent)]'
              }`}
            >
              <div
                className="size-9 border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/5 flex items-center justify-center mb-4"
                style={{ color: 'var(--hero-accent)' }}
              >
                {LucideIcon
                  ? <LucideIcon className="size-4" aria-hidden />
                  : <span aria-hidden className="text-sm">{pack.icon}</span>
                }
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">{pack.name}</h3>
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">
                {pack.description}
              </p>
              <span className="mt-4 inline-flex items-center gap-1 text-[11px] font-semibold" style={{ color: 'var(--hero-accent)' }}>
                Generuj posty <ArrowRight className="size-3" aria-hidden />
              </span>
            </button>
          );
        })}
      </div>

      {gastroSubs.length > 0 && (
        <div>
          <p className="dash-kicker mb-2">Typ lokalu</p>
          <div className="flex flex-wrap gap-2">
            {gastroSubs.map((sub) => {
              const selected = activeSub?.id === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => {
                    const next = selected ? null : sub;
                    setActiveSub(next);
                    if (next) {
                      const pack = applySubNicheToPack(
                        matched?.id === 'pl-lokal' ? matched! : primary,
                        next
                      );
                      persistIndustryNiche(pack, userId, niche);
                    } else if (matched) {
                      setUserNiche(matched.name, userId);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border transition-colors ${
                    selected
                      ? 'text-[var(--hero-accent)] bg-[var(--hero-accent-soft)] border-[color-mix(in_srgb,var(--hero-accent)_40%,transparent)]'
                      : 'border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 bg-white/50 dark:bg-white/[0.03] hover:border-[color-mix(in_srgb,var(--hero-accent)_40%,transparent)]'
                  }`}
                >
                  <span aria-hidden className="text-xs">{sub.icon}</span>
                  {sub.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Szybkie pomysły — klikalne pill buttons */}
      <div>
        <p className="dash-kicker mb-3">
          Szybkie pomysły{activeSub ? ` · ${activeSub.label}` : ''}
        </p>
        <div className="flex flex-wrap gap-2">
          {topicIdeas.map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => openPack(activePack, idea)}
              className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-[#0a1220]/70 text-slate-600 dark:text-slate-300 hover:border-[color-mix(in_srgb,var(--hero-accent)_40%,transparent)] hover:text-[var(--hero-accent)] transition-colors"
            >
              {idea.length > 56 ? `${idea.slice(0, 54)}…` : idea}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
