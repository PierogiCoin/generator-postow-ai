'use client';

import React, { useState, useEffect, useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import type { GenerationResult, PostPerformanceData, FormData } from '../../types';
import { NotificationType, GenerationType } from '../../types';
import { useNotifications } from '../../hooks/useNotifications';
import { useAppHandlers } from '../../hooks/useAppHandlers';
import { BeakerIcon } from '../icons/BeakerIcon';
import { SparklesIcon } from '../icons/SparklesIcon';
import { TrophyIcon } from '../icons/TrophyIcon';
import { TrendingUpIcon } from '../icons/TrendingUpIcon';
import { EyeIcon } from '../icons/EyeIcon';
import { HeartIcon } from '../icons/HeartIcon';
import { ChatBubbleIcon } from '../icons/ChatBubbleIcon';
import { ShareIcon } from '../icons/ShareIcon';
import { ClipboardIcon } from '../icons/ClipboardIcon';
import { CheckIcon } from '../icons/CheckIcon';
import { PostPreview } from '../PostPreview';
import { ModernButton } from '../ui/ModernButton';
import { ModernCard } from '../ui/ModernCard';

gsap.registerPlugin(useGSAP);

export const ABTestResultDisplay: React.FC<{
  result: GenerationResult;
  onUpdateResult: (r: GenerationResult) => void;
  onOpenCreativeStudio: () => void;
}> = ({ result: initialResultData, onUpdateResult, onOpenCreativeStudio }) => {
  const notificationSystem = useNotifications();
  useAppHandlers(notificationSystem.addToast, notificationSystem.addNotification);
  const rootRef = useRef<HTMLDivElement>(null);

  const [resultData, setResultData] = useState(initialResultData);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    setResultData(initialResultData);
  }, [initialResultData]);

  const handleCopyVariant = (variantText: string, id: string) => {
    navigator.clipboard.writeText(variantText);
    setCopiedId(id);
    notificationSystem.addToast('Skopiowano treść wariantu!', NotificationType.Success);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSelectAsMain = (variant: NonNullable<GenerationResult['variants']>[number]) => {
    const mainResult: GenerationResult = {
      ...resultData,
      type: GenerationType.PostWithImage,
      postText: variant.postText,
      imageUrl: variant.imageUrl || resultData.imageUrl,
      hashtags: variant.hashtags || resultData.hashtags || [],
      metadata: {
        ...resultData.metadata,
        hookType: variant.metadata?.hookType || resultData.metadata?.hookType,
      },
    };
    onUpdateResult(mainResult);
    notificationSystem.addToast('Ustawiono wariant jako główny post roboczy', NotificationType.Success);
  };

  const variantIdsKey = resultData.variants?.map((v) => v.id).join('|') ?? '';
  const perfKey =
    resultData.variants
      ?.map((v) =>
        v.performance
          ? `${v.id}:${v.performance.reach}:${v.performance.likes}:${v.performance.comments}:${v.performance.shares}`
          : v.id
      )
      .join('|') ?? '';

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
            gsap.set('.ab-header, .ab-variant', { autoAlpha: 1, y: 0 });
            return;
          }

          const tl = gsap.timeline({ defaults: { ease: 'power2.out' } });
          tl.from('.ab-header', { autoAlpha: 0, y: 24, duration: 0.55 }).from(
            '.ab-variant',
            { autoAlpha: 0, y: 32, duration: 0.6, stagger: 0.14 },
            '-=0.25'
          );
        }
      );

      return () => mm.revert();
    },
    { scope: rootRef, dependencies: [variantIdsKey] }
  );

  useGSAP(
    () => {
      const hasPerf = resultData.variants?.some((v) => v.performance);
      if (!hasPerf) return;

      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const nodes = gsap.utils.toArray<HTMLElement>('.ab-stat-value');
        nodes.forEach((el) => {
          const end = Number(el.dataset.value || 0);
          const state = { value: 0 };
          gsap.to(state, {
            value: end,
            duration: 0.9,
            ease: 'power2.out',
            onUpdate: () => {
              el.textContent = Math.round(state.value).toLocaleString('pl-PL');
            },
          });
        });
      });
      return () => mm.revert();
    },
    { scope: rootRef, dependencies: [perfKey] }
  );

  const handleSimulateResults = () => {
    const updatedVariants = resultData.variants?.map((variant) => ({
      ...variant,
      performance: {
        reach: Math.floor(Math.random() * 8000) + 2000,
        likes: Math.floor(Math.random() * 800) + 100,
        comments: Math.floor(Math.random() * 150) + 20,
        shares: Math.floor(Math.random() * 80) + 10,
      },
    }));

    if (updatedVariants) {
      const newResult = { ...resultData, variants: updatedVariants };
      setResultData(newResult);
      onUpdateResult(newResult);
    }
  };

  const handleDeclareWinner = (winnerId: string) => {
    const newResult = { ...resultData, winnerVariantId: winnerId };
    setResultData(newResult);
    onUpdateResult(newResult);
  };

  const getPerformanceScore = (p?: PostPerformanceData) =>
    !p ? 0 : p.reach * 0.1 + p.likes + p.comments * 2 + p.shares * 3;

  const scores = resultData.variants?.map((v) => getPerformanceScore(v.performance)) ?? [0, 0];
  const hasPerformanceData = scores[0] > 0 || scores[1] > 0;
  const potentialWinnerId =
    hasPerformanceData && scores[0] !== scores[1]
      ? scores[0] > scores[1]
        ? resultData.variants![0].id
        : resultData.variants![1].id
      : null;

  return (
    <div ref={rootRef} className="space-y-8">
      <div className="ab-header relative p-6 sm:p-8 bg-slate-50/80 dark:bg-slate-900/50 rounded-2xl border border-slate-200/80 dark:border-white/10 overflow-hidden text-center backdrop-blur-sm">
        <div className="absolute top-0 right-0 p-8 opacity-5">
          <BeakerIcon className="w-32 h-32 text-purple-600" />
        </div>
        <div className="relative z-10 space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-400 text-xs font-bold uppercase tracking-wider">
            <BeakerIcon className="w-4 h-4" />
            Eksperyment Treści A/B
          </div>
          <h3 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            Analiza Porównawcza Wariantów
          </h3>
          <p className="max-w-xl mx-auto text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium">
            Testujemy dwa podejścia do Twojej treści. Wybierz wariant, który najlepiej rezonuje z odbiorcami lub symuluj predykcję zaangażowania.
          </p>
          {!hasPerformanceData && (
            <div className="pt-2">
              <ModernButton
                onClick={handleSimulateResults}
                variant="gradient"
                size="sm"
                icon={<SparklesIcon className="w-4 h-4" />}
              >
                Symuluj wyniki organiczne
              </ModernButton>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 min-w-0">
        {resultData.variants?.map((variant, index) => {
          const isWinner = resultData.winnerVariantId === variant.id;
          const isPotentialWinner = !resultData.winnerVariantId && potentialWinnerId === variant.id;
          const isCopied = copiedId === variant.id;

          return (
            <ModernCard
              key={variant.id}
              className={`ab-variant p-4 sm:p-5 relative overflow-hidden transition-all duration-300 h-full flex flex-col min-w-0 border ${
                isWinner
                  ? 'border-amber-400 dark:border-amber-500 ring-2 ring-amber-400/40 shadow-xl shadow-amber-500/10'
                  : isPotentialWinner
                    ? 'border-blue-500/60 ring-1 ring-blue-500/30'
                    : 'border-slate-200/80 dark:border-white/10'
              }`}
            >
              <div className="pb-3 flex justify-between items-center border-b border-slate-100 dark:border-white/5 mb-3 gap-2 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-sm ${
                      index === 0 ? 'bg-blue-600 text-white' : 'bg-purple-600 text-white'
                    }`}
                  >
                    {String.fromCharCode(65 + index)}
                  </div>
                  <div>
                    <span className="font-extrabold text-slate-900 dark:text-white uppercase tracking-wider text-xs block">
                      Wariant {String.fromCharCode(65 + index)}
                    </span>
                    {variant.metadata?.hookType && (
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                        Haczyk: {variant.metadata.hookType}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyVariant(variant.postText, variant.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-[var(--hero-accent)] transition"
                  >
                    {isCopied ? <CheckIcon className="w-3.5 h-3.5 text-emerald-500" /> : <ClipboardIcon className="w-3.5 h-3.5" />}
                    <span>{isCopied ? 'Skopiowano' : 'Kopiuj'}</span>
                  </button>

                  {isWinner && (
                    <div className="flex items-center gap-1.5 bg-amber-100 dark:bg-amber-900/40 px-2.5 py-1 rounded-full border border-amber-300 dark:border-amber-700/50">
                      <TrophyIcon className="w-3.5 h-3.5 text-amber-500" />
                      <span className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-300">
                        Zwycięzca
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex-grow min-w-0 overflow-hidden mb-4">
                {variant.imageUrl && (
                  <div className="flex justify-end mb-2">
                    <button
                      onClick={onOpenCreativeStudio}
                      className="px-3 py-1.5 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md rounded-lg shadow-sm border border-slate-200 dark:border-slate-700 text-blue-600 hover:border-blue-400 transition-all flex items-center gap-1.5 font-bold text-xs"
                    >
                      <SparklesIcon className="w-3.5 h-3.5" />
                      Studio Graficzne
                    </button>
                  </div>
                )}
                <PostPreview
                  result={variant}
                  formData={{ ...resultData.metadata, platform: resultData.platform } as unknown as FormData}
                  onUpdateResult={() => {}}
                  onAIAssistantAction={() => {}}
                  isAssistantLoading={false}
                  lite
                />
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-white/5 space-y-3">
                <div className="flex items-center gap-2">
                  <ModernButton
                    onClick={() => handleSelectAsMain(variant)}
                    variant="primary"
                    size="sm"
                    fullWidth
                    icon={<SparklesIcon className="w-4 h-4" />}
                  >
                    Wybierz i edytuj ten wariant
                  </ModernButton>
                  <ModernButton
                    onClick={() => handleDeclareWinner(variant.id)}
                    variant={isWinner ? 'secondary' : 'outline'}
                    size="sm"
                    disabled={isWinner}
                    icon={<TrophyIcon className="w-4 h-4" />}
                  >
                    {isWinner ? 'Zwycięzca' : 'Oznacz'}
                  </ModernButton>
                </div>

                {variant.performance && (
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200/60 dark:border-white/5">
                    <div className="flex items-center justify-between mb-2.5">
                      <h5 className="font-bold text-[10px] uppercase tracking-wider text-slate-400">
                        Prognozowane metryki
                      </h5>
                      <TrendingUpIcon className="w-3.5 h-3.5 text-blue-500" />
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center">
                      {[
                        { icon: EyeIcon, label: 'Zasięg', value: variant.performance.reach, color: 'text-blue-500' },
                        { icon: HeartIcon, label: 'Lajki', value: variant.performance.likes, color: 'text-rose-500' },
                        {
                          icon: ChatBubbleIcon,
                          label: 'Koment.',
                          value: variant.performance.comments,
                          color: 'text-emerald-500',
                        },
                        {
                          icon: ShareIcon,
                          label: 'Udostępn.',
                          value: variant.performance.shares,
                          color: 'text-orange-500',
                        },
                      ].map(({ label, value, color }) => (
                        <div key={label} className="p-1.5 rounded-lg bg-white dark:bg-slate-800/80 border border-slate-100 dark:border-white/5">
                          <span className="text-[9px] font-semibold text-slate-400 block uppercase">
                            {label}
                          </span>
                          <span className={`ab-stat-value text-xs sm:text-sm font-black ${color}`} data-value={value}>
                            {value.toLocaleString('pl-PL')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </ModernCard>
          );
        })}
      </div>
    </div>
  );
};
