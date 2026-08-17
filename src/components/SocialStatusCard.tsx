import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { useUIStore } from '../stores/uiStore';
import { History, RefreshCw, Wifi, Plus, Link as SocialLinkIcon } from 'lucide-react';
import { SocialHistoryModal } from './SocialHistoryModal';
import { socialConnectionsService } from '../services/socialConnectionsService';
import { loadAutoPublishPrefs } from '../utils/autoPublishPrefs';
import type { SocialConnection } from '../types/socialPublishing';
import { Surface } from '@/components/ui/PageHeader';
import { DashEmpty, DashPanelHeader } from '@/components/dashboard/DashboardPrimitives';

const PLATFORM_ICONS: Record<string, string> = {
    facebook: '👥', instagram: '📸', linkedin: '💼', twitter: '𝕏', tiktok: '🎵'
};
const PLATFORM_NAMES: Record<string, string> = {
    facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', twitter: 'X (Twitter)', tiktok: 'TikTok'
};

export const SocialStatusCard: React.FC = () => {
    const { t } = useTranslation();
    const { user } = useAuth();
    const { setIsSocialConnectionsModalOpen } = useUIStore();
    const [connections, setConnections] = useState<SocialConnection[]>([]);
    const [selectedConnection, setSelectedConnection] = useState<SocialConnection | null>(null);
    const [isHistoryOpen, setIsHistoryOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [autoPublishOn, setAutoPublishOn] = useState(false);

    const load = async () => {
        if (!user) return;
        setLoading(true);
        try {
            const data = await socialConnectionsService.getConnections(user.id);
            setConnections(data);
            setAutoPublishOn(Boolean(loadAutoPublishPrefs().autoPublishToConnected));
        } catch {
            // ignore
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, [user]);

    const openHistory = (conn: SocialConnection) => {
        setSelectedConnection(conn);
        setIsHistoryOpen(true);
    };

    const statusHint =
        connections.length === 0
            ? t('dashboard.social.noConnections', 'Brak połączonych kont')
            : autoPublishOn
              ? t('dashboard.social.autoPublishActive', 'Auto-publikacja: włączona')
              : t('dashboard.social.connectedOnly', 'Połączone · auto-publikacja wyłączona');

    return (
        <Surface className="rounded-2xl p-6">
            <DashPanelHeader
                icon={<Wifi className="size-4" />}
                title={t('dashboard.social.title', 'Połączone konta')}
                hint={statusHint}
                action={
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={load}
                            disabled={loading}
                            className="size-8 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors"
                            aria-label="Odśwież"
                        >
                            <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsSocialConnectionsModalOpen(true)}
                            className="size-8 flex items-center justify-center text-white hover:brightness-110 transition-[filter]"
                            style={{ backgroundColor: 'var(--hero-accent)' }}
                            aria-label="Dodaj konto"
                        >
                            <Plus className="size-4" />
                        </button>
                    </div>
                }
            />

            {connections.length === 0 ? (
                <DashEmpty
                    icon={<Wifi className="size-5" />}
                    title="Nie masz jeszcze połączonych kont"
                    hint="Połącz Instagram, Facebook lub LinkedIn."
                    action={
                        <button
                            type="button"
                            onClick={() => setIsSocialConnectionsModalOpen(true)}
                            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border"
                            style={{
                                color: 'var(--hero-accent)',
                                borderColor: 'color-mix(in srgb, var(--hero-accent) 35%, transparent)',
                            }}
                        >
                            <SocialLinkIcon className="size-3.5" />
                            Połącz konto
                        </button>
                    }
                />
            ) : (
                <div className="flex flex-col gap-2">
                    {connections.map((conn) => (
                        <div key={conn.id} className="dash-feed-row">
                            <div className="size-10 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 flex items-center justify-center text-lg shrink-0">
                                <span>{PLATFORM_ICONS[conn.platform]}</span>
                            </div>
                            <div className="min-w-0 flex-grow">
                                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{conn.accountName}</p>
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                    {PLATFORM_NAMES[conn.platform]}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => openHistory(conn)}
                                className="size-9 flex items-center justify-center text-slate-400 hover:text-[var(--hero-accent)] transition-colors"
                                title="Historia"
                            >
                                <History className="size-4" />
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {user && (
                <SocialHistoryModal
                    isOpen={isHistoryOpen}
                    onClose={() => setIsHistoryOpen(false)}
                    connection={selectedConnection}
                    userId={user.id}
                />
            )}
        </Surface>
    );
};
