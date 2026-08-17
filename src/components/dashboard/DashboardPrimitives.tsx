import React from 'react';

export function DashKicker({ children }: { children: React.ReactNode }) {
  return <p className="dash-kicker">{children}</p>;
}

export function DashPanelHeader({
  icon,
  title,
  hint,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 mb-4">
      <div className="flex items-center gap-3 min-w-0">
        {icon ? (
          <span
            className="size-9 shrink-0 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 flex items-center justify-center"
            style={{ color: 'var(--hero-accent)' }}
          >
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
            {title}
          </h3>
          {hint ? <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">{hint}</p> : null}
        </div>
      </div>
      {action}
    </div>
  );
}

export function DashEmpty({
  icon,
  title,
  hint,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="text-center py-8 border border-dashed border-slate-200 dark:border-white/10">
      {icon ? <div className="mx-auto mb-3 flex justify-center text-slate-400">{icon}</div> : null}
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</p>
      {hint ? <p className="rail-meta text-[11px] text-slate-500 mt-1">{hint}</p> : null}
      {action ? <div className="mt-3 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function DashIslandFallback({ className = 'h-48' }: { className?: string }) {
  return (
    <div
      className={`w-full border border-slate-200/80 dark:border-white/10 bg-white/70 dark:bg-[#0a1220]/70 animate-pulse ${className}`}
      aria-hidden
    />
  );
}
