import React from 'react';
import { useTranslation } from 'react-i18next';
import type { GenerationResult, FormData } from '../../types';
import { useNotifications } from '../../hooks/useNotifications';
import { useAppHandlers } from '../../hooks/useAppHandlers';
import { useDataStore } from '../../stores/dataStore';
import { ModernButton } from '../ui/ModernButton';
import { ClipboardIcon } from '../icons/ClipboardIcon';
import { CheckIcon } from '../icons/CheckIcon';
import { StarIcon } from '../icons/StarIcon';
import { CalendarIcon } from '../icons/CalendarIcon';
import { FilmIcon } from '../icons/FilmIcon';
import { ResultMoreMenu } from './ResultMoreMenu';

export interface ResultPrimaryActionsProps {
  result: GenerationResult;
  formData: FormData;
  onCopy: () => void;
  isCopied: boolean;
  onOpenCreativeStudio: () => void;
}

export const ResultPrimaryActions: React.FC<ResultPrimaryActionsProps> = ({
  result,
  formData,
  onCopy,
  isCopied,
  onOpenCreativeStudio,
}) => {
  const { t } = useTranslation();
  const notificationSystem = useNotifications();
  const appHandlers = useAppHandlers(notificationSystem.addToast, notificationSystem.addNotification);
  const { favorites } = useDataStore();
  const isFavorite = favorites.some((fav) => fav.result.id === result.id);
  const [copiedNoHash, setCopiedNoHash] = React.useState(false);

  const handleCopyTextOnly = () => {
    navigator.clipboard.writeText(result.postText);
    setCopiedNoHash(true);
    setTimeout(() => setCopiedNoHash(false), 2000);
  };

  return (
    <div className="sticky top-2 z-30 bg-white/95 dark:bg-[#070e16]/95 backdrop-blur-xl p-2.5 sm:p-3 border border-slate-200/90 dark:border-white/15 rounded-2xl flex flex-wrap items-center gap-2 mb-4 shadow-xl shadow-slate-900/10 animate-fade-in">
      <button
        type="button"
        onClick={onCopy}
        className="flex items-center gap-2 bg-[var(--hero-accent)] hover:brightness-110 active:scale-[0.98] text-white font-extrabold text-xs sm:text-sm px-4 py-2.5 rounded-xl shadow-md shadow-emerald-500/20 transition-all"
      >
        {isCopied ? <CheckIcon className="w-4 h-4" /> : <ClipboardIcon className="w-4 h-4" />}
        <span>{isCopied ? '✓ Skopiowano całość!' : 'Kopiuj z hashtagami'}</span>
      </button>

      <button
        type="button"
        onClick={handleCopyTextOnly}
        className="px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 hover:border-slate-300 dark:hover:border-white/20 transition-all"
      >
        {copiedNoHash ? '✓ Skopiowano' : 'Tylko treść'}
      </button>

      <button
        type="button"
        onClick={() => appHandlers.handleOpenScheduleModal(result, formData)}
        className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:border-[var(--hero-accent)]/50 hover:text-[var(--hero-accent)] transition-all"
      >
        <CalendarIcon className="w-4 h-4" />
        <span>{t('resultCard.actions.schedule', 'Zaplanuj')}</span>
      </button>

      <button
        type="button"
        onClick={() => appHandlers.handleAddToFavorites(result, formData)}
        disabled={isFavorite}
        className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:text-amber-500 transition-all disabled:opacity-50"
      >
        <StarIcon className={`w-4 h-4 ${isFavorite ? 'text-amber-400 fill-amber-400' : ''}`} />
        <span>{isFavorite ? t('resultCard.actions.favorited', 'Zapisano') : t('resultCard.actions.favorite', 'Zapisz')}</span>
      </button>

      <button
        type="button"
        onClick={() => appHandlers.handleOpenVideoStoryModal(result)}
        className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition-all"
      >
        <FilmIcon className="w-4 h-4" />
        <span>{t('resultCard.actions.video', 'Wideo Story')}</span>
      </button>

      <div className="ml-auto">
        <ResultMoreMenu
          result={result}
          formData={formData}
          onOpenCreativeStudio={onOpenCreativeStudio}
        />
      </div>
    </div>
  );
};
