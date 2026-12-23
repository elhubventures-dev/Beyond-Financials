/**
 * Beyond Financials - Unified Administrative Workspace Shell (Phase 11)
 *
 * Layout Architecture:
 * - Desktop (lg+): Persistent 256px Midnight Navy sidebar + sticky top bar with breadcrumbs & contextual actions
 * - Tablet & Mobile (<lg): Compact sticky top header + slide-over navigation drawer with 44px touch targets
 * - Single RBAC-aware navigation configuration shared across all viewports
 * - Full light & dark mode parity across all surfaces
 */

import React, { useEffect, useState, ReactNode } from 'react';
import { Link, useRouter } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { BrandLogo } from '../ui/BrandLogo';
import { ThemeToggle } from '../ui/ThemeToggle';
import { Button } from '../ui/Button';
import {
  AdminDeskId,
  AdminNavItem,
  getVisibleAdminNavGroups,
  resolveAdminAccess,
} from '../../utils/adminViewModel';
import {
  LayoutDashboard,
  ShieldCheck,
  Coins,
  Scale,
  HandCoins,
  Users,
  MessageSquare,
  ShieldAlert,
  Key,
  Menu,
  X,
  RefreshCw,
  ExternalLink,
  LogOut,
  ChevronRight,
  Building2,
  UserCog,
} from 'lucide-react';

export interface AdminBreadcrumb {
  label: string;
  to?: string;
}

export interface AdminShellProps {
  activeDesk: AdminDeskId;
  title: string;
  subtitle?: string;
  breadcrumbs?: AdminBreadcrumb[];
  hasAdminKey?: boolean;
  onOpenAuth?: () => void;
  authLabel?: string;
  onRefresh?: () => void;
  refreshLabel?: string;
  isRefreshing?: boolean;
  headerActions?: ReactNode;
  badges?: Partial<Record<NonNullable<AdminNavItem['badgeKey']>, number | null>>;
  returnLink?: {
    to: string;
    label: string;
  };
  children: ReactNode;
}

const DESK_ICONS: Record<AdminDeskId, ReactNode> = {
  overview: <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />,
  kyc: <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />,
  wealth: <Coins className="w-4 h-4 shrink-0" aria-hidden="true" />,
  ledger: <Scale className="w-4 h-4 shrink-0" aria-hidden="true" />,
  loans: <HandCoins className="w-4 h-4 shrink-0" aria-hidden="true" />,
  leads: <Users className="w-4 h-4 shrink-0" aria-hidden="true" />,
  contacts: <MessageSquare className="w-4 h-4 shrink-0" aria-hidden="true" />,
  security: <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />,
  staff: <UserCog className="w-4 h-4 shrink-0" aria-hidden="true" />,
};

