import React, { useState, useEffect, useRef, useMemo } from 'react';
import { usePathname } from 'next/navigation';
import { NavLink } from "@/lib/router-compat";
import { useTranslation } from 'react-i18next';
import { SparklesIcon } from './icons/SparklesIcon';
import { BrandMarkIcon } from './icons/BrandMarkIcon';
import { ThemeToggle } from './ThemeToggle';
import { UserMenu } from './UserMenu';
import { TeamSwitcher } from './TeamSwitcher';
import { useAuth } from '../contexts/AuthContext';
import { LanguageSwitcher } from './LanguageSwitcher';
import { UserPlan } from '../types';
import { MenuIcon } from './icons/MenuIcon';
import { XMarkIcon } from './icons/XMarkIcon';
import { UserIcon } from './icons/UserIcon';
import { SearchIcon } from './icons/SearchIcon';
import { APP_NAV_ITEMS, CREATE_NAV_ITEMS, planMeetsWithDeal, type AppNavItem, type CreateNavItem } from '@/config/navConfig';

interface HeaderProps {
    isCalendarEnabled: boolean;
    onUpgradeClick: () => void;
    onLoginClick: () => void;
    onSignUpClick: () => void;
    notificationSystem: React.ReactNode;
}

type ResolvedNavItem = AppNavItem & {
    disabled: boolean;
    title: string;
};


const BottomNavItem: React.FC<{
    to: string;
    icon: React.ComponentType<{ className?: string }>;
    label: string;
}> = React.memo(({ to, icon: Icon, label }) => (
    <NavLink
        to={to}
        end={to === '/dashboard'}
        className={({ isActive }: { isActive: boolean }) =>
            `flex flex-col items-center justify-center gap-1 w-full h-full min-h-[44px] transition-all duration-300 relative ${
                isActive
                    ? 'text-emerald-400 font-extrabold scale-105'
                    : 'text-slate-400 hover:text-white'
            }`
        }
    >
        <Icon className="w-5 h-5" />
        <span className="text-[10px] font-bold tracking-tight uppercase">{label}</span>
    </NavLink>
));

const BottomNavBar: React.FC<{
    items: ResolvedNavItem[];
    onOpenCreateMenu: () => void;
    onOpenMoreMenu: () => void;
    isCreateMenuOpen?: boolean;
    isMoreMenuOpen?: boolean;
}> = React.memo(({
    items,
    onOpenCreateMenu,
    onOpenMoreMenu,
    isCreateMenuOpen = false,
    isMoreMenuOpen = false,
}) => {
    const { t } = useTranslation();
    const dashboard = items.find((i) => i.id === 'dashboard');
    const trends = items.find((i) => i.id === 'trends');
    const generator = items.find((i) => i.id === 'generator');

    return (
        <div className="sm:hidden fixed bottom-3 left-0 right-0 z-40 px-4 pointer-events-none">
            <nav
                className="pointer-events-auto grid grid-cols-5 items-center gap-1 w-full max-w-md mx-auto rounded-3xl border border-white/20 bg-slate-950/90 dark:bg-[#07101b]/95 backdrop-blur-2xl px-2 py-2 shadow-2xl shadow-emerald-950/30"
                aria-label={t('header.nav.ariaLabel')}
            >
                {dashboard && <BottomNavItem to={dashboard.to} icon={dashboard.icon} label={t(dashboard.labelKey)} />}
                {trends && <BottomNavItem to={trends.to} icon={trends.icon} label={t(trends.labelKey)} />}
                <div className="flex items-center justify-center -mt-6">
                    <button
                        type="button"
                        onClick={onOpenCreateMenu}
                        aria-haspopup="dialog"
                        aria-expanded={isCreateMenuOpen}
                        className="w-14 h-14 rounded-2xl text-white flex items-center justify-center active:scale-95 transition-all duration-300 border-4 border-slate-950 dark:border-[#07101b] bg-gradient-to-tr from-[var(--hero-accent)] via-emerald-500 to-teal-400 hover:brightness-110 shadow-xl shadow-emerald-500/40 hover:scale-105"
                        aria-label={t('header.nav.create')}
                    >
                        <SparklesIcon className="w-7 h-7 animate-pulse" />
                    </button>
                </div>
                {generator && <BottomNavItem to={generator.to} icon={generator.icon} label={t(generator.labelKey)} />}
                <button
                    type="button"
                    onClick={onOpenMoreMenu}
                    aria-haspopup="dialog"
                    aria-expanded={isMoreMenuOpen}
                    className="flex flex-col items-center justify-center gap-1 w-full h-full min-h-[44px] text-slate-400 hover:text-white transition-colors duration-200"
                >
                    <MenuIcon className="w-5 h-5" />
                    <span className="text-[10px] font-extrabold tracking-tight uppercase">{t('header.nav.more')}</span>
                </button>
            </nav>
        </div>
    );
});

