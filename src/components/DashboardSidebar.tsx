"use client";

import React, { useMemo } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { NavLink } from '@/lib/router-compat';
import { APP_NAV_ITEMS, planMeetsWithDeal } from '@/config/navConfig';
import { useAuth } from '@/contexts/AuthContext';
import { useUIStore } from '@/stores/uiStore';
import { BrandMarkIcon } from './icons/BrandMarkIcon';
import { SidebarIcon as SettingsIcon } from './icons/SidebarIcon';
import { SparklesIcon } from './icons/SparklesIcon';
import { UserPlan } from '@/types';

const groups = [
  { key: 'main', label: 'Praca', ids: ['dashboard', 'calendar'] },
  { key: 'strategy', label: 'Inteligencja', ids: ['trends', 'analyzer', 'strategist'] },
  { key: 'tools', label: 'Dystrybucja', ids: ['storyboard'] },
  { key: 'brand', label: 'Marka', ids: ['competitors', 'analytics'] },
] as const;

const badges: Record<string, string> = {
  calendar: '6',
  strategist: '3',
  analytics: '94%',
};

export function DashboardSidebar() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const pathname = usePathname();
  const { setIsPricingModalOpen } = useUIStore();

  const items = useMemo(() => APP_NAV_ITEMS.map((item) => ({
    ...item,
    disabled: item.minPlan ? !planMeetsWithDeal(user?.plan ?? UserPlan.Free, item.minPlan, user?.dealTier, user?.dealSource) : false,
  })), [user]);

  return (
    <aside className="dashboard-sidebar" aria-label="Nawigacja dashboardu">
      <NavLink to="/dashboard" className="dashboard-sidebar__brand" aria-label={t('header.homeAriaLabel')}>
        <span className="dashboard-sidebar__mark"><BrandMarkIcon className="h-5 w-5" /></span>
        <span>AI Content Pro</span>
      </NavLink>

      {user && <div className="dashboard-sidebar__workspace"><span>Workspace</span><strong>Studio Twojej Marki</strong></div>}

      <nav className="dashboard-sidebar__nav">
        {groups.map((group) => {
          const groupItems = group.ids.map((id) => items.find((item) => item.id === id)).filter(Boolean);
          return (
            <div key={group.key} className="dashboard-sidebar__group">
              <p>{group.label}</p>
              {groupItems.map((item) => item && (
                <NavLink
                  key={item.id}
                  to={item.to}
                  end={item.to === '/dashboard'}
                  title={item.disabled ? t(item.disabledTooltipKey ?? item.labelKey) : t(item.labelKey)}
                  className={({ isActive }: { isActive: boolean }) => `dashboard-sidebar__link ${isActive || pathname === item.to ? 'is-active' : ''} ${item.disabled ? 'is-disabled' : ''}`}
                >
                  <item.icon className="h-4 w-4" />
                  <span>{t(item.labelKey)}</span>
                  {badges[item.id] && <b>{badges[item.id]}</b>}
                </NavLink>
              ))}
            </div>
          );
        })}
      </nav>

      <div className="dashboard-sidebar__footer">
        <div className="dashboard-sidebar__profile"><span>Profil marki aktywny</span><strong>Studio Twojej Marki</strong><div><i /></div><small>Spójność marki <b>94%</b></small></div>
        <NavLink to="/account" className="dashboard-sidebar__link"><SettingsIcon className="h-4 w-4" /><span>Ustawienia</span></NavLink>
        <button type="button" className="dashboard-sidebar__credits" onClick={() => setIsPricingModalOpen(true)}><SparklesIcon className="h-4 w-4" />128 kredytów</button>
      </div>
    </aside>
  );
}
