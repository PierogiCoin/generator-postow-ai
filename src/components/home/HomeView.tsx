'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/contexts/AuthContext';
import { useUIStore } from '@/stores/uiStore';
import { UserPlan } from '@/types';
import { setPendingCheckoutPlan } from '@/services/paymentService';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Star,
  Sparkles,
  Check,
  Copy,
  CheckCircle2,
  Heart,
  MessageCircle,
  Share2,
  Bookmark,
  Zap,
  ShieldCheck,
} from 'lucide-react';
import { ChevronDownIcon } from '@/components/icons/ChevronDownIcon';
import { MenuIcon } from '@/components/icons/MenuIcon';
import { ModernButton } from '@/components/ui';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import {
  usePrefersReducedMotion,
  useSEO,
  scrollToAnchor,
  useScrollPosition,
} from '@/components/homeViewUtils';
import type { IndustryPackId } from '@/utils/industryPacks';

const ProblemSolution = dynamic(() =>
  import('@/components/home/ProblemSolution').then((m) => ({ default: m.ProblemSolution }))
);
const HowItWorks = dynamic(() =>
  import('@/components/home/HowItWorks').then((m) => ({ default: m.HowItWorks }))
);
const IndustryFunnelHero = dynamic(() =>
  import('@/components/IndustryFunnelHero').then((m) => ({ default: m.IndustryFunnelHero }))
);
const RoiCalculator = dynamic(() =>
  import('@/components/home/RoiCalculator').then((m) => ({ default: m.RoiCalculator }))
);
const TestimonialsSection = dynamic(() =>
  import('@/components/home/TestimonialsSection').then((m) => ({ default: m.TestimonialsSection }))
);
const PricingSection = dynamic(() =>
  import('@/components/home/PricingSection').then((m) => ({ default: m.PricingSection }))
);

interface HomeViewProps {}

const primaryCtaClass =
  'rounded-lg px-8 py-3.5 !bg-[var(--hero-accent)] ![background-image:none] hover:brightness-110 text-white font-semibold shadow-none focus:!ring-[var(--hero-accent)]';

const ScrollProgressBar: React.FC = () => {
  const { progress } = useScrollPosition();

  return (
    <div className="fixed top-0 left-0 right-0 h-0.5 z-[60] pointer-events-none">
      <div
        className="h-full transition-[width] duration-75 ease-out"
        style={{ width: `${progress}%`, backgroundColor: 'var(--hero-accent)' }}
      />
    </div>
  );
};

