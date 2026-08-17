import React from 'react';
import { useNavigate } from '@/lib/router-compat';
import { useTranslation } from 'react-i18next';
import { useDataStore } from '../stores/dataStore';
import { ArrowRight, FilePlus, CalendarPlus, PenLine } from 'lucide-react';
import { RocketLaunchIcon } from './icons/RocketLaunchIcon';
import { CalendarIcon } from './icons/CalendarIcon';
import { ClipboardDocumentListIcon } from './icons/ClipboardDocumentListIcon';
import { Surface } from '@/components/ui/PageHeader';

const StatCell: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  emptyIcon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number | string;
  trend?: string;
  emptyLabel: string;
  emptyCtaLabel: string;
  onEmptyCta: () => void;
  onClick?: () => void;
}> = ({
  icon: Icon,
  emptyIcon: EmptyIcon,
  label,
  value,
  trend,
  emptyLabel,
  emptyCtaLabel,
  onEmptyCta,
  onClick,
}) => {
  const isEmpty = value === 0;

  return (
    <div className="flex flex-col justify-between p-5 sm:p-6 rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-[#080d0b]/90 shadow-sm shadow-slate-900/5 hover:border-[var(--hero-accent)]/30 transition-all">
      <div className="flex items-center justify-between gap-2">
        <span
          className="size-10 rounded-xl border border-emerald-500/20 bg-emerald-500/10 flex items-center justify-center shrink-0 text-emerald-400"
        >
          {isEmpty ? <EmptyIcon className="size-5" /> : <Icon className="size-5" />}
        </span>
        {!isEmpty && trend ? (
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">{trend}</span>
        ) : null}
      </div>
      {isEmpty ? (
        <div className="mt-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{emptyLabel}</p>
          <button
            type="button"
            onClick={onEmptyCta}
            className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-bold hover:brightness-110 transition-colors text-[var(--hero-accent)]"
          >
            {emptyCtaLabel} <ArrowRight className="size-3.5" />
          </button>
        </div>
      ) : (
        <button type="button" onClick={onClick} className="mt-4 text-left min-w-0 group">
          <p className="font-display text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
            {value}
          </p>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400 mt-1.5 group-hover:text-[var(--hero-accent)] transition-colors">
            {label}
          </p>
        </button>
      )}
    </div>
  );
};

export const StatsGrid: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { stats, scheduledPosts, drafts } = useDataStore();

  const oneWeekFromNow = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const scheduledThisWeek = scheduledPosts.filter((p) => p.scheduleTimestamp <= oneWeekFromNow).length;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <StatCell
        icon={RocketLaunchIcon}
        emptyIcon={FilePlus}
        label={t('dashboard.terminology.variants', 'Wygenerowane warianty')}
        value={stats?.totalGenerations || 0}
        trend={t('dashboard.stats.generationsTrend')}
        emptyLabel={t('dashboard.terminology.firstBrief', 'Dodaj pierwszy brief')}
        emptyCtaLabel={t('dashboard.terminology.generateVariants', 'Wygeneruj warianty')}
        onEmptyCta={() => navigate('/generator')}
        onClick={() => navigate('/generator')}
      />
      <StatCell
        icon={CalendarIcon}
        emptyIcon={CalendarPlus}
        label={t('dashboard.terminology.scheduledPublications', 'Zaplanowane publikacje')}
        value={scheduledThisWeek}
        trend={t('dashboard.stats.scheduledTrend')}
        emptyLabel="Brak zaplanowanych publikacji w tym tygodniu"
        emptyCtaLabel="Otwórz kalendarz"
        onEmptyCta={() => navigate('/calendar')}
        onClick={() => navigate('/calendar')}
      />
      <StatCell
        icon={ClipboardDocumentListIcon}
        emptyIcon={PenLine}
        label={t('dashboard.terminology.briefsInProgress', 'Briefy w toku')}
        value={drafts.length}
        trend={t('dashboard.stats.draftsTrend')}
        emptyLabel="Brak zapisanych szkiców"
        emptyCtaLabel="Rozpocznij projekt"
        onEmptyCta={() => navigate('/generator')}
        onClick={() => navigate('/generator')}
      />
    </div>
  );
};
