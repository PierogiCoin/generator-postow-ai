import React, { useState, useEffect } from 'react';
import { Activity } from 'lucide-react';
import { Surface } from '@/components/ui/PageHeader';
import { DashPanelHeader } from '@/components/dashboard/DashboardPrimitives';

export const LivePulse: React.FC = () => {
    const [secondsToNext, setSecondsToNext] = useState(60);

    useEffect(() => {
        const interval = setInterval(() => {
            setSecondsToNext((sec) => (sec <= 1 ? 60 : sec - 1));
        }, 1000);
        return () => clearInterval(interval);
    }, []);

    return (
        <Surface className="p-5">
            <DashPanelHeader
                icon={<Activity className="size-4" />}
                title="Kolejka publikacji"
                hint="Silnik automatyzacji aktywny"
                action={
                    <span className="text-sm font-bold tabular-nums" style={{ color: 'var(--hero-accent)' }}>
                        {secondsToNext}s
                    </span>
                }
            />
            <div className="h-1 bg-slate-100 dark:bg-white/10 overflow-hidden">
                <div
                    className="h-full transition-[width] duration-1000 ease-linear"
                    style={{
                        width: `${((60 - secondsToNext) / 60) * 100}%`,
                        backgroundColor: 'var(--hero-accent)',
                    }}
                />
            </div>
            <p className="mt-2 text-[11px] text-slate-500">Następny skan kolejki zaplanowanych postów</p>
        </Surface>
    );
};