const LandingNav: React.FC<{ onSignup: () => void; onLogin: () => void; isLoggedIn: boolean }> = ({
  onSignup,
  onLogin,
  isLoggedIn,
}) => {
  const { t } = useTranslation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { scrollY } = useScrollPosition();
  const scrolled = scrollY > 20;

  const items = [
    { label: t('home.journey.nav_problem'), id: 'problem' },
    { label: t('home.how_it_works.title'), id: 'how-it-works' },
    { label: t('home.journey.nav_industries'), id: 'branze' },
    { label: t('home.testimonials.kicker'), id: 'testimonials' },
    { label: t('home.nav.pricing'), id: 'cennik' },
    { label: t('home.nav.faq'), id: 'faq' },
  ];

  const handleNavClick = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setMobileOpen(false);
  };

  return (
    <nav
      className={`sticky top-0 z-40 transition-all duration-300 ${
        scrolled
          ? 'border-b border-[var(--hero-accent)]/25 bg-[#050706]/92 backdrop-blur-xl shadow-lg shadow-black/20'
          : 'border-b border-white/5 bg-[#050706]/75 backdrop-blur-md'
      }`}
      aria-label={t('home.nav.ariaLabel')}
    >
      <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="font-display text-base font-bold tracking-tight text-white shrink-0 hover:opacity-90 transition-opacity flex items-center gap-2"
        >
          <span className="w-6 h-6 rounded-md bg-[var(--hero-accent)] flex items-center justify-center text-slate-950 font-black text-xs">
            AI
          </span>
          <span>{t('home.hero.brand')}</span>
        </button>
        <div className="hidden md:flex items-center gap-1">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden md:flex items-center gap-3">
            <LanguageSwitcher />
            {!isLoggedIn && (
              <button
                type="button"
                onClick={onLogin}
                className="px-3 py-1.5 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
              >
                {t('header.login')}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="md:hidden p-1.5 text-slate-400 hover:text-white transition-colors"
            aria-label={t('home.nav.openMenu')}
            aria-expanded={mobileOpen}
            aria-controls="landing-mobile-menu"
          >
            <MenuIcon className="w-5 h-5" />
          </button>
          <ModernButton
            variant="primary"
            size="sm"
            onClick={onSignup}
            className="!bg-[var(--hero-accent)] ![background-image:none] hover:brightness-110 text-white text-xs font-bold rounded-lg px-3.5 py-2 shrink-0 active:scale-95 transition-all shadow-sm"
          >
            <span className="sm:hidden">{t('home.nav.cta_short')}</span>
            <span className="hidden sm:inline">{t(isLoggedIn ? 'home.journey.nav_app' : 'home.hero.cta_try')}</span>
          </ModernButton>
        </div>
      </div>

      {mobileOpen && (
        <div
          id="landing-mobile-menu"
          className="md:hidden border-t border-white/5 bg-[#07090c]/95 backdrop-blur-xl animate-fade-in"
        >
          <div className="max-w-6xl mx-auto px-4 py-3 flex flex-col gap-1">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className="px-3 py-2 text-sm font-semibold text-slate-400 hover:text-white transition-colors text-left"
              >
                {item.label}
              </button>
            ))}
            {!isLoggedIn && (
              <button
                type="button"
                onClick={() => {
                  onLogin();
                  setMobileOpen(false);
                }}
                className="px-3 py-2 text-sm font-semibold text-slate-400 hover:text-white transition-colors text-left"
              >
                {t('header.login')}
              </button>
            )}
            <div className="flex items-center gap-4 px-3 pt-2 mt-1 border-t border-white/5">
              <LanguageSwitcher />
            </div>
          </div>
        </div>
      )}
    </nav>
  );
};

const DEMO_EXAMPLES = [
  {
    id: 'instagram',
    label: 'Instagram',
    badge: 'Post & Karuzela',
    metric: '+340% zaangażowania',
    author: 'studio_piekna_pro',
    authorName: 'Studio Piękna & Hair Spa',
    platformIcon: '📸',
    imageGradient: 'from-amber-600/30 via-rose-500/20 to-purple-600/30',
    imageTag: 'Metamorfoza · Jesień 2026',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    badge: 'Lokalny / Gastronomia',
    metric: '28 rezerwacji w weekend',
    author: 'Trattoria Bella Vista',
    authorName: 'Trattoria Bella Vista Warszawa',
    platformIcon: '👥',
    imageGradient: 'from-orange-600/30 via-amber-500/20 to-red-600/30',
    imageTag: 'Menu Szefa Kuchni',
  },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    badge: 'B2B & Ekspert',
    metric: '14 leadów / 1 post',
    author: 'Tomasz Nowak',
    authorName: 'Tomasz Nowak · Founder & Growth Advisor',
    platformIcon: '💼',
    imageGradient: 'from-blue-600/30 via-sky-500/20 to-indigo-600/30',
    imageTag: 'Strategia Wzrostu 2026',
  },
] as const;