export const AdminShell: React.FC<AdminShellProps> = ({
  activeDesk,
  title,
  subtitle,
  breadcrumbs,
  hasAdminKey = false,
  onOpenAuth,
  authLabel = 'Access Key',
  onRefresh,
  refreshLabel = 'Refresh',
  isRefreshing = false,
  headerActions,
  badges,
  returnLink = { to: '/app', label: 'Customer Portal' },
  children,
}) => {
  const { user, logout, isAuthenticated, isLoading } = useAuth();
  const { pathname } = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const access = resolveAdminAccess(user, hasAdminKey);
  const navGroups = getVisibleAdminNavGroups(access);

  // Close drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname, activeDesk]);

  // Body scroll lock & Escape handler while drawer is open
  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [drawerOpen]);

  const resolvedBreadcrumbs: AdminBreadcrumb[] =
    breadcrumbs && breadcrumbs.length > 0
      ? breadcrumbs
      : activeDesk === 'overview'
        ? [{ label: 'Admin', to: '/admin' }, { label: 'Overview' }]
        : [{ label: 'Admin', to: '/admin' }, { label: title }];

  const operatorName = user
    ? `${user.firstName} ${user.lastName}`
    : hasAdminKey
      ? 'Administrator Key'
      : 'Restricted Session';
  const operatorEmail = user?.email || (hasAdminKey ? 'Server API Key Verified' : 'Sign in or unlock');
  const initials = user
    ? `${user.firstName[0] || ''}${user.lastName[0] || ''}`.toUpperCase()
    : hasAdminKey
      ? 'AK'
      : 'BF';

  const renderNavGroups = (isMobile: boolean) => (
    <div className="space-y-5">
      {navGroups.map((group) => (
        <div key={group.id} className="space-y-1">
          <div className="px-3 pb-1 text-[11px] font-semibold tracking-wide text-slate-400">
            {group.label}
          </div>
          {group.items.map((item) => {
            const isActive = item.id === activeDesk;
            const badgeCount = item.badgeKey ? badges?.[item.badgeKey] : undefined;
            return (
              <Link
                key={item.id}
                to={item.path}
                aria-current={isActive ? 'page' : undefined}
                onClick={isMobile ? () => setDrawerOpen(false) : undefined}
                className={`relative flex items-center justify-between gap-2 px-3 ${
                  isMobile ? 'min-h-[44px] py-2.5 text-sm' : 'min-h-[40px] py-2 text-xs'
                } rounded-xl font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] ${
                  isActive
                    ? 'bg-[#0046AD] text-white shadow-xs'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className={isActive ? 'text-[#FBBF24]' : 'text-slate-400'}>
                    {DESK_ICONS[item.id]}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof badgeCount === 'number' && badgeCount > 0 && (
                  <span
                    className={`font-mono tabular-nums text-[11px] font-bold shrink-0 ${
                      isActive ? 'text-[#FBBF24]' : 'text-amber-300'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );

  if (isLoading && !hasAdminKey) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#060D1B] flex items-center justify-center p-6">
        <div role="status" aria-live="polite" className="text-center space-y-3">
          <div className="w-10 h-10 border-3 border-[#0046AD] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Verifying Administrative Session…
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#060D1B] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row font-sans transition-colors duration-200">
      {/* Desktop Persistent Sidebar (lg+) */}
      <aside
        aria-label="Administrative workspace navigation"
        className="hidden lg:flex flex-col w-64 bg-[#001B40] text-white border-r border-slate-800/80 shrink-0 sticky top-0 h-screen z-30"
      >
        <div className="h-16 px-5 border-b border-white/10 flex items-center justify-between shrink-0">
          <Link
            to="/admin"
            className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
          >
            <BrandLogo size="md" variant="white" />
          </Link>
        </div>

        {/* Operator Identity Summary */}
        <div className="mx-3 my-3 p-3.5 rounded-xl bg-white/5 border border-white/10 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#0046AD] text-white text-xs font-bold flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-white truncate">{operatorName}</div>
              <div className="text-[11px] text-slate-400 truncate">{operatorEmail}</div>
            </div>
          </div>
          <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-300 font-medium truncate">{access.primaryRoleLabel}</span>
            {onOpenAuth && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-1 text-[#FBBF24] hover:text-amber-300 font-semibold cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:underline"
              >
                <Key className="w-3 h-3" aria-hidden="true" />
                <span>{hasAdminKey ? 'Key Set' : authLabel}</span>
              </button>
            )}
          </div>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-1">{renderNavGroups(false)}</nav>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-white/10 space-y-1.5 shrink-0">
          <Link
            to={returnLink.to}
            className="w-full min-h-[38px] px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/8 flex items-center justify-between transition-colors"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span className="truncate">{returnLink.label}</span>
            </span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          </Link>

          <Link
            to="/"
            className="w-full min-h-[38px] px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/8 flex items-center justify-between transition-colors"
          >
            <span className="truncate">Public Website</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          </Link>

          {isAuthenticated && (
            <button
              type="button"
              onClick={() => {
                void logout();
              }}
              className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-white/5 hover:bg-rose-500/20 hover:text-rose-200 text-slate-300 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </aside>

      {/* Mobile & Tablet Top Bar (<lg) */}
      <header className="lg:hidden sticky top-0 z-40 bg-[#001B40] text-white h-14 px-3 sm:px-4 border-b border-white/10 flex items-center justify-between gap-2">
        <Link
          to="/admin"
          className="flex items-center gap-2 min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
        >
          <BrandLogo size="sm" variant="white" />
        </Link>

        <div className="flex items-center gap-1 shrink-0">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label={refreshLabel}
              className="min-h-[44px] min-w-[44px] rounded-xl inline-flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          )}

          <ThemeToggle variant="dark-bar" />

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-expanded={drawerOpen}
            aria-controls="admin-mobile-drawer"
            aria-label="Open admin navigation"
            className="min-h-[44px] min-w-[44px] rounded-xl inline-flex items-center justify-center bg-white/10 hover:bg-white/15 text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Mobile & Tablet Slide-Over Drawer (<lg) */}
      {drawerOpen && (
        <div
          id="admin-mobile-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Administrative workspace navigation"
          className="lg:hidden fixed inset-0 z-50 flex"
        >
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex flex-col w-[85vw] max-w-xs bg-[#001B40] text-white h-full shadow-2xl">
            <div className="h-14 px-4 border-b border-white/10 flex items-center justify-between shrink-0">
              <BrandLogo size="sm" variant="white" />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close admin navigation"
                className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#0046AD] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {initials}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">{operatorName}</div>
                  <div className="text-[11px] text-slate-400 truncate">{access.primaryRoleLabel}</div>
                </div>
              </div>

              <nav aria-label="Administrative desks">{renderNavGroups(true)}</nav>
            </div>

            <div className="p-4 border-t border-white/10 space-y-2.5 shrink-0">
              {onOpenAuth && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenAuth();
                  }}
                  className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Key className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />
                  <span>{hasAdminKey ? 'Update Access Key' : authLabel}</span>
                </button>
              )}

              <Link
                to={returnLink.to}
                onClick={() => setDrawerOpen(false)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-sm font-semibold text-blue-200 hover:text-white flex items-center justify-center gap-2"
              >
                <span>{returnLink.label}</span>
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </Link>

              <ThemeToggle variant="segmented" className="w-full" />

              {isAuthenticated && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    void logout();
                  }}
                  className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Desktop Top Header Bar (lg+) */}
        <header className="hidden lg:flex items-center justify-between gap-6 h-16 px-6 xl:px-8 bg-white dark:bg-[#0C172B] border-b border-slate-200/90 dark:border-slate-800 sticky top-0 z-20 transition-colors duration-200">
          <div className="min-w-0 flex items-center gap-3">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
              {resolvedBreadcrumbs.map((crumb, idx) => {
                const isLast = idx === resolvedBreadcrumbs.length - 1;
                return (
                  <React.Fragment key={`${crumb.label}-${idx}`}>
                    {idx > 0 && (
                      <ChevronRight
                        className="w-3.5 h-3.5 text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    {crumb.to && !isLast ? (
                      <Link
                        to={crumb.to}
                        className="font-medium text-slate-500 dark:text-slate-400 hover:text-[#0046AD] dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
                      >
                        {crumb.label}
                      </Link>
                    ) : (
                      <span className="font-display font-bold text-[#001B40] dark:text-white truncate">
                        {crumb.label}
                      </span>
                    )}
                  </React.Fragment>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {headerActions}
            {onRefresh && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRefresh}
                isLoading={isRefreshing}
                leftIcon={
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                }
              >
                {refreshLabel}
              </Button>
            )}
            <ThemeToggle variant="surface" />
          </div>
        </header>

        {/* Page Title & Action Strip */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 min-w-0">
          <div className="max-w-7xl mx-auto space-y-6 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-slate-800/90">
              <div className="min-w-0 space-y-1">
                <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#001B40] dark:text-white text-balance">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
                    {subtitle}
                  </p>
                )}
              </div>

              {/* Mobile/Tablet contextual actions */}
              {(headerActions || onOpenAuth) && (
                <div className="flex lg:hidden flex-wrap items-center gap-2 shrink-0">
                  {headerActions}
                  {onOpenAuth && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={onOpenAuth}
                      leftIcon={<Key className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />}
                    >
                      {hasAdminKey ? 'Key Set' : authLabel}
                    </Button>
                  )}
                </div>
              )}
            </div>

            {children}
          </div>
        </main>
      </div>
    </div>
  );
};
