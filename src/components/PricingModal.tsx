import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { PostIcon } from './icons/PostIcon';
import { PhotoIcon } from './icons/PhotoIcon';
import { VideoCameraIcon } from './icons/VideoCameraIcon';
import { CampaignIcon } from './icons/CampaignIcon';
import { CheckCircleIcon } from './icons/CheckCircleIcon';
import { useAuth } from '../contexts/AuthContext';
import { analytics, AnalyticsEvents } from '../services/analytics';
import {
  isPaidPlan,
  redirectToCreditPackCheckout,
  redirectToSubscriptionCheckout,
  setPendingCheckoutPlan,
  type CheckoutInterval,
} from '../services/paymentService';
import { UserPlan } from '../types';
import {
  CREDIT_PACKS,
  SUBSCRIPTION_PLANS,
  formatCreditPackPrice,
  formatSubscriptionPrice,
  formatUsageLimit,
  type BillingInterval,
  type SubscriptionPlanConfig,
} from '@/config/subscriptionPlans';
import { supportMailto } from '@/config/contact';
import { useEscapeClose } from '../hooks/useEscapeClose';

interface PricingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubscriptionSuccess: () => void;
  onSignUpRequest?: (plan: UserPlan) => void;
}

const FEATURE_ICONS: Record<string, React.FC<{ className?: string }>> = {
  credits: CheckCircleIcon,
  text: PostIcon,
  image: PhotoIcon,
  video: VideoCameraIcon,
  campaign: CampaignIcon,
  schedule: CheckCircleIcon,
  analytics: CheckCircleIcon,
  brand: CheckCircleIcon,
  api: CheckCircleIcon,
  teams: CheckCircleIcon,
  unlimited: CheckCircleIcon,
  platforms: CheckCircleIcon,
  support: CheckCircleIcon,
};

const primaryBtnClass =
  'w-full mt-auto py-3.5 px-4 text-sm font-bold rounded-xl transition-all shadow-lg shadow-[var(--hero-accent)]/25 hover:brightness-110 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none text-white';
const mutedBtnClass =
  'w-full mt-auto py-3.5 px-4 text-sm font-bold rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400';
const secondaryBtnClass =
  'w-full mt-auto py-3.5 px-4 text-sm font-bold rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed border border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-100 bg-white/80 dark:bg-white/5 hover:bg-slate-50 dark:hover:bg-white/10 active:scale-[0.99] shadow-sm';

