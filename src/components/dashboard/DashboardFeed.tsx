"use client";

import React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Send, Clock, ArrowRight } from 'lucide-react';
import { PostIcon } from '@/components/icons/PostIcon';
import { platformConfig } from '@/config/platformConfig';
import { Platform } from '@/types';
import type { CampaignHistoryItem, ScheduledPost } from '@/types';
import { Surface } from '@/components/ui/PageHeader';
import { DashEmpty, DashPanelHeader } from '@/components/dashboard/DashboardPrimitives';

interface UpcomingFeedProps {
  posts: ScheduledPost[];
  onPublishNow: (result: ScheduledPost['result'], platform: string) => void;
}

export function UpcomingFeed({ posts, onPublishNow }: UpcomingFeedProps) {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <Surface as="section" className="dashboard-rail-panel cq-inline">
      <DashPanelHeader
        icon={<CalendarDays className="size-4" />}
        title={t('dashboard.upcomingPosts', 'Nadchodzące posty')}
        hint={posts.length > 0 ? `${posts.length} w kolejce` : undefined}
        action={
          <button
            type="button"
            onClick={() => router.push('/calendar')}
            className="text-[11px] font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            Kalendarz
          </button>
        }
      />

      {posts.length > 0 ? (
        <div className="flex flex-col gap-2">
          {posts.map((post) => {
            const config = platformConfig[post.formData?.platform || Platform.Facebook];
            return (
              <div key={post.id} className="dash-feed-row group">
                <div
                  className={`size-10 shrink-0 flex items-center justify-center border border-white/10 ${config?.selectedBgColor || 'bg-white/10'}`}
                >
                  {config && <config.icon className={`size-5 ${config.iconColor}`} />}
                </div>
                <div className="min-w-0 flex-grow">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate" title={post.formData?.topic}>
                    {post.formData?.topic?.replace(/<[^>]*>?/gm, '') || 'Bez tytułu'}
                  </p>
                  <div className="rail-meta flex items-center gap-1.5 mt-0.5">
                    <p className="text-[10px] font-medium text-slate-400 tabular-nums">
                      {new Date(post.scheduleTimestamp).toLocaleString('pl-PL', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onPublishNow(post.result, post.formData?.platform || 'Facebook')}
                  className="size-8 flex items-center justify-center text-white shrink-0 transition-opacity hover:brightness-110 sm:opacity-0 sm:group-hover:opacity-100"
                  style={{ backgroundColor: 'var(--hero-accent)' }}
                  title="Publikuj teraz"
                >
                  <Send className="size-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <DashEmpty
          icon={<CalendarDays className="size-5" />}
          title="Kolejka jest pusta"
          hint="Zaplanuj swój pierwszy post"
          action={
            <button
              type="button"
              onClick={() => router.push('/calendar')}
              className="text-xs font-semibold hover:brightness-110"
              style={{ color: 'var(--hero-accent)' }}
            >
              Otwórz kalendarz
            </button>
          }
        />
      )}
    </Surface>
  );
}

interface RecentFeedProps {
  items: CampaignHistoryItem[];
}

export function RecentFeed({ items }: RecentFeedProps) {
  const router = useRouter();

  return (
    <Surface as="section" className="dashboard-rail-panel cq-inline">
      <DashPanelHeader
        icon={<Clock className="size-4" />}
        title="Ostatnie dzieła"
        hint={items.length > 0 ? 'Kliknij, aby otworzyć w generatorze' : undefined}
      />

      {items.length > 0 ? (
        <div className="flex flex-col gap-2">
          {items.map((item) => {
            const platform = item.formData?.platform || Platform.Facebook;
            const config = platformConfig[platform];
            const Icon = config?.icon || PostIcon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  const params = new URLSearchParams();
                  params.set('inspirationId', item.id);
                  router.push(`/generator?${params.toString()}`);
                }}
                className="dash-feed-row w-full text-left group"
              >
                <div
                  className={`size-10 shrink-0 flex items-center justify-center border border-white/10 ${config?.selectedBgColor || 'bg-white/10'}`}
                >
                  <Icon className={`size-5 ${config?.iconColor || 'text-slate-400'}`} />
                </div>
                <div className="min-w-0 flex-grow">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate" title={item.formData?.topic}>
                    {item.formData?.topic?.replace(/<[^>]*>?/gm, '') || 'Bez tytułu'}
                  </p>
                  <p className="rail-meta text-[10px] font-medium text-slate-400 mt-0.5 tabular-nums">
                    {new Date(item.timestamp).toLocaleDateString('pl-PL')}
                  </p>
                </div>
                <ArrowRight className="size-4 text-slate-400 group-hover:text-[var(--hero-accent)] shrink-0 transition-colors" />
              </button>
            );
          })}
        </div>
      ) : (
        <DashEmpty title="Twoja historia jest pusta" />
      )}
    </Surface>
  );
}
