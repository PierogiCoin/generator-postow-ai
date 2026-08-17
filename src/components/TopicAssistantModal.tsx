import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getTopicSuggestions } from '../services/geminiService';
import { useAuth } from '../contexts/AuthContext';
import { SparklesIcon } from './icons/SparklesIcon';
import { CheckIcon } from './icons/CheckIcon';
import { ModernButton } from './ui/ModernButton';
import { ModernInput } from './ui/ModernInput';

interface TopicAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentTopic: string;
  onApplySuggestion: (suggestion: string) => void;
}

export const TopicAssistantModal: React.FC<TopicAssistantModalProps> = ({
  isOpen,
  onClose,
  currentTopic,
  onApplySuggestion,
}) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [userPrompt, setUserPrompt] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async () => {
    if (!userPrompt.trim()) return;
    setIsLoading(true);
    setError(null);
    setSuggestions([]);
    try {
      if (!user) throw new Error('Musisz być zalogowany, aby używać asystenta tematów.');
      const result = await getTopicSuggestions(currentTopic, userPrompt, user.id);
      setSuggestions(result);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to get suggestions.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleApply = (suggestion: string) => {
    onApplySuggestion(suggestion);
    onClose();
  };

  if (!isOpen) return null;

  const PRESET_PROMPTS = [
    '🔥 Uczyń bardziej chwytliwym i viralowym',
    '💼 Zaproponuj kąt biznesowy i case study',
    '❓ Sformułuj jako intrygujące pytanie / mit',
    '⚡ Skróć i skup się na 1 mocnej korzyści',
    '🎯 Zaproponuj wersję pod edukacyjną karuzelę',
  ];

  return (
    <div
      className="fixed inset-0 bg-slate-950/70 backdrop-blur-xl flex items-center justify-center z-50 p-4 transition-all animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white/95 dark:bg-[#070e16]/95 border-2 border-slate-200/90 dark:border-white/15 rounded-3xl shadow-2xl p-6 sm:p-8 w-full max-w-2xl transform transition-all animate-scale-in overflow-hidden relative backdrop-blur-2xl space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-700 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20">
              <SparklesIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                {t('topicAssistant.title', 'Asystent Tematu AI')}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium">
                Dopracuj swój temat lub zamień go w chwytliwy haczyk viralowy.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Current Topic Preview */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-black/40 border border-slate-200/80 dark:border-white/10">
          <span className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-1">
            Bieżący temat:
          </span>
          <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 leading-relaxed italic">
            "{currentTopic?.replace(/<[^>]*>?/gm, '') || 'Wpisz temat lub wybierz gotową inspirację poniżej...'}"
          </p>
        </div>

        {/* Input & Action */}
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={userPrompt}
              onChange={(e) => setUserPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && userPrompt.trim()) handleGenerate();
              }}
              placeholder="Np. uczyń go bardziej chwytliwym, dodaj liczby, zrób wersję na Reels..."
              className="flex-grow w-full bg-slate-50 dark:bg-black/40 border border-slate-200/90 dark:border-white/10 rounded-xl px-4 py-3 text-xs sm:text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--hero-accent)] transition-all"
            />
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isLoading || !userPrompt.trim()}
              className="flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[var(--hero-accent)] text-white text-xs sm:text-sm font-extrabold shadow-lg shadow-emerald-500/25 hover:brightness-110 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed transition-all shrink-0"
            >
              {isLoading ? (
                <span>Generowanie…</span>
              ) : (
                <>
                  <SparklesIcon className="w-4 h-4" />
                  <span>Generuj sugestie</span>
                </>
              )}
            </button>
          </div>

          {/* Quick preset prompt pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            {PRESET_PROMPTS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setUserPrompt(preset)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 border border-slate-200/60 dark:border-white/5 text-slate-600 dark:text-slate-300 hover:text-[var(--hero-accent)] transition-all shrink-0 font-medium text-[11px]"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-500 text-xs font-bold">
            {error}
          </div>
        )}

        {/* Suggestions List */}
        {(isLoading || suggestions.length > 0) && (
          <div className="pt-2 border-t border-slate-200/70 dark:border-white/10 space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
              Propozycje tematów AI:
            </h3>

            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-12 bg-slate-100 dark:bg-white/5 rounded-xl animate-pulse border border-slate-200/50 dark:border-white/5" />
                ))}
              </div>
            ) : (
              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {suggestions.map((s, i) => (
                  <div
                    key={`suggestion-${i}`}
                    onClick={() => handleApply(s)}
                    className="group flex items-center justify-between gap-3 p-3.5 bg-slate-50/80 dark:bg-white/[0.03] hover:bg-white dark:hover:bg-white/10 rounded-xl border border-slate-200/80 dark:border-white/10 hover:border-[var(--hero-accent)]/50 transition-all shadow-sm cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 h-5 rounded-full bg-[var(--hero-accent)]/10 text-[var(--hero-accent)] flex items-center justify-center text-xs font-extrabold shrink-0">
                        {i + 1}
                      </span>
                      <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 leading-snug">
                        {s}
                      </p>
                    </div>

                    <button
                      type="button"
                      className="px-3 py-1.5 rounded-lg bg-[var(--hero-accent)] text-white text-xs font-bold shadow-sm group-hover:brightness-110 transition-all shrink-0"
                    >
                      Użyj tego
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};