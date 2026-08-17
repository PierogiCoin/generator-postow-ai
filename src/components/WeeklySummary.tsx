import React, { useState, useEffect } from 'react';
import { useNavigate } from "@/lib/router-compat";
import { useTranslation } from 'react-i18next';
import { useDataStore } from '../stores/dataStore';
import { SparklesIcon } from './icons/SparklesIcon';
import { ArrowRight } from 'lucide-react';
import { Surface } from '@/components/ui/PageHeader';
import { DashPanelHeader } from '@/components/dashboard/DashboardPrimitives';

export const WeeklySummary: React.FC = () => {
    const { history } = useDataStore();
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [summary, setSummary] = useState<string | null>(null);
    const [isEmpty, setIsEmpty] = useState(false);

    useEffect(() => {
        if (history.length < 3) {
            setIsEmpty(true);
            setSummary(null);
            return;
        }

        const oneWeekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
        const recentHistory = history.filter(item => item.timestamp > oneWeekAgo);

        if (recentHistory.length < 2) {
            setIsEmpty(true);
            setSummary(null);
            return;
        }

        setIsEmpty(false);

        const platformCounts = recentHistory.reduce((acc, item) => {
            acc[item.formData.platform] = (acc[item.formData.platform] || 0) + 1;
            return acc;
        }, {} as Record<string, number>);

        const toneCounts = recentHistory.reduce((acc, item) => {
            acc[item.formData.tone] = (acc[item.formData.tone] || 0) + 1;
            return acc;
        }, {} as Record<string, number>);

        const mostUsedPlatform = Object.keys(platformCounts).reduce((a, b) => platformCounts[a] > platformCounts[b] ? a : b);
        const mostUsedTone = Object.keys(toneCounts).reduce((a, b) => toneCounts[a] > toneCounts[b] ? a : b);

        setSummary(t('dashboard.weeklySummary.summary', { platform: mostUsedPlatform, tone: t(`enums.Tone.${mostUsedTone}`).toLowerCase() }));

    }, [history, t]);

    if (isEmpty) {
        return (
            <Surface className="rounded-2xl p-6">
                <DashPanelHeader
                    icon={<SparklesIcon className="size-4" />}
                    title="Podsumowanie tygodnia"
                />
                <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                    Dodaj pierwszy brief, aby zobaczyć statystyki kampanii.
                </p>
                <button
                    type="button"
                    onClick={() => navigate('/generator')}
                    className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold hover:brightness-110 transition-[filter]"
                    style={{ color: 'var(--hero-accent)' }}
                >
                    Wygeneruj warianty <ArrowRight className="size-3.5" />
                </button>
            </Surface>
        );
    }

    if (!summary) return null;

    return (
        <Surface accent className="rounded-2xl p-6">
            <DashPanelHeader
                icon={<SparklesIcon className="size-4" />}
                title="Podsumowanie tygodnia"
            />
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{summary}</p>
        </Surface>
    );
};