const PlanCard: React.FC<{
  plan: SubscriptionPlanConfig;
  currentPlan: UserPlan;
  isGuest: boolean;
  loadingPlan: UserPlan | null;
  billingInterval: BillingInterval;
  onSubscribe: (plan: UserPlan) => Promise<void>;
}> = ({ plan, currentPlan, isGuest, loadingPlan, billingInterval, onSubscribe }) => {
  const { t } = useTranslation();
  const isCurrent = !isGuest && plan.id === currentPlan;
  const isLoading = loadingPlan === plan.id;
  const isFree = plan.id === UserPlan.Free;
  const priceDisplay = formatSubscriptionPrice(plan, billingInterval);
  const monthlyBaseDisplay = formatSubscriptionPrice(plan, 'month');

  let buttonText = isGuest && isPaidPlan(plan.id) ? t('pricing.cta_register') : t('pricing.cta_pay');
  let buttonDisabled = isLoading;
  let buttonClass = plan.recommended ? primaryBtnClass : secondaryBtnClass;

  if (isCurrent) {
    buttonText = t('pricing.cta_current');
    buttonDisabled = true;
    buttonClass = mutedBtnClass;
  } else if (isFree) {
    if (isGuest) {
      buttonText = t('pricing.cta_start_free');
      buttonDisabled = false;
      buttonClass = secondaryBtnClass;
    } else {
      buttonText = t('pricing.cta_free_plan');
      buttonDisabled = true;
      buttonClass = mutedBtnClass;
    }
  }

  const isRecommended = plan.recommended;

  const cardClasses = `rounded-2xl p-6 sm:p-7 flex flex-col h-full transition-all duration-300 relative ${
    isRecommended
      ? 'border-2 border-[var(--hero-accent)] bg-gradient-to-b from-[var(--hero-accent-soft)]/50 via-white to-white dark:via-[#0a1220] dark:to-[#0a1220] shadow-xl shadow-[var(--hero-accent)]/15 lg:-translate-y-2 z-10'
      : 'border border-slate-200/90 dark:border-white/10 bg-white/90 dark:bg-[#0a1220]/80 shadow-md hover:border-slate-300 dark:hover:border-white/20'
  }`;

  return (
    <div className={cardClasses}>
      {isRecommended && (
        <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 z-20">
          <span
            className="px-4 py-1 text-[11px] font-black text-white rounded-full uppercase tracking-widest shadow-md flex items-center gap-1.5"
            style={{ backgroundColor: 'var(--hero-accent)' }}
          >
            <span className="text-amber-300">★</span> {t('pricing.recommended', 'Polecany')}
          </span>
        </div>
      )}
      {plan.savingsPercent > 0 && !isRecommended && (
        <div className="absolute top-4 right-4">
          <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700/50 px-2 py-0.5 rounded-full">
            {t('pricing.savings_per_credit', { percent: plan.savingsPercent })}
          </span>
        </div>
      )}
      <div className="text-center pt-1">
        <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">{plan.namePl}</h3>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 min-h-[2rem] leading-relaxed">
          {t(`pricing.plan_desc.${plan.stripeKey}`, { defaultValue: plan.descriptionPl })}
        </p>
      </div>

      <div className="text-center my-5 py-3 border-y border-slate-100 dark:border-white/5">
        {billingInterval === 'year' && !isFree && (
          <div className="text-xs line-through text-slate-400 dark:text-slate-500 mb-0.5 font-semibold">
            {monthlyBaseDisplay.primary} / mies.
          </div>
        )}
        <div className="flex items-baseline justify-center gap-1">
          <span className="text-4xl sm:text-5xl font-black text-slate-900 dark:text-white tracking-tight">
            {priceDisplay.primary}
          </span>
          <span className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400">
            {billingInterval === 'year' ? t('pricing.per_month_equiv', '/mies. (w rocznym)') : t('pricing.per_month', '/mies.')}
          </span>
        </div>
        {priceDisplay.secondary && (
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 font-medium">{priceDisplay.secondary}</p>
        )}
        {priceDisplay.perCredit && (
          <div className="inline-block mt-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--hero-accent-soft)] text-[var(--hero-accent)] border border-[var(--hero-accent)]/20">
            {priceDisplay.perCredit}
          </div>
        )}
      </div>

      <div className="space-y-3 mb-8 flex-1">
        {plan.features.map((feature) => {
          const Icon = FEATURE_ICONS[feature.id] ?? CheckCircleIcon;
          return (
            <div key={feature.id} className="flex items-start gap-2.5 text-xs sm:text-sm">
              <span className="flex-shrink-0 mt-0.5 text-[var(--hero-accent)]">
                <Icon className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </span>
              <span className="text-slate-700 dark:text-slate-300 flex-1 leading-snug font-medium">
                {t(`pricing.feature.${feature.id}`, { defaultValue: feature.labelPl })}
              </span>
              {feature.limit && (
                <span className="font-bold text-slate-900 dark:text-white whitespace-nowrap text-xs">
                  {feature.limit}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        className={buttonClass}
        style={plan.recommended && !isCurrent && !isFree ? { backgroundColor: 'var(--hero-accent)' } : undefined}
        onClick={() => onSubscribe(plan.id)}
        disabled={buttonDisabled}
      >
        {isLoading ? (
          <span className="flex items-center justify-center gap-2">
            <svg className="animate-spin h-4 w-4 text-white" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            <span>{t('pricing.redirecting', 'Przekierowanie...')}</span>
          </span>
        ) : (
          buttonText
        )}
      </button>
    </div>
  );
};

export const PricingModal: React.FC<PricingModalProps> = ({
  isOpen,
  onClose,
  onSubscriptionSuccess: _onSubscriptionSuccess,
  onSignUpRequest,
}) => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [loadingPlan, setLoadingPlan] = useState<UserPlan | null>(null);
  const [loadingPack, setLoadingPack] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('month');
  const [showAllPlans, setShowAllPlans] = useState(false);
  const [showComparison, setShowComparison] = useState(false);
  const [showCredits, setShowCredits] = useState(false);
  useEscapeClose(isOpen, onClose);

  useEffect(() => {
    if (isOpen) {
      analytics.track(AnalyticsEvents.PRICING_MODAL_OPENED, {
        currentPlan: user?.plan || 'free',
        isGuest: !user,
      });
    }
  }, [isOpen, user]);

  const handleSubscribe = async (newPlan: UserPlan) => {
    setError(null);

    if (newPlan === UserPlan.Free) {
      if (!user) {
        onSignUpRequest?.(UserPlan.Free);
      }
      return;
    }
    const target = SUBSCRIPTION_PLANS.find((p) => p.id === newPlan);
    if (target?.contactSalesOnly) return;
    if (!isPaidPlan(newPlan)) return;

    if (!user) {
      setPendingCheckoutPlan(newPlan, billingInterval as CheckoutInterval);
      onSignUpRequest?.(newPlan);
      return;
    }

    if (user.plan === newPlan) return;

    setLoadingPlan(newPlan);
    try {
      await redirectToSubscriptionCheckout(newPlan, billingInterval as CheckoutInterval);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('pricing.error_checkout'));
      setLoadingPlan(null);
    }
  };

  const handleCreditPack = async (packId: string) => {
    setError(null);
    if (!user) {
      setError(t('pricing.error_login_pack'));
      return;
    }
    setLoadingPack(packId);
    try {
      await redirectToCreditPackCheckout(packId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('pricing.error_checkout'));
      setLoadingPack(null);
    }
  };

  if (!isOpen) return null;

  const locale = i18n.language?.startsWith('en') ? 'en-US' : 'pl-PL';
  const primaryPlans = SUBSCRIPTION_PLANS.filter((p) =>
    [UserPlan.Free, UserPlan.Creator, UserPlan.Pro].includes(p.id)
  );
  const extraPlans = SUBSCRIPTION_PLANS.filter((p) =>
    [UserPlan.Business, UserPlan.Agency].includes(p.id)
  );
  const displayPlans = showAllPlans ? [...primaryPlans, ...extraPlans] : primaryPlans;

  const formatLimitCell = (n: number, emptyZero = false) => {
    if (emptyZero && n === 0) return '—';
    if (!Number.isFinite(n)) return t('pricing.unlimited');
    return formatUsageLimit(n);
  };

  const comparisonRows: Array<{
    label: string;
    render: (plan: SubscriptionPlanConfig) => React.ReactNode;
  }> = [
    {
      label: t('pricing.feature.credits'),
      render: (plan) => plan.credits.toLocaleString(locale),
    },
    {
      label: t('pricing.feature.text'),
      render: (plan) => formatLimitCell(plan.usageLimits.text),
    },
    {
      label: t('pricing.feature.image'),
      render: (plan) => formatLimitCell(plan.usageLimits.image),
    },
    {
      label: t('pricing.feature.video'),
      render: (plan) => formatLimitCell(plan.usageLimits.video, true),
    },
    {
      label: t('pricing.feature.schedule'),
      render: (plan) =>
        plan.flags.scheduling ? (
          <CheckCircleIcon className="w-5 h-5 text-emerald-500 mx-auto" />
        ) : (
          <span className="text-slate-300 dark:text-slate-600">—</span>
        ),
    },
    {
      label: t('pricing.compare.analytics'),
      render: (plan) =>
        plan.flags.analytics ? (
          <CheckCircleIcon className="w-5 h-5 text-emerald-500 mx-auto" />
        ) : (
          <span className="text-slate-300 dark:text-slate-600">—</span>
        ),
    },
    {
      label: t('pricing.compare.strategist'),
      render: (plan) =>
        plan.flags.strategist ? (
          <CheckCircleIcon className="w-5 h-5 text-emerald-500 mx-auto" />
        ) : (
          <span className="text-slate-300 dark:text-slate-600">—</span>
        ),
    },
    {
      label: t('pricing.feature.brand'),
      render: (plan) => (plan.flags.brandVoices === -1 ? '∞' : String(plan.flags.brandVoices)),
    },
    {
      label: t('pricing.compare.price'),
      render: (plan) => formatSubscriptionPrice(plan, billingInterval).primary,
    },
  ];

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-md flex items-center justify-center z-50 transition-opacity animate-fade-in p-2 sm:p-4"
      style={{ animationDuration: '0.25s' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pricing-modal-title"
        className="bg-white/95 dark:bg-[#0a1220]/95 backdrop-blur-2xl border border-slate-200/80 dark:border-white/10 rounded-2xl shadow-2xl p-5 sm:p-8 md:p-10 w-full max-w-7xl relative overflow-y-auto max-h-[92vh] custom-scrollbar overflow-x-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute -top-32 -left-32 w-72 h-72 bg-[var(--hero-accent)]/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -right-32 w-72 h-72 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 z-50 p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-all text-xl"
          aria-label={t('pricing.close')}
        >
          ✕
        </button>

        <div className="text-center max-w-2xl mx-auto px-4">
          <p
            className="text-[11px] font-bold uppercase tracking-[0.2em]"
            style={{ color: 'var(--hero-accent)' }}
          >
            {t('pricing.kicker', 'Inwestycja w Twój zasięg')}
          </p>
          <h2 id="pricing-modal-title" className="mt-1.5 font-display text-2xl sm:text-4xl font-black tracking-tight text-slate-900 dark:text-white">
            {t('pricing.title')}
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-lg mx-auto">
            {t('pricing.subtitle')}
          </p>
        </div>

        {!user && (
          <div
            className="mt-5 max-w-xl mx-auto rounded-xl border px-4 py-2.5 text-xs text-center font-medium shadow-sm"
            style={{
              backgroundColor: 'var(--hero-accent-soft)',
              borderColor: 'var(--hero-accent)',
              color: 'var(--hero-navy)',
            }}
          >
            <span className="dark:text-slate-200">{t('pricing.guest_banner')}</span>
          </div>
        )}

        <div className="mt-6 flex flex-col items-center gap-2">
          <div
            role="group"
            aria-label={t('pricing.billing_toggle_label')}
            className="inline-flex rounded-2xl border border-slate-200/90 dark:border-white/10 p-1.5 bg-slate-100/90 dark:bg-slate-900/80 shadow-inner"
          >
            <button
              type="button"
              onClick={() => setBillingInterval('month')}
              className={`px-5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all ${
                billingInterval === 'month'
                  ? 'text-white shadow-md'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
              style={billingInterval === 'month' ? { backgroundColor: 'var(--hero-accent)' } : undefined}
            >
              {t('pricing.billing_monthly', 'Miesięcznie')}
            </button>
            <button
              type="button"
              onClick={() => setBillingInterval('year')}
              className={`px-5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all flex items-center gap-1.5 ${
                billingInterval === 'year'
                  ? 'text-white shadow-md'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
              style={billingInterval === 'year' ? { backgroundColor: 'var(--hero-accent)' } : undefined}
            >
              <span>{t('pricing.billing_yearly', 'Rocznie')}</span>
              <span className="px-2 py-0.5 text-[10px] font-black bg-emerald-500 text-white rounded-full uppercase tracking-tight shadow-sm">
                -20%
              </span>
            </button>
          </div>
          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
            🎁 2 miesiące w cenie rocznej gratis
          </span>
        </div>

        {error && (
          <div className="mt-5 bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 p-3.5 rounded-xl text-xs sm:text-sm text-center max-w-xl mx-auto font-medium">
            {error}
          </div>
        )}

        <div className="mt-8 grid-auto-fit-sm items-stretch gap-6">
          {displayPlans.map((plan) => (
            <PlanCard
              key={plan.stripeKey}
              plan={plan}
              currentPlan={user?.plan || UserPlan.Free}
              isGuest={!user}
              loadingPlan={loadingPlan}
              billingInterval={billingInterval}
              onSubscribe={handleSubscribe}
            />
          ))}
        </div>

        {!showAllPlans && (
          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={() => setShowAllPlans(true)}
              className="text-xs sm:text-sm font-bold hover:underline inline-flex items-center gap-1.5"
              style={{ color: 'var(--hero-accent)' }}
            >
              <span>{t('pricing.show_team_plans', 'Pokaż plany dla Zespołów i Agencji (Business & Agency)')}</span>
              <span>↓</span>
            </button>
          </div>
        )}

        {/* Trust Badges */}
        <div className="mt-8 pt-6 border-t border-slate-200/80 dark:border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
          <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
            <span className="w-6 h-6 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center font-bold">✓</span>
            <span>Bezpieczne płatności Stripe & BLIK</span>
          </div>
          <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
            <span className="w-6 h-6 rounded-full bg-blue-500/10 text-blue-500 flex items-center justify-center font-bold">⚡</span>
            <span>Natychmiastowa aktywacja kredytów</span>
          </div>
          <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
            <span className="w-6 h-6 rounded-full bg-purple-500/10 text-purple-500 flex items-center justify-center font-bold">📄</span>
            <span>Faktura VAT 23% automatycznie</span>
          </div>
        </div>

        {/* Comparison Accordion */}
        <div className="mt-8">
          <button
            type="button"
            onClick={() => setShowComparison((v) => !v)}
            aria-expanded={showComparison}
            className="w-full flex items-center justify-between gap-3 px-5 py-4 rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-all text-left"
          >
            <div className="flex items-center gap-2.5">
              <span className="text-base font-bold text-slate-900 dark:text-white">{t('pricing.compare_title', 'Szczegółowe porównanie funkcji')}</span>
            </div>
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--hero-accent)]">
              <span>{showComparison ? t('pricing.hide', 'Zwiń') : t('pricing.show', 'Rozwiń tabelę')}</span>
              <span className={`transform transition-transform duration-200 ${showComparison ? 'rotate-180' : ''}`}>▼</span>
            </div>
          </button>
          {showComparison && (
            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200/80 dark:border-white/10 p-2 bg-white/50 dark:bg-slate-900/30">
              <table className="w-full text-xs sm:text-sm border-collapse min-w-[640px]">
                <thead>
                  <tr className="border-b-2 border-slate-200 dark:border-slate-700">
                    <th className="text-left py-3 px-4 font-bold text-slate-500 dark:text-slate-400">
                      {t('pricing.compare_feature')}
                    </th>
                    {displayPlans.map((plan) => (
                      <th
                        key={plan.stripeKey}
                        className={`text-center py-3 px-4 font-black ${
                          plan.recommended ? '' : 'text-slate-900 dark:text-white'
                        }`}
                        style={plan.recommended ? { color: 'var(--hero-accent)' } : undefined}
                      >
                        {plan.namePl}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {comparisonRows.map((row) => (
                    <tr key={row.label} className="border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-white/[0.02]">
                      <td className="py-3 px-4 font-medium text-slate-700 dark:text-slate-300">{row.label}</td>
                      {displayPlans.map((plan) => (
                        <td
                          key={plan.stripeKey}
                          className="text-center py-3 px-4 text-slate-600 dark:text-slate-400 font-semibold"
                        >
                          {row.render(plan)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {(() => {
          const ent = SUBSCRIPTION_PLANS.find((p) => p.id === UserPlan.Enterprise)!;
          return (
            <div className="mt-8 rounded-2xl border-2 border-dashed border-slate-300 dark:border-white/20 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-slate-50/60 dark:bg-slate-900/40">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-purple-500/10 text-purple-600 dark:text-purple-400 mb-1">
                  Dedykowane rozwiązania
                </div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">{ent.namePl}</h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-xl">
                  {t('pricing.plan_desc.enterprise', { defaultValue: ent.descriptionPl })}
                </p>
                <p className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white mt-2">
                  {t('pricing.enterprise_from', 'Od 2 990 zł / mc')}
                </p>
              </div>
              <a
                href={supportMailto('Enterprise AI Content Pro')}
                className="px-6 py-3 text-xs sm:text-sm font-bold text-center rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 transition-all shrink-0 shadow-sm"
              >
                {t('pricing.contact_sales', 'Skontaktuj się z nami')}
              </a>
            </div>
          );
        })()}

        {/* Credit Packs Accordion */}
        <div className="mt-8">
          <button
            type="button"
            onClick={() => setShowCredits((v) => !v)}
            aria-expanded={showCredits}
            className="w-full flex items-center justify-between gap-3 px-5 py-4 rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-all text-left"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('pricing.packs_title', 'Jednorazowe doładowania kredytów')}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t('pricing.packs_subtitle', 'Bez subskrypcji — kredyty nie wygasają')}</p>
            </div>
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--hero-accent)] shrink-0">
              <span>{showCredits ? t('pricing.hide', 'Zwiń') : t('pricing.show', 'Pokaż pakiety')}</span>
              <span className={`transform transition-transform duration-200 ${showCredits ? 'rotate-180' : ''}`}>▼</span>
            </div>
          </button>
          {showCredits && (
            <div className="mt-4 grid-auto-fit-sm items-start gap-4">
              {CREDIT_PACKS.map((pack) => {
                const packPrice = formatCreditPackPrice(pack);
                return (
                  <div
                    key={pack.id}
                    className="rounded-2xl border border-slate-200/80 dark:border-white/10 p-5 bg-white dark:bg-[#0a1220] flex flex-col min-h-[280px] shadow-sm hover:border-slate-300 dark:hover:border-white/20 transition-all"
                  >
                    <div className="min-h-[24px] mb-2">
                      {pack.badge && (
                        <span className="text-[10px] font-black text-emerald-700 bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-300 dark:border-emerald-800">
                          {pack.badge}
                        </span>
                      )}
                    </div>
                    <h4 className="font-bold text-slate-900 dark:text-white text-base">
                      {t(`pricing.pack.${pack.id}`, { defaultValue: pack.namePl })}
                    </h4>
                    <p className="text-2xl font-black mt-2 text-slate-900 dark:text-white whitespace-nowrap">
                      {pack.credits.toLocaleString(locale)}
                      <span className="text-xs font-medium text-slate-500 ml-1">{t('pricing.credits_label', 'kredytów')}</span>
                    </p>
                    <p className="text-lg font-black mt-1 whitespace-nowrap" style={{ color: 'var(--hero-accent)' }}>
                      {packPrice.primary}
                    </p>
                    <p className="text-xs text-slate-400 min-h-[16px] font-medium">{packPrice.secondary}</p>
                    {packPrice.perCredit && (
                      <p className="text-xs min-h-[16px] font-semibold" style={{ color: 'var(--hero-accent)' }}>
                        {packPrice.perCredit}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={!user || loadingPack === pack.id}
                      onClick={() => handleCreditPack(pack.id)}
                      className="mt-auto w-full py-2.5 text-xs font-bold rounded-xl border border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 disabled:opacity-50 transition-all shadow-sm active:scale-[0.99]"
                    >
                      {loadingPack === pack.id ? t('pricing.redirecting', 'Przekierowanie...') : t('pricing.cta_buy_pack', 'Doładuj kredyty')}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <p className="text-center text-xs text-slate-400 dark:text-slate-500 mt-8 leading-relaxed">
          {t('pricing.disclaimer', 'Wszystkie podane ceny są cenami netto (+23% VAT dla klientów w Polsce). Możesz zrezygnować w dowolnej chwili.')}
        </p>
      </div>
    </div>
  );
};

export default PricingModal;