const MobileCreateMenu: React.FC<{ createNavItems: CreateNavItem[], onClose: () => void }> = React.memo(({ createNavItems, onClose }) => {
    const { t } = useTranslation();
    return (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-lg z-[60] sm:hidden animate-fade-in" onClick={onClose}>
            <div className="absolute bottom-28 left-1/2 -translate-x-1/2 w-[92%] max-w-sm bg-gradient-to-br from-slate-900/95 to-slate-800/95 rounded-[3rem] border border-white/10 shadow-[0_25px_50px_-12px_rgba(0,0,0,0.5)] p-6 animate-slide-in backdrop-blur-2xl">
                <div className="grid grid-cols-2 gap-3">
                    {createNavItems.map(({ id, to, labelKey, icon: Icon, state }, i) => (
                        <NavLink
                            key={id}
                            to={to}
                            state={state}
                            onClick={onClose}
                            className="group flex flex-col items-center justify-center gap-3 p-4 bg-gradient-to-br from-white/[0.08] to-white/[0.02] rounded-2xl border border-white/[0.08] hover:border-white/[0.15] transition-all duration-300 hover:scale-105 active:scale-95 animate-fade-in-up relative overflow-hidden"
                            style={{ animationDelay: `${i * 0.08}s`, animationFillMode: 'both' }}
                        >
                            <div className="absolute inset-0 bg-gradient-to-br from-purple-600/20 to-blue-600/20 opacity-0 group-hover:opacity-100 transition-opacity duration-300 rounded-2xl"></div>
                            <div className="relative z-10 w-12 h-12 bg-gradient-to-br from-indigo-500 via-purple-600 to-pink-500 rounded-xl flex items-center justify-center text-white shadow-lg shadow-purple-500/25 rotate-6 hover:rotate-0 transition-all duration-300 group-hover:shadow-xl group-hover:shadow-purple-500/40">
                                <Icon className="w-6 h-6 transition-transform duration-300 group-hover:scale-110" />
                            </div>
                            <span className="relative z-10 font-bold text-xs text-center uppercase tracking-tight text-slate-200 group-hover:text-white transition-colors duration-300">{t(labelKey)}</span>
                        </NavLink>
                    ))}
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    className="w-full mt-6 py-3 text-sm font-bold text-slate-400 hover:text-white bg-gradient-to-r from-white/5 to-transparent rounded-xl transition-all duration-300 hover:bg-white/10 border border-white/5 hover:border-white/10"
                >
                    {t('common.close')}
                </button>
            </div>
        </div>
    );
});