const HeroLiveDemoWidget: React.FC<{ onGenerate: (topic: string) => void }> = ({ onGenerate }) => {
  const { t } = useTranslation();
  const [sampleIdx, setSampleIdx] = useState(0);
  const [copied, setCopied] = useState(false);

  const examples = DEMO_EXAMPLES.map((platform, i) => {
    const n = i + 1;
    return {
      ...platform,
      topic: t(`home.hero.demo_topic_${n}`, {
        defaultValue: i === 0 
          ? 'Jesienna metamorfoza włosów i regeneracja po lecie' 
          : i === 1 
          ? 'Nowe menu weekendowe: krem z borowików i świeża pasta truflowa' 
          : 'Jak zautomatyzować marketing w firmie i odzyskać 15 godzin w tygodniu'
      }),
      content: t(`home.hero.demo_post_${n}`, {
        defaultValue: i === 0
          ? 'Twoje włosy po lecie są suche i łamliwe? 🍂\n\nWiększość osób myśli, że wystarczy zwykła maska z drogerii. W rzeczywistości wypłukany pigment i rozchylona łuska potrzebują natychmiastowej rekonstrukcji molekularnej.\n\nW tym tygodniu do każdej koloryzacji dodajemy rytuał nawilżający gratis! Zostały tylko 3 wolne terminy na weekend.'
          : i === 1
          ? 'Nie masz ochoty gotować w ten weekend? 🍝\n\nNasz szef kuchni właśnie wyciągnął z pieca pachnącą focaccię z rozmarynem, a w garnku pyrkocze krem z leśnych borowików z oliwą truflową.\n\nNapisz do nas w wiadomości prywatnej, zarezerwuj stolik na piątek/sobotę i odbierz deser Tiramisu w prezencie!'
          : 'Przestań spędzać 3 godziny nad każdym pojedynczym postem w social media. 📉\n\nNajczęstszy błąd małych firm i ekspertów: próba bycia jednocześnie copywriterem, grafikiem i strategiem.\n\nOto prosty framework 3 kroków, dzięki któremu tworzymy miesięczny harmonogram treści w zaledwie 25 minut:'
      }),
      hashtags: t(`home.hero.demo_hashtags_${n}`, {
        defaultValue: i === 0
          ? '#salonfryzjerski #pielegnacjawlosow #warszawa #metamorfoza #haircare'
          : i === 1
          ? '#restauracjawarszawa #wloskiejedzenie #obiad #kolacjawsieci #foodie'
          : '#b2bmarketing #automatyzacja #produktywnosc #zarzadzanie #growth'
      }),
    };
  });
  const current = examples[sampleIdx] ?? examples[0];

  const handleCopy = () => {
    if (!current) return;
    const fullText = `${current.content}\n\n${current.hashtags}`;
    void navigator.clipboard.writeText(fullText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative w-full max-w-xl mx-auto lg:mx-0 text-left group">
      {/* Ambient glow effects */}
      <div
        className="absolute -inset-1.5 rounded-3xl opacity-60 blur-2xl group-hover:opacity-85 transition-opacity duration-500 pointer-events-none"
        style={{
          background:
            sampleIdx === 0
              ? 'linear-gradient(135deg, rgba(236,72,153,0.4), rgba(168,85,247,0.2) 40%, rgba(245,158,11,0.25))'
              : sampleIdx === 1
              ? 'linear-gradient(135deg, rgba(59,130,246,0.4), rgba(16,185,129,0.2) 40%, rgba(249,115,22,0.25))'
              : 'linear-gradient(135deg, rgba(14,165,233,0.4), rgba(99,102,241,0.2) 40%, rgba(20,184,166,0.25))',
        }}
        aria-hidden="true"
      />

      {/* Ready post surface */}
      <div className="ready-post-card relative rounded-2xl bg-[var(--landing-surface-raised)] border border-[var(--landing-border)] backdrop-blur-2xl shadow-2xl overflow-hidden">
        {/* Titlebar with platform indicator */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-white/10 bg-black/50">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
            </div>
            <span className="ml-2 text-[11px] font-mono tracking-wider text-slate-300 font-semibold flex items-center gap-1.5">
              <span>{current.platformIcon}</span>
              <span>Podgląd natywny {current.label}</span>
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--landing-accent)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--landing-accent)]" aria-hidden="true" />
              Gotowe do publikacji
            </span>
            <span className="text-[10px] font-semibold text-slate-400">{current.metric}</span>
          </div>
        </div>

        {/* Platform Selector Tabs */}
        <div className="px-4 sm:px-5 pt-3 pb-2.5 flex items-center justify-between border-b border-white/5 bg-white/[0.02]">
          <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar" role="tablist">
            {examples.map((example, i) => {
              const active = sampleIdx === i;
              return (
                <button
                  key={example.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSampleIdx(i)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 ${
                    active
                      ? 'bg-[var(--hero-accent)] text-white shadow-md shadow-[var(--hero-accent)]/20'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span>{example.platformIcon}</span>
                  <span>{example.label}</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded font-medium ${active ? 'bg-black/30 text-white' : 'bg-white/10 text-slate-400'}`}>
                    {example.badge}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="hidden sm:flex items-center gap-1 text-xs text-slate-400 hover:text-white px-2.5 py-1 rounded-lg hover:bg-white/5 transition-colors font-medium shrink-0 ml-2"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400 text-[11px] font-bold">{t('home.hero.copied', 'Skopiowano!')}</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span className="text-[11px]">{t('home.hero.copy_post', 'Kopiuj')}</span>
              </>
            )}
          </button>
        </div>

        {/* NATIVE SOCIAL FEED MOCKUP */}
        <div className="p-4 sm:p-5">
          {/* INSTAGRAM MOCKUP */}
          {current.id === 'instagram' && (
            <div className="rounded-xl border border-white/10 bg-black/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full p-[2px] bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600">
                    <div className="w-full h-full rounded-full bg-[#121212] flex items-center justify-center text-[10px] font-bold text-white">
                      SP
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center gap-1 text-xs font-bold text-white">
                      <span>{current.author}</span>
                      <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 fill-sky-400/20" />
                    </div>
                    <p className="text-[10px] text-slate-400 font-normal">Oryginalne audio · Sponsorowane</p>
                  </div>
                </div>
                <span className="text-slate-400 text-sm font-bold">•••</span>
              </div>

              {/* Graphic Mockup Frame */}
              <div className={`relative w-full h-44 rounded-lg bg-gradient-to-br ${current.imageGradient} border border-white/10 flex flex-col items-center justify-center p-4 text-center overflow-hidden`}>
                <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-black/60 backdrop-blur-md text-[10px] font-semibold text-white">
                  1/4
                </div>
                <Sparkles className="w-8 h-8 text-amber-300/80 mb-2" />
                <p className="text-xs font-extrabold uppercase tracking-wider text-white drop-shadow-md">
                  {current.imageTag}
                </p>
                <p className="text-[11px] text-slate-200 mt-1 max-w-xs font-medium">
                  {current.topic}
                </p>
                <div className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded bg-[var(--hero-accent)] text-white text-[10px] font-bold">
                  FLUX Pro AI
                </div>
              </div>

              {/* Action bar */}
              <div className="flex items-center justify-between text-white text-xs pt-1">
                <div className="flex items-center gap-3.5">
                  <Heart className="w-5 h-5 text-rose-500 fill-rose-500" />
                  <MessageCircle className="w-5 h-5" />
                  <Share2 className="w-5 h-5" />
                </div>
                <Bookmark className="w-5 h-5" />
              </div>

              <div className="text-xs text-slate-200">
                <p className="font-bold text-xs mb-1 text-white">Liczba polubień: 142</p>
                <p className="text-xs leading-relaxed text-slate-300">
                  <span className="font-bold text-white mr-1.5">{current.author}</span>
                  {current.content.split('\n')[0]}
                </p>
                <p className="text-[11px] text-[var(--hero-accent)] mt-1.5 font-medium">{current.hashtags}</p>
              </div>
            </div>
          )}

          {/* FACEBOOK MOCKUP */}
          {current.id === 'facebook' && (
            <div className="rounded-xl border border-white/10 bg-black/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-blue-600 flex items-center justify-center text-xs font-bold text-white shadow-md">
                    TB
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <span>{current.authorName}</span>
                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-400 fill-blue-400/20" />
                    </div>
                    <p className="text-[10px] text-slate-400 flex items-center gap-1">
                      <span>2 godz.</span> · <span>🌍 Publiczne</span>
                    </p>
                  </div>
                </div>
                <span className="text-slate-400 text-sm font-bold">•••</span>
              </div>

              <p className="text-xs text-slate-200 whitespace-pre-line leading-relaxed font-normal">
                {current.content}
              </p>

              {/* FB Photo / Promo Banner */}
              <div className={`relative w-full h-36 rounded-lg bg-gradient-to-br ${current.imageGradient} border border-white/10 flex flex-col items-center justify-center p-3 text-center`}>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-black text-[10px] uppercase mb-1">
                  Rezerwacje Online
                </span>
                <p className="text-sm font-extrabold text-white">{current.imageTag}</p>
                <p className="text-xs text-slate-200 mt-0.5">Włoska tradycja w sercu miasta</p>
              </div>

              <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs text-slate-400 font-semibold">
                <span className="hover:text-blue-400 flex items-center gap-1">👍 Lubię to!</span>
                <span className="hover:text-blue-400 flex items-center gap-1">💬 Skomentuj</span>
                <span className="hover:text-blue-400 flex items-center gap-1">↗ Udostępnij</span>
              </div>
            </div>
          )}

          {/* LINKEDIN MOCKUP */}
          {current.id === 'linkedin' && (
            <div className="rounded-xl border border-white/10 bg-black/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-sky-700 flex items-center justify-center text-xs font-bold text-white">
                    TN
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <span>{current.authorName}</span>
                      <span className="text-[10px] text-slate-400">· 1. stopień</span>
                    </div>
                    <p className="text-[10px] text-slate-400 truncate max-w-[240px]">Pomagam firmom skalować sprzedaż i marketing B2B</p>
                    <p className="text-[10px] text-slate-500 flex items-center gap-1"><span>1 godz.</span> · <span>🌐</span></p>
                  </div>
                </div>
                <button type="button" className="px-3 py-1 rounded-full border border-sky-400 text-sky-400 text-xs font-bold hover:bg-sky-400/10">
                  + Obserwuj
                </button>
              </div>

              <div className="text-xs text-slate-200 whitespace-pre-line leading-relaxed font-normal">
                {current.content}
              </div>

              <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/10 text-xs text-slate-300">
                <p className="font-semibold text-sky-300">📌 Pobierz darmowy arkusz wdrożeniowy w komentarzu 👇</p>
              </div>

              <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs text-slate-400 font-semibold">
                <span className="hover:text-sky-400 flex items-center gap-1">👏 Doceń</span>
                <span className="hover:text-sky-400 flex items-center gap-1">💬 Skomentuj</span>
                <span className="hover:text-sky-400 flex items-center gap-1">🔁 Udostępnij</span>
                <span className="hover:text-sky-400 flex items-center gap-1">📤 Wyślij</span>
              </div>
            </div>
          )}

          {/* Direct CTA Trigger */}
          <div className="pt-3">
            <button
              type="button"
              onClick={() => onGenerate(current.topic)}
              className="w-full group/btn relative overflow-hidden bg-[var(--hero-accent)] hover:brightness-110 text-white font-extrabold px-5 py-3.5 rounded-xl transition-all active:scale-[0.98] shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 text-sm"
            >
              <Sparkles className="w-4 h-4 text-white group-hover/btn:rotate-12 transition-transform" />
              <span>Stwórz taki post dla {current.label} za darmo</span>
              <ArrowRight className="w-4 h-4 group-hover/btn:translate-x-1 transition-transform" />
            </button>
            <p className="mt-2 text-center text-[11px] text-slate-400 font-medium">
              ✨ Gotowy format w 30 sekund · 50 darmowych kredytów na start
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

const HeroSection: React.FC<{
  reducedMotion: boolean;
  isLoggedIn: boolean;
  onStart: () => void;
  onGenerateDemo: (topic: string) => void;
}> = ({ reducedMotion, isLoggedIn, onStart, onGenerateDemo }) => {
  const { t } = useTranslation();

  return (
    <section className="relative w-full home-hero-wash text-white overflow-hidden flex flex-col">
      <div className="absolute inset-0 home-noise pointer-events-none" aria-hidden="true" />
      <div className="absolute inset-0 home-grid-bg opacity-20 pointer-events-none" aria-hidden="true" />

      {/* Decorative ambient gradients */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[400px] bg-[var(--hero-accent)]/15 rounded-full blur-[140px] pointer-events-none" />

      <div className="relative z-10 flex-1 flex items-center max-w-6xl mx-auto px-4 pt-8 pb-16 md:pt-14 md:pb-24 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center w-full">
          {/* Left Column: Copy & CTAs */}
          <div className="lg:col-span-6 text-center lg:text-left space-y-6">
            {/* Trust Pill */}
            <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white/[0.05] border border-white/10 backdrop-blur-md shadow-inner">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-xs font-bold text-slate-200">
                Ponad 1 200 twórców i firm w Polsce
              </span>
              <span className="text-amber-400 font-bold text-xs">★ 4.9/5</span>
            </div>

            {/* Headline */}
            <div>
              <p className="hero-kicker text-[11px] font-extrabold uppercase tracking-[0.22em] text-[var(--hero-accent)] flex items-center justify-center lg:justify-start gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Koniec z nudnym, sztucznym AI</span>
              </p>
              <h1 className="hero-headline mt-2.5 font-display text-3xl sm:text-4xl md:text-5xl lg:text-[2.9rem] font-black tracking-tight leading-[1.12] text-white max-w-xl mx-auto lg:mx-0">
                Posty, które brzmią jak Ty — <span className="text-transparent bg-clip-text bg-gradient-to-r from-[var(--hero-accent)] via-emerald-300 to-teal-200">nie jak ChatGPT.</span>
              </h1>
            </div>

            {/* Subtitle */}
            <p className="hero-sub text-base sm:text-lg text-slate-300 max-w-lg mx-auto lg:mx-0 leading-relaxed font-normal">
              Podaj swoją branżę i temat. W 30 sekund dostajesz gotowy post z haczykiem, grafiką i hashtagami – dopasowany pod Twoich klientów i budujący realną sprzedaż.
            </p>

            {/* Main Action Box */}
            <div className="hero-cta flex flex-col sm:flex-row justify-center lg:justify-start items-center gap-3 pt-1">
              <ModernButton
                variant="primary"
                size="lg"
                onClick={onStart}
                className="w-full sm:w-auto rounded-xl px-8 py-4 !bg-[var(--hero-accent)] ![background-image:none] hover:brightness-110 text-white font-extrabold flex items-center justify-center gap-2.5 shadow-xl shadow-emerald-500/30 hover:shadow-emerald-500/45 active:scale-95 transition-all text-base"
              >
                <span>{t(isLoggedIn ? 'home.journey.nav_app' : 'home.hero.cta_try')}</span>
                <ArrowRight className="w-5 h-5" />
              </ModernButton>
            </div>

            {/* Trust Badges */}
            <div className="pt-2 flex flex-wrap items-center justify-center lg:justify-start gap-3 text-xs font-semibold text-slate-300">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10">
                <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Gotowe w 30 sekund</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Bez podawania karty</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10">
                <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>Pełne prawa komercyjne</span>
              </span>
            </div>
          </div>

          {/* Right Column: Interactive Live Preview */}
          <div id="demo" className="lg:col-span-6 hero-demo scroll-mt-24">
            <HeroLiveDemoWidget onGenerate={onGenerateDemo} />
          </div>
        </div>
      </div>
    </section>
  );
};

const FAQSection: React.FC = () => {
  const { t } = useTranslation();
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const faqs = [
    { q: t('home.journey.faq_1_q'), a: t('home.journey.faq_1_a') },
    { q: t('home.journey.faq_2_q'), a: t('home.journey.faq_2_a') },
    { q: t('home.journey.faq_3_q'), a: t('home.journey.faq_3_a') },
    { q: t('home.journey.faq_4_q'), a: t('home.journey.faq_4_a') },
  ];

  return (
    <section
      id="faq"
      className="landing-deferred scroll-mt-24 py-20 md:py-28 bg-[#050706] border-t border-white/5 text-white"
    >
      <div className="max-w-6xl mx-auto px-4">
        <div className="max-w-2xl mb-12">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--hero-accent)]">
            {t('home.journey.faq_kicker')}
          </p>
          <h2 className="mt-3 font-display text-3xl md:text-4xl font-extrabold tracking-tight">
            {t('home.journey.faq_title')}
          </h2>
        </div>

        <div className="space-y-0 divide-y divide-white/10 border-y border-white/10">
          {faqs.map((faq, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div key={idx}>
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  aria-controls={`landing-faq-panel-${idx}`}
                  className="w-full py-5 text-left flex items-center justify-between gap-4 font-semibold text-white hover:text-[var(--hero-accent)] transition-colors"
                >
                  <span className="text-base md:text-lg">{faq.q}</span>
                  <ChevronDownIcon
                    className={`w-5 h-5 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180 text-[var(--hero-accent)]' : 'text-slate-500'}`}
                    aria-hidden="true"
                  />
                </button>
                <div
                  id={`landing-faq-panel-${idx}`}
                  hidden={!isOpen}
                  className="pb-5 text-sm md:text-base text-slate-400 leading-relaxed"
                >
                  {faq.a}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

const FinalCTASection: React.FC<{ onNavigateToApp: () => void; isLoggedIn: boolean }> = ({
  onNavigateToApp,
  isLoggedIn,
}) => {
  const { t } = useTranslation();

  return (
    <section className="landing-deferred relative w-full home-hero-wash overflow-hidden">
      <div className="absolute inset-0 home-noise pointer-events-none" aria-hidden="true" />
      <div className="relative z-10 max-w-3xl mx-auto px-4 py-24 md:py-32 text-center space-y-6">
        <h2 className="font-display text-3xl md:text-5xl font-extrabold text-white tracking-tight leading-tight">
          {t('home.journey.final_title')}
        </h2>
        <p className="text-slate-400 text-base md:text-lg max-w-lg mx-auto leading-relaxed">
          {t(isLoggedIn ? 'home.journey.final_subtitle_logged_in' : 'home.journey.final_subtitle')}
        </p>
        <div className="pt-3">
          <ModernButton variant="primary" size="lg" onClick={onNavigateToApp} className={primaryCtaClass}>
            {t(isLoggedIn ? 'home.journey.nav_app' : 'home.hero.cta_try')}
          </ModernButton>
        </div>

        <p className="pt-2 text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
          {t('home.journey.final_trust_access')}
          {' · '}
          {t('home.journey.final_trust_security')}
          {' · '}
          {t('home.journey.final_trust_no_card')}
        </p>

        <p className="text-xs text-slate-500">{t('home.journey.final_note')}</p>
      </div>
    </section>
  );
};

export const HomeView: React.FC<HomeViewProps> = () => {
  const router = useRouter();
  const { user } = useAuth();
  const { setAuthModal } = useUIStore();
  const reducedMotion = usePrefersReducedMotion();
  const { t } = useTranslation();
  const isLoggedIn = Boolean(user);

  useSEO({
    title: `${t('home.hero.brand')} — ${t('home.hero.headline')}`,
    description: t('home.hero.subtitle_new'),
  });

  React.useEffect(() => {
    if (user) router.replace('/dashboard');
  }, [user, router]);

  const openSignupOrApp = () => {
    if (user) router.push('/dashboard');
    else setAuthModal('signup');
  };

  const handleFunnelContinue = (_selectedIds: IndustryPackId[], _customIndustry: string) => {
    openSignupOrApp();
  };

  const openPlanCheckout = (plan: UserPlan) => {
    try {
      setPendingCheckoutPlan(plan);
    } catch {
      // private mode / blocked storage
    }
    setAuthModal('signup');
  };

  const handleDemoGenerate = (topic: string) => {
    if (user) {
      router.push(`/generator?topic=${encodeURIComponent(topic)}`);
      return;
    }
    try {
      localStorage.setItem('aicp_prefill_topic', topic);
    } catch {
      // ignore storage errors (e.g. private mode)
    }
    setAuthModal('signup');
  };

  return (
    <div className="landing-page relative pb-0">
      <ScrollProgressBar />
      <LandingNav onSignup={openSignupOrApp} onLogin={() => setAuthModal('login')} isLoggedIn={isLoggedIn} />

      <HeroSection
        reducedMotion={reducedMotion}
        isLoggedIn={isLoggedIn}
        onStart={openSignupOrApp}
        onGenerateDemo={handleDemoGenerate}
      />

      <ProblemSolution />

      <HowItWorks onStart={openSignupOrApp} />

      <div className="landing-deferred-lg bg-[#050706]">
        <IndustryFunnelHero
          reducedMotion={reducedMotion}
          isLoggedIn={isLoggedIn}
          userId={user?.id}
          onContinue={handleFunnelContinue}
        />
      </div>

      <div className="landing-deferred">
        <RoiCalculator onStart={openSignupOrApp} />
      </div>

      <TestimonialsSection />

      <div className="landing-deferred-lg">
        <PricingSection
          onStartFree={openSignupOrApp}
          onStartCreator={() => openPlanCheckout(UserPlan.Creator)}
          onStartPro={() => openPlanCheckout(UserPlan.Pro)}
        />
      </div>

      <FAQSection />

      <FinalCTASection onNavigateToApp={openSignupOrApp} isLoggedIn={isLoggedIn} />
    </div>
  );
};


export default HomeView;