"use client";

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw, Sparkles, TrendingUp, Lightbulb } from 'lucide-react';
import { getStrategicContentIdeas } from '@/services/geminiService';
import { getUserNiche } from '@/utils/userNiche';
import { matchIndustryPack } from '@/utils/industryPacks';
import { persistIndustryNiche } from '@/utils/nicheContext';
import { useAuth } from '@/contexts/AuthContext';
import { useDataStore } from '@/stores/dataStore';
import type { StrategicIdea } from '@/types';
import { Surface } from '@/components/ui/PageHeader';
import { DashPanelHeader } from '@/components/dashboard/DashboardPrimitives';

const IdeaTypeIcon: React.FC<{ type: StrategicIdea['type'] }> = ({ type }) => {
  switch (type) {
    case 'Trending':
      return <TrendingUp className="size-4" style={{ color: 'var(--hero-accent)' }} />;
    case 'Content Gap':
      return <Lightbulb className="size-4 text-amber-500" />;
    case 'Evergreen':
      return <Sparkles className="size-4 text-slate-400" />;
    default:
      return <Sparkles className="size-4 text-slate-400" />;
  }
};

export const StrategyAssistant: React.FC = () => {
  const { user } = useAuth();
  const router = useRouter();
  const [ideas, setIdeas] = useState<StrategicIdea[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryTrigger, setRetryTrigger] = useState(0);
  
  const { brandVoiceProfiles, activeBrandVoiceId } = useDataStore();
  const activeBv = brandVoiceProfiles.find((p) => p.id === activeBrandVoiceId);
  const niche =
    activeBv?.settings?.niche?.trim() ||
    getUserNiche(user?.id);

  useEffect(() => {
    const fetchIdeas = async () => {
      if (!user) return;
      setIsLoading(true);
      setError(null);
      try {
        const result = await getStrategicContentIdeas(niche, undefined, user.id);
        setIdeas(result);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Nie udało się pobrać strategicznych pomysłów.");
      } finally {
        setIsLoading(false);
      }
    };
    fetchIdeas();
  }, [niche, user, retryTrigger]);

  const onGenerateFromIdea = (topic: string) => {
    const pack = matchIndustryPack(niche);
    const params = new URLSearchParams();
    if (topic) params.set('topic', topic);
    
    if (pack) {
      const audience = persistIndustryNiche(pack, user?.id, niche);
      params.set('niche', pack.id);
      params.set('audience', audience);
    } else {
      params.set('audience', niche);
    }
    
    router.push(`/generator?${params.toString()}`);
  };

  return (
    <Surface className="p-5 sm:p-6">
      <DashPanelHeader
        icon={<Sparkles className="size-4" />}
        title="Asystent strategiczny"
        hint={`Wskazówki dla marki: ${niche}`}
      />

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={`skeleton-${i}`} className="dash-feed-row animate-pulse">
              <div className="size-10 bg-slate-200 dark:bg-white/10 shrink-0" />
              <div className="flex flex-col gap-2 flex-grow min-w-0">
                <div className="h-3 bg-slate-200 dark:bg-white/10 w-2/3" />
                <div className="h-3 bg-slate-200 dark:bg-white/10 w-full" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="p-6 border border-red-500/20 bg-red-500/5 text-center">
          <p className="text-sm font-semibold text-red-500 mb-4">{error}</p>
          <button
            type="button"
            onClick={() => setRetryTrigger((prev) => prev + 1)}
            className="px-5 py-2.5 text-white text-xs font-semibold uppercase tracking-wider hover:brightness-110 transition inline-flex items-center gap-2"
            style={{ backgroundColor: 'var(--hero-accent)' }}
          >
            <RefreshCw className="size-4" />
            Spróbuj ponownie
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {ideas.map((idea, index) => (
            <div key={`idea-${index}`} className="dash-feed-row items-start">
              <div className="size-10 bg-slate-50 dark:bg-white/5 flex items-center justify-center shrink-0 border border-slate-200 dark:border-white/10">
                <IdeaTypeIcon type={idea.type} />
              </div>
              <div className="min-w-0 flex-grow">
                <span className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: 'var(--hero-accent)' }}>
                  {idea.type}
                </span>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white leading-tight mt-0.5">{idea.title}</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">„{idea.strategy}”</p>
              </div>
              <button
                type="button"
                onClick={() => onGenerateFromIdea(idea.title)}
                className="shrink-0 px-3 py-2 border text-xs font-semibold uppercase tracking-wider transition-colors"
                style={{
                  color: 'var(--hero-accent)',
                  borderColor: 'color-mix(in srgb, var(--hero-accent) 35%, transparent)',
                  backgroundColor: 'var(--hero-accent-soft)',
                }}
              >
                Stwórz
              </button>
            </div>
          ))}
        </div>
      )}
    </Surface>
  );
};