export const Header: React.FC<HeaderProps> = ({
    isCalendarEnabled,
    onUpgradeClick,
    onLoginClick,
    onSignUpClick,
    notificationSystem,
}) => {
    const { user, logout, setCurrentTeamId } = useAuth();
    const { t } = useTranslation();
    const pathname = usePathname();
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [isMobileCreateMenuOpen, setIsMobileCreateMenuOpen] = useState(false);
    const [isWorkspaceSearchOpen, setIsWorkspaceSearchOpen] = useState(false);
    const [workspaceSearch, setWorkspaceSearch] = useState('');
    const [activeSearchIndex, setActiveSearchIndex] = useState(-1);
    const mobileMenuRef = useRef<HTMLDivElement>(null);
    const workspaceSearchRef = useRef<HTMLInputElement>(null);
    const searchResultRefs = useRef<Array<HTMLAnchorElement | null>>([]);

    const userPlan = user?.plan || UserPlan.Free;
    const dealTier = user?.dealTier ?? null;
    const dealSource = user?.dealSource ?? null;

    const resolvedItems = useMemo<ResolvedNavItem[]>(() => {
        return APP_NAV_ITEMS.map((item) => {
            const planLocked = item.minPlan ? !planMeetsWithDeal(userPlan, item.minPlan, dealTier, dealSource) : false;
            const gatedLocked = item.gated ? !isCalendarEnabled : false;
            const disabled = planLocked || gatedLocked;
            const titleKey = disabled ? item.disabledTooltipKey : item.enabledTooltipKey;
            return { ...item, disabled, title: titleKey ? t(titleKey) : t(item.labelKey) };
        });
    }, [isCalendarEnabled, userPlan, dealTier, dealSource, t]);

    const primaryItems = useMemo(() => resolvedItems.filter((i) => i.section === 'main'), [resolvedItems]);
    const moreItems = useMemo(() => resolvedItems.filter((i) => i.section !== 'main'), [resolvedItems]);
    const currentItem = resolvedItems.find((item) => item.to === pathname);
    const breadcrumbLabel = pathname === '/dashboard' ? 'Przegląd' : currentItem ? t(currentItem.labelKey) : 'Workspace';
    const searchResults = useMemo(() => {
        const query = workspaceSearch.trim().toLocaleLowerCase('pl-PL');
        if (!query) return resolvedItems;
        return resolvedItems.filter((item) => t(item.labelKey).toLocaleLowerCase('pl-PL').includes(query));
    }, [resolvedItems, t, workspaceSearch]);

    useEffect(() => {
        const handleKeyboard = (event: KeyboardEvent) => {
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                setIsWorkspaceSearchOpen(true);
            }
            if (event.key === 'Escape') {
                setIsMobileCreateMenuOpen(false);
                setIsWorkspaceSearchOpen(false);
            }
        };
        document.addEventListener('keydown', handleKeyboard);
        return () => document.removeEventListener('keydown', handleKeyboard);
    }, []);

    useEffect(() => {
        if (isWorkspaceSearchOpen) {
            workspaceSearchRef.current?.focus();
            setActiveSearchIndex(-1);
        }
    }, [isWorkspaceSearchOpen]);

    useEffect(() => {
        if (activeSearchIndex >= 0) {
            document.getElementById(`workspace-search-result-${activeSearchIndex}`)?.focus();
        }
    }, [activeSearchIndex]);

    useEffect(() => {
        if (isMobileMenuOpen && mobileMenuRef.current) {
            const focusableElements = mobileMenuRef.current.querySelectorAll(
                'a[href]:not([disabled]), button:not([disabled]), textarea:not([disabled]), input[type="text"]:not([disabled]), input[type="radio"]:not([disabled]), input[type="checkbox"]:not([disabled]), select:not([disabled])'
            );
            const firstElement = focusableElements[0] as HTMLElement;
            const lastElement = focusableElements[focusableElements.length - 1] as HTMLElement;

            const handleKeyDown = (e: KeyboardEvent) => {
                if (e.key === 'Escape') {
                    setIsMobileMenuOpen(false);
                }
                if (e.key === 'Tab') {
                    if (e.shiftKey) { // Shift+Tab
                        if (document.activeElement === firstElement) {
                            lastElement.focus();
                            e.preventDefault();
                        }
                    } else { // Tab
                        if (document.activeElement === lastElement) {
                            firstElement.focus();
                            e.preventDefault();
                        }
                    }
                }
            };

            document.addEventListener('keydown', handleKeyDown);
            firstElement?.focus();

            return () => document.removeEventListener('keydown', handleKeyDown);
        }
    }, [isMobileMenuOpen]);

    return (
        <>
            <header className="sticky top-0 z-[50] border-b border-amber-400/15 bg-[#111110]/95 backdrop-blur-2xl shadow-lg shadow-amber-950/10 transition-all duration-300">
                <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between">
                    <div className="flex items-center gap-3 lg:gap-5 shrink-0">
                        <NavLink to={user ? "/dashboard" : "/"} className="flex items-center gap-2.5 group shrink-0" aria-label={t('header.homeAriaLabel')}>
                            <div
                                className="rounded-xl p-2 group-hover:scale-105 transition-all duration-300 shrink-0 shadow-md shadow-emerald-500/20"
                                style={{ backgroundColor: 'var(--hero-navy)' }}
                            >
                                <BrandMarkIcon className="w-5 h-5 text-[var(--hero-accent)]" />
                            </div>
                            <h1 className="hidden md:block font-display text-base lg:text-lg font-extrabold text-white tracking-tight group-hover:text-emerald-400 transition-colors duration-300 whitespace-nowrap">
                                {t('header.title')}
                            </h1>
                        </NavLink>
                        {user && <div className="shrink-0 hidden sm:block"><TeamSwitcher user={user} onSwitchTeam={setCurrentTeamId} /></div>}
                    </div>

                    {user && (
                        <div className="hidden min-w-0 flex-1 items-center justify-center gap-3 px-4 lg:flex">
                            <div className="flex shrink-0 items-center gap-2 text-[11px] whitespace-nowrap">
                                <span className="text-amber-200/60">Pulpit</span>
                                <span className="text-amber-200/30">/</span>
                                <strong className="font-medium text-amber-100">{breadcrumbLabel}</strong>
                            </div>
                            <span className="h-4 w-px shrink-0 bg-white/10" aria-hidden="true" />
                            <div className="relative">
                                <label className="header-workspace-search">
                                    <SearchIcon className="h-3.5 w-3.5 shrink-0" />
                                    <input
                                        ref={workspaceSearchRef}
                                        type="search"
                                        aria-label="Szukaj w workspace"
                                        placeholder="Szukaj w workspace"
                                        value={workspaceSearch}
                                        aria-controls="workspace-search-results"
                                        aria-activedescendant={activeSearchIndex >= 0 ? `workspace-search-result-${activeSearchIndex}` : undefined}
                                        onFocus={() => setIsWorkspaceSearchOpen(true)}
                                        onChange={(event) => { setWorkspaceSearch(event.target.value); setActiveSearchIndex(-1); setIsWorkspaceSearchOpen(true); }}
                                        onKeyDown={(event) => {
                                            if (!isWorkspaceSearchOpen || searchResults.length === 0) return;
                                            if (event.key === 'ArrowDown') {
                                                event.preventDefault();
                                                setActiveSearchIndex((index) => (index + 1) % searchResults.length);
                                            } else if (event.key === 'ArrowUp') {
                                                event.preventDefault();
                                                setActiveSearchIndex((index) => (index <= 0 ? searchResults.length - 1 : index - 1));
                                            } else if (event.key === 'Enter' && activeSearchIndex >= 0) {
                                                event.preventDefault();
                                                searchResultRefs.current[activeSearchIndex]?.click();
                                            }
                                        }}
                                    />
                                    <kbd>⌘K</kbd>
                                </label>
                                {isWorkspaceSearchOpen && (
                                    <div id="workspace-search-results" className="header-search-results" role="listbox" aria-label="Wyniki wyszukiwania">
                                        {searchResults.length > 0 ? searchResults.map((item, index) => (
                                            <NavLink
                                                key={item.id}
                                                ref={(element) => { searchResultRefs.current[index] = element; }}
                                                id={`workspace-search-result-${index}`}
                                                to={item.to}
                                                onClick={() => { setIsWorkspaceSearchOpen(false); setWorkspaceSearch(''); setActiveSearchIndex(-1); workspaceSearchRef.current?.focus(); }}
                                                onKeyDown={(event: React.KeyboardEvent<HTMLAnchorElement>) => {
                                                    if (event.key === 'ArrowDown') {
                                                        event.preventDefault();
                                                        setActiveSearchIndex((current) => (current + 1) % searchResults.length);
                                                    } else if (event.key === 'ArrowUp') {
                                                        event.preventDefault();
                                                        setActiveSearchIndex((current) => (current <= 0 ? searchResults.length - 1 : current - 1));
                                                    }
                                                }}
                                                className={`header-search-result ${activeSearchIndex === index ? 'is-active' : ''}`}
                                                role="option"
                                                aria-selected={activeSearchIndex === index}
                                            >
                                                <item.icon className="h-4 w-4" />
                                                <span>{t(item.labelKey)}</span>
                                            </NavLink>
                                        )) : <span className="header-search-empty">Brak wyników</span>}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    <div className="flex items-center gap-4">
                        <div className="hidden sm:flex items-center gap-4">
                            <LanguageSwitcher />
                            <ThemeToggle />
                            {user && notificationSystem}
                        </div>
                        {user ? (
                            <>
                                {typeof user.credits === 'number' && (
                                    <button
                                        type="button"
                                        onClick={onUpgradeClick}
                                        className="hidden sm:flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-extrabold border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-500/50 hover:scale-105 active:scale-95 transition-all shadow-sm shadow-emerald-500/10 group"
                                        title={t('header.creditsTooltip')}
                                    >
                                        <SparklesIcon className="w-4 h-4 text-emerald-400 animate-pulse group-hover:rotate-12 transition-transform" />
                                        <span>{user.credits.toLocaleString('pl-PL')}</span>
                                        <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 font-black uppercase tracking-wider ml-0.5">
                                            + Doładuj
                                        </span>
                                    </button>
                                )}
                                <UserMenu user={user} onLogout={logout} />
                            </>
                        ) : (
                            <>
                                <div className="hidden sm:flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={onLoginClick}
                                        className="px-5 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 rounded-lg border border-slate-200 dark:border-white/15 hover:bg-slate-100/80 dark:hover:bg-white/5 transition-all duration-200"
                                    >
                                        {t('header.login')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={onSignUpClick}
                                        className="flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white rounded-lg hover:brightness-110 transition-all duration-200"
                                        style={{ backgroundColor: 'var(--hero-accent)' }}
                                    >
                                        {t('header.signup')}
                                    </button>
                                </div>
                                <button
                                    type="button"
                                    onClick={onSignUpClick}
                                    className="sm:hidden flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white rounded-lg active:scale-95 transition-all duration-200 hover:brightness-110"
                                    style={{ backgroundColor: 'var(--hero-accent)' }}
                                >
                                    {t('header.signup')}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsMobileMenuOpen(true)}
                                    className="sm:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 border border-slate-200/80 dark:border-white/10 transition-colors duration-200"
                                    aria-label={t('home.nav.openMenu')}
                                >
                                    <MenuIcon className="w-6 h-6" />
                                </button>
                            </>
                        )}
                    </div>
                </div>
            </header>

            {/* Mobile "More" Menu Drawer */}
            {isMobileMenuOpen && (
                <div
                    className="fixed inset-0 z-[100] sm:hidden"
                    ref={mobileMenuRef}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="mobile-menu-heading"
                >
                    <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-md animate-fade-in" onClick={() => setIsMobileMenuOpen(false)}></div>
                    <div className={`absolute top-0 right-0 h-full w-4/5 max-w-sm bg-white dark:bg-[#0a1220] p-8 transition-transform duration-500 ease-out border-l border-slate-200 dark:border-white/10 ${isMobileMenuOpen ? 'translate-x-0' : 'translate-x-full'} flex flex-col`}>
                        <div>
                            <div className="flex justify-between items-center mb-10">
                                <h2 id="mobile-menu-heading" className="font-display text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                                    {t('header.nav.menu')}
                                </h2>
                                <button type="button" onClick={() => setIsMobileMenuOpen(false)} className="p-2 bg-slate-100 dark:bg-white/5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors">
                                    <XMarkIcon className="w-6 h-6" />
                                </button>
                            </div>
                            <nav className="flex flex-col gap-2 overflow-y-auto custom-scrollbar">
                                {user ? (
                                    <>
                                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400 px-1 mb-1">
                                            {t('header.nav.sectionMain')}
                                        </p>
                                        {primaryItems.map(({ id, to, labelKey, icon: Icon, disabled }) => (
                                            <NavLink
                                                key={id}
                                                to={to}
                                                end={to === '/dashboard'}
                                                onClick={() => setIsMobileMenuOpen(false)}
                                                className={({ isActive }: { isActive: boolean }) =>
                                                    `flex items-center gap-3 px-4 py-3 text-sm font-semibold rounded-lg transition-colors ${
                                                        isActive
                                                            ? 'bg-[var(--hero-accent)] text-white'
                                                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                                                    } ${disabled ? 'opacity-35 pointer-events-none' : ''}`
                                                }
                                            >
                                                <Icon className="w-5 h-5 shrink-0" />
                                                {t(labelKey)}
                                            </NavLink>
                                        ))}
                                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400 px-1 mt-4 mb-1">
                                            {t('header.nav.sectionMore')}
                                        </p>
                                        {moreItems.map(({ id, to, labelKey, icon: Icon, disabled }) => (
                                            <NavLink
                                                key={id}
                                                to={to}
                                                onClick={() => setIsMobileMenuOpen(false)}
                                                className={({ isActive }: { isActive: boolean }) =>
                                                    `flex items-center gap-3 px-4 py-3 text-sm font-semibold rounded-lg transition-colors ${
                                                        isActive
                                                            ? 'bg-[var(--hero-accent-soft)] text-[var(--hero-accent)]'
                                                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                                                    } ${disabled ? 'opacity-35 pointer-events-none' : ''}`
                                                }
                                            >
                                                <Icon className="w-5 h-5 shrink-0" />
                                                {t(labelKey)}
                                            </NavLink>
                                        ))}
                                        <div className="my-4 border-t border-slate-200 dark:border-slate-800" />
                                        <NavLink
                                            to="/account"
                                            onClick={() => setIsMobileMenuOpen(false)}
                                            className={({ isActive }: { isActive: boolean }) =>
                                                `flex items-center gap-3 px-4 py-3 text-sm font-semibold rounded-lg transition-colors ${
                                                    isActive
                                                        ? 'bg-[var(--hero-accent-soft)] text-[var(--hero-accent)]'
                                                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                                                }`
                                            }
                                        >
                                            <UserIcon className="w-5 h-5 shrink-0" />
                                            {t('userMenu.myAccount')}
                                        </NavLink>
                                        <div className="my-4 border-t border-slate-200 dark:border-slate-800" />
                                        <TeamSwitcher user={user} onSwitchTeam={(id) => { setCurrentTeamId(id); setIsMobileMenuOpen(false); }} />
                                    </>
                                ) : (
                                    <div className="flex flex-col gap-4">
                                        <button type="button" onClick={() => { onLoginClick(); setIsMobileMenuOpen(false); }} className="w-full py-4 text-base font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-2xl transition-colors duration-200 hover:bg-slate-200 dark:hover:bg-slate-700">
                                            {t('header.login')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => { onSignUpClick(); setIsMobileMenuOpen(false); }}
                                            className="w-full flex items-center justify-center gap-3 py-4 text-base font-semibold text-white rounded-xl shadow-md hover:brightness-110 transition-all duration-200"
                                            style={{ backgroundColor: 'var(--hero-accent)' }}
                                        >
                                            {t('header.signup')}
                                        </button>
                                    </div>
                                )}
                            </nav>
                        </div>
                        <div className="mt-auto pt-8 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-6">
                            <LanguageSwitcher />
                            <ThemeToggle />
                        </div>
                    </div>
                </div>
            )}

            {/* Mobile "Create" menu */}
            {isMobileCreateMenuOpen && <MobileCreateMenu createNavItems={CREATE_NAV_ITEMS} onClose={() => setIsMobileCreateMenuOpen(false)} />}

            {/* Bottom Navigation Bar */}
            {user && <BottomNavBar items={resolvedItems} onOpenCreateMenu={() => setIsMobileCreateMenuOpen(true)} onOpenMoreMenu={() => setIsMobileMenuOpen(true)} />}
        </>
    );
};

export default Header;
