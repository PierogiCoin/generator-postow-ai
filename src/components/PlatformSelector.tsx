import React from 'react';
import { Platform } from '../types';
import { platformConfig } from '@/config/platformConfig';
import { CheckIcon } from './icons/CheckIcon';

interface PlatformSelectorProps {
  mode?: 'single' | 'multiple';
  value: Platform | Platform[];
  onChange: (newValue: Platform | Platform[]) => void;
  className?: string;
}

export const PlatformSelector: React.FC<PlatformSelectorProps> = ({ mode = 'single', value, onChange, className }) => {
  const platformsToShow = [
    Platform.Facebook,
    Platform.Instagram,
    Platform.TikTok,
    Platform.X,
    Platform.LinkedIn,
    Platform.YouTube,
  ];

  const handleSelect = (platform: Platform) => {
    if (mode === 'single') {
      onChange(platform);
    } else {
      const currentSelection = (value as Platform[]) || [];
      const isSelected = currentSelection.includes(platform);
      let newSelection;
      if (isSelected) {
        if (currentSelection.length > 1) {
          newSelection = currentSelection.filter(p => p !== platform);
        } else {
          return;
        }
      } else {
        newSelection = [...currentSelection, platform];
      }
      onChange(newSelection);
    }
  };

  if (mode === 'single') {
    return (
      <div className={`grid grid-cols-3 sm:grid-cols-6 gap-2.5 sm:gap-3 ${className || ''}`} role="radiogroup" aria-label="Wybierz platformę społecznościową">
        {platformsToShow.map(platform => {
          const config = platformConfig[platform];
          const Icon = config.icon;
          const isSelected = value === platform;
          return (
            <button
              key={platform}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => handleSelect(platform)}
              className={`group flex flex-col items-center justify-center p-3 text-center border-2 rounded-xl transition-all relative overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hero-accent)]/50 ${
                isSelected
                  ? 'border-[var(--hero-accent)] bg-emerald-500/10 dark:bg-emerald-500/15 shadow-md shadow-emerald-500/10 scale-[1.02]'
                  : 'border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-[#071018]/60 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-white/25 hover:bg-slate-50 dark:hover:bg-white/5'
              }`}
              title={platform}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2 transition-all ${
                  isSelected
                    ? 'bg-[var(--hero-accent)] text-white shadow-sm shadow-emerald-500/30'
                    : 'bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white group-hover:scale-105'
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>

              <span
                className={`text-[11px] font-bold tracking-tight transition-colors ${
                  isSelected
                    ? 'text-[var(--hero-accent)]'
                    : 'text-slate-600 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white'
                }`}
              >
                {platform}
              </span>

              {isSelected && (
                <div
                  className="absolute top-0 right-0 w-4 h-4 text-white flex items-center justify-center rounded-bl-lg bg-[var(--hero-accent)]"
                >
                  <CheckIcon className="w-2.5 h-2.5 stroke-[3]" />
                </div>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className={`grid-auto-fit-sm ${className || ''}`} role="group" aria-label="Wybierz platformy społecznościowe">
      {platformsToShow.map(platform => {
        const config = platformConfig[platform];
        const Icon = config.icon;
        const isSelected = Array.isArray(value) && value.includes(platform);
        return (
          <button
            key={platform}
            type="button"
            role="checkbox"
            aria-checked={isSelected}
            onClick={() => handleSelect(platform)}
            className={`group flex items-center gap-4 p-4 border rounded-lg cursor-pointer transition-colors text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hero-accent)]/50 ${
              isSelected
                ? 'border-[var(--hero-accent)] bg-[var(--hero-accent-soft)] dark:bg-white/5'
                : 'border-slate-200/70 dark:border-white/10 bg-white/60 dark:bg-[#071018]/40 hover:border-[var(--hero-accent)]/40'
            }`}
          >
            <div
              className={`w-5 h-5 flex items-center justify-center rounded-md border transition-colors ${
                isSelected
                  ? 'border-[var(--hero-accent)] text-white'
                  : 'border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5'
              }`}
              style={isSelected ? { backgroundColor: 'var(--hero-accent)' } : undefined}
            >
              {isSelected && <CheckIcon className="w-3 h-3 text-white stroke-[3]" />}
            </div>

            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                isSelected
                  ? 'bg-[var(--hero-accent-soft)] text-[var(--hero-accent)]'
                  : 'bg-slate-100 dark:bg-white/5 text-slate-400 dark:text-slate-600 group-hover:text-[var(--hero-accent)]'
              }`}
            >
              <Icon className="w-5 h-5" />
            </div>

            <span
              className={`text-[11px] uppercase font-semibold tracking-wider transition-colors ${
                isSelected
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-slate-500 group-hover:text-[var(--hero-accent)]'
              }`}
            >
              {platform}
            </span>
          </button>
        );
      })}
    </div>
  );
};
