/**
 * Beyond Financials - Authenticated Customer Application Shell
 *
 * Layout Architecture:
 * - Desktop (md+): Persistent Midnight Navy sidebar + sticky top bar + responsive content canvas
 * - Mobile (<md): Compact top header with live notifications + unified slide-over drawer + safe-area Option A bottom nav
 * - Single shared navigation config drives both desktop sidebar and mobile drawer
 * - Preserves all existing customer routes, RBAC admin shortcuts, and deep links
 */

import React, { useState, useRef, useEffect, useCallback, ReactNode } from 'react';
import { Link, useRouter } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { apiFetch } from '../../utils/apiSession';
import { BrandLogo } from '../ui/BrandLogo';
import { ThemeToggle } from '../ui/ThemeToggle';
import { UserAvatar } from '../ui/UserAvatar';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import {
  CustomerNotification,
  formatNotificationCategoryLabel,
} from '../../types/notificationsStatements';
import {
  LayoutDashboard,
  User,
  Shield,
  Wallet,
  ArrowLeftRight,
  PiggyBank,
  HandCoins,
  ReceiptText,
  TrendingUp,
  Coins,
  LogOut,
  Bell,
  ChevronDown,
  Menu,
  X,
  ExternalLink,
  ShieldCheck,
  Building2,
  FileText,
  CheckCheck,
} from 'lucide-react';

export type AppShellTab =
  | 'dashboard'
  | 'wallet'
  | 'savings'
  | 'loans'
  | 'bills'
  | 'investments'
  | 'wealth'
  | 'payouts'
  | 'statements'
  | 'kyc'
  | 'profile'
  | 'security';

interface AppShellProps {
  children: ReactNode;
  activeTab?: AppShellTab;
}

interface NavItemConfig {
  id: AppShellTab;
  label: string;
  pageTitle: string;
  path: string;
  icon: ReactNode;
}

interface NavGroupConfig {
  label: string;
  items: NavItemConfig[];
}

interface AdminNavItemConfig {
  id: string;
  label: string;
  path: string;
  tag: string;
  icon: ReactNode;
  accentClass: string;
  tagClass: string;
}

const NAV_GROUPS: NavGroupConfig[] = [
  {
    label: 'Core Banking',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard Overview',
        pageTitle: 'Customer Portal Overview',
        path: '/app',
        icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'wallet',
        label: 'Wallet & Transfers',
        pageTitle: 'NGN Wallet & Internal Transfers',
        path: '/app/wallet',
        icon: <Wallet className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'savings',
        label: 'Savings Vaults',
        pageTitle: 'Disciplined Savings Vaults',
        path: '/app/savings',
        icon: <PiggyBank className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'payouts',
        label: 'Bank Payouts',
        pageTitle: 'External Bank Payouts & Rails',
        path: '/app/payouts',
        icon: <Building2 className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'bills',
        label: 'Utility Bills',
        pageTitle: 'Everyday Utility Bills & Payments',
        path: '/app/bills',
        icon: <ReceiptText className="w-4 h-4 shrink-0" />,
      },
    ],
  },
  {
    label: 'Credit & Wealth',
    items: [
      {
        id: 'loans',
        label: 'Credit & Loans',
        pageTitle: 'Transparent Credit & Loans',
        path: '/app/loans',
        icon: <HandCoins className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'investments',
        label: 'Capital Markets',
        pageTitle: 'Capital Markets & Fixed Income',
        path: '/app/investments',
        icon: <TrendingUp className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'wealth',
        label: 'Wealth & Digital Assets',
        pageTitle: 'Wealth & Digital Assets',
        path: '/app/wealth',
        icon: <Coins className="w-4 h-4 shrink-0" />,
      },
    ],
  },
  {
    label: 'Account & Governance',
    items: [
      {
        id: 'statements',
        label: 'Statements & Alerts',
        pageTitle: 'Account Statements & Notifications',
        path: '/app/statements',
        icon: <FileText className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'kyc',
        label: 'Identity & KYC',
        pageTitle: 'Identity & Tiered KYC Onboarding',
        path: '/app/kyc',
        icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'profile',
        label: 'Customer Profile',
        pageTitle: 'Profile & Identity Details',
        path: '/app/profile',
        icon: <User className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'security',
        label: 'Security & Sessions',
        pageTitle: 'Security, Password & Sessions',
        path: '/app/security',
        icon: <Shield className="w-4 h-4 shrink-0" />,
      },
    ],
  },
];

// Approved Phase 1B Option A mobile bottom navigation (5 primary destinations)
const MOBILE_BOTTOM_NAV: Array<{
  id: AppShellTab;
  label: string;
  path: string;
  icon: ReactNode;
}> = [
  {
    id: 'dashboard',
    label: 'Home',
    path: '/app',
    icon: <LayoutDashboard className="w-5 h-5" />,
  },
  {
    id: 'wallet',
    label: 'Wallet',
    path: '/app/wallet',
    icon: <Wallet className="w-5 h-5" />,
  },
  {
    id: 'statements',
    label: 'Activity',
    path: '/app/statements',
    icon: <FileText className="w-5 h-5" />,
  },
  {
    id: 'savings',
    label: 'Savings',
    path: '/app/savings',
    icon: <PiggyBank className="w-5 h-5" />,
  },
  {
    id: 'profile',
    label: 'Profile',
    path: '/app/profile',
    icon: <User className="w-5 h-5" />,
  },
];

const ROUTE_PAGE_TITLES: Record<string, string> = {
  ...NAV_GROUPS.flatMap((g) => g.items).reduce(
    (acc, item) => {
      acc[item.path] = item.pageTitle;
      return acc;
    },
    {} as Record<string, string>
  ),
  '/app/capital-markets': 'Capital Markets & Fixed Income',
};

export const AppShell: React.FC<AppShellProps> = ({ children, activeTab }) => {
  const { user, logout, isAuthenticated, isLoading } = useAuth();
  const { pathname, navigate } = useRouter();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [liveNotifications, setLiveNotifications] = useState<CustomerNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);

  const userMenuRef = useRef<HTMLDivElement>(null);
  const desktopNotifRef = useRef<HTMLDivElement>(null);
  const mobileNotifRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiFetch('/api/notifications?limit=8', {
        credentials: 'include',
      });
      if (!res.ok) return;
      const payload = await res.json();
      if (payload?.success && payload?.data) {
        setLiveNotifications(payload.data.notifications || []);
        setUnreadCount(Number(payload.data.unreadCount || 0));
      }
    } catch {
      // Silent best-effort background refresh
    }
  }, [isAuthenticated]);

  // Redirect to /login if not authenticated
  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      navigate('/login', { replace: true });
    }
  }, [isLoading, isAuthenticated, navigate]);

  // Close overlays on route navigation
  useEffect(() => {
    setMobileDrawerOpen(false);
    setNotificationsOpen(false);
    setUserDropdownOpen(false);
  }, [pathname]);

  // Fetch live notifications on mount, route changes, and periodic background poll
  useEffect(() => {
    if (!isAuthenticated) return;
    loadNotifications();
    const interval = window.setInterval(loadNotifications, 45_000);
    return () => window.clearInterval(interval);
  }, [isAuthenticated, pathname, loadNotifications]);

  // Body scroll lock when mobile slide-over drawer is open
  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileDrawerOpen]);

  // Click outside + Escape dismissal for popovers & mobile drawer
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setUserDropdownOpen(false);
      }
      const insideDesktopNotif = desktopNotifRef.current?.contains(target);
      const insideMobileNotif = mobileNotifRef.current?.contains(target);
      if (!insideDesktopNotif && !insideMobileNotif) {
        setNotificationsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileDrawerOpen(false);
        setNotificationsOpen(false);
        setUserDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleToggleNotifications = () => {
    const next = !notificationsOpen;
    setNotificationsOpen(next);
    setUserDropdownOpen(false);
    if (next) {
      loadNotifications();
    }
  };

  const handleMarkSingleRead = async (item: CustomerNotification) => {
    if (!item.isRead && isAuthenticated) {
      try {
        const res = await apiFetch(`/api/notifications/${encodeURIComponent(item.id)}/read`, {
          method: 'PATCH',
          credentials: 'include',
        });
        if (res.ok) {
          setLiveNotifications((prev) =>
            prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
          );
          setUnreadCount((c) => Math.max(0, c - 1));
        }
      } catch {
        // ignore
      }
    }
    setNotificationsOpen(false);
    if (item.actionUrl) {
      navigate(item.actionUrl);
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiFetch('/api/notifications/read-all', {
        method: 'POST',
        credentials: 'include',
      });
      if (res.ok) {
        setLiveNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        setUnreadCount(0);
      }
    } catch {
      // ignore
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#060D1B] flex items-center justify-center p-6">
        <div role="status" aria-live="polite" className="text-center space-y-3">
          <div className="w-10 h-10 border-3 border-[#0046AD] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Loading Beyond Financials Portal…
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  const normalizedRoles = user.roles as string[];
  const isAdmin = normalizedRoles.includes('ADMIN') || normalizedRoles.includes('SUPER_ADMIN');
  const canReviewKyc = isAdmin || normalizedRoles.includes('COMPLIANCE');
  const canReviewLedger = isAdmin || normalizedRoles.includes('FINANCE');

  const hasAnyAdminDesk = isAdmin || canReviewKyc || canReviewLedger;

  const adminNavItems: AdminNavItemConfig[] = [
    ...(hasAnyAdminDesk
      ? [
          {
            id: 'admin-overview',
            label: 'Admin Overview',
            path: '/admin',
            tag: 'HUB',
            icon: <LayoutDashboard className="w-4 h-4 shrink-0 text-[#FBBF24]" />,
            accentClass: 'text-amber-200 hover:bg-amber-500/15',
            tagClass: 'bg-amber-400/20 text-amber-200',
          },
        ]
      : []),
    ...(canReviewLedger
      ? [
          {
            id: 'admin-ledger',
            label: 'Ledger & Treasury',
            path: '/admin/ledger',
            tag: 'GL',
            icon: <ArrowLeftRight className="w-4 h-4 shrink-0 text-blue-300" />,
            accentClass: 'text-blue-200 hover:bg-blue-500/15',
            tagClass: 'bg-blue-400/20 text-blue-200',
          },
          {
            id: 'admin-loans',
            label: 'Credit Underwriting',
            path: '/admin/loans',
            tag: 'CREDIT',
            icon: <HandCoins className="w-4 h-4 shrink-0 text-cyan-300" />,
            accentClass: 'text-cyan-200 hover:bg-cyan-500/15',
            tagClass: 'bg-cyan-400/20 text-cyan-200',
          },
        ]
      : []),
    ...(canReviewKyc
      ? [
          {
            id: 'admin-kyc',
            label: 'KYC & Wealth Compliance',
            path: '/admin/kyc',
            tag: 'KYC',
            icon: <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-400" />,
            accentClass: 'text-emerald-300 hover:bg-emerald-500/15',
            tagClass: 'bg-emerald-400/20 text-emerald-300',
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            id: 'admin-leads',
            label: 'Leads, Contacts & Security',
            path: '/admin/leads',
            tag: 'ADMIN',
            icon: <Building2 className="w-4 h-4 shrink-0 text-amber-400" />,
            accentClass: 'text-amber-300 hover:bg-amber-500/15',
            tagClass: 'bg-amber-400/20 text-amber-300',
          },
        ]
      : []),
  ];

  const isRouteActive = (itemPath: string, itemId: AppShellTab) => {
    if (pathname === itemPath) return true;
    if (itemId === 'investments' && pathname === '/app/capital-markets') return true;
    return activeTab ? activeTab === itemId && pathname === itemPath : false;
  };

  const currentPageTitle = ROUTE_PAGE_TITLES[pathname] || 'Customer Portal';
  const roleBadgeLabel = normalizedRoles.includes('SUPER_ADMIN')
    ? 'SUPER ADMIN'
    : normalizedRoles.includes('ADMIN')
    ? 'ADMIN'
    : normalizedRoles.includes('COMPLIANCE')
    ? 'COMPLIANCE'
    : normalizedRoles.includes('FINANCE')
    ? 'FINANCE'
    : 'RETAIL';

  const renderNotificationsPopover = (mode: 'mobile' | 'desktop') => (
    <div
      role="region"
      aria-label="Recent notifications"
      className={`${
        mode === 'mobile'
          ? 'fixed top-[60px] left-3 right-3 max-w-md mx-auto'
          : 'absolute right-0 mt-2 w-96'
      } bg-white dark:bg-[#0C172B] rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden z-50 text-slate-900 dark:text-slate-100`}
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
          Notifications
          <span className="ml-2 font-normal text-slate-500 dark:text-slate-400">
            {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
          </span>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={handleMarkAllNotificationsRead}
            className="text-[11px] font-bold text-[#0046AD] dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] rounded px-1 py-0.5"
          >
            <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Mark all read</span>
          </button>
        )}
      </div>

      {liveNotifications.length === 0 ? (
        <div className="px-4 py-8 text-center">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            No alerts yet
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Transfers, loan updates, utility receipts, and KYC notices will appear here.
          </p>
        </div>
      ) : (
        <ul className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {liveNotifications.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => handleMarkSingleRead(item)}
                className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer ${
                  item.isRead ? '' : 'bg-blue-50/50 dark:bg-blue-950/25'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                  <span className="font-bold text-[#0046AD] dark:text-blue-400">
                    {formatNotificationCategoryLabel(item.category)}
                  </span>
                  <span className="font-mono tabular-nums">
                    {new Date(item.createdAt).toLocaleDateString('en-NG', {
                      day: '2-digit',
                      month: 'short',
                    })}
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {item.title}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">
                  {item.message}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex items-center justify-between">
        <Link
          to="/app/statements?tab=notifications"
          onClick={() => setNotificationsOpen(false)}
          className="text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline py-1"
        >
          All alerts &amp; preferences
        </Link>
        <Link
          to="/app/statements"
          onClick={() => setNotificationsOpen(false)}
          className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white py-1"
        >
          Statements
        </Link>
      </div>
    </div>
  );

  const renderNavigationSections = (isMobileDrawer: boolean) => (
    <div className="space-y-5">
      {NAV_GROUPS.map((group) => (
        <div key={group.label} className="space-y-1">
          <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {group.label}
          </div>
          {group.items.map((item) => {
            const active = isRouteActive(item.path, item.id);
            return (
              <Link
                key={item.id}
                to={item.path}
                aria-current={active ? 'page' : undefined}
                onClick={isMobileDrawer ? () => setMobileDrawerOpen(false) : undefined}
                className={`relative flex items-center justify-between px-3 ${
                  isMobileDrawer ? 'min-h-[44px] py-2.5 text-sm' : 'min-h-[40px] py-2 text-xs'
                } rounded-xl font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] ${
                  active
                    ? 'bg-[#0046AD] text-white shadow-xs'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                {active && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#FBBF24]"
                    aria-hidden="true"
                  />
                )}
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className={active ? 'text-[#FBBF24]' : 'text-slate-400'} aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
              </Link>
            );
          })}
        </div>
      ))}

      {adminNavItems.length > 0 && (
        <div className="space-y-1 pt-3 border-t border-white/10">
          <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#FBBF24]">
            Administrative Desks
          </div>
          {adminNavItems.map((adminItem) => (
            <Link
              key={adminItem.id}
              to={adminItem.path}
              onClick={isMobileDrawer ? () => setMobileDrawerOpen(false) : undefined}
              className={`flex items-center justify-between gap-2 px-3 ${
                isMobileDrawer ? 'min-h-[44px] py-2.5 text-sm' : 'min-h-[40px] py-2 text-xs'
              } rounded-xl font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] ${adminItem.accentClass}`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span aria-hidden="true">{adminItem.icon}</span>
                <span className="truncate">{adminItem.label}</span>
              </span>
              <span
                className={`text-[9px] px-1.5 py-0.5 rounded font-mono font-bold shrink-0 ${adminItem.tagClass}`}
              >
                {adminItem.tag}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#060D1B] flex flex-col md:flex-row text-slate-900 dark:text-slate-100 font-sans transition-colors duration-200">
      {/* ==================================================== */}
      {/* DESKTOP SIDEBAR NAVIGATION */}
      {/* ==================================================== */}
      <aside
        aria-label="Customer portal navigation"
        className="hidden md:flex flex-col w-64 bg-[#001B40] text-white border-r border-slate-800/80 shrink-0 z-30 sticky top-0 h-screen"
      >
        {/* Brand Header */}
        <div className="h-16 px-5 border-b border-white/10 flex items-center justify-between shrink-0">
          <Link
            to="/"
            className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
          >
            <BrandLogo size="md" variant="white" />
          </Link>
        </div>

        {/* User Identity Chip */}
        <div className="p-3.5 mx-3 my-3 bg-white/5 border border-white/10 rounded-xl shrink-0">
          <Link
            to="/app/profile"
            aria-label="Open your profile"
            className="flex items-center gap-3 rounded-lg hover:bg-white/5 -m-1 p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
          >
            <UserAvatar
              firstName={user.firstName}
              lastName={user.lastName}
              avatarUrl={user.avatarUrl}
              className="w-9 h-9 rounded-full bg-[#0046AD] text-white font-bold text-xs shadow-inner shrink-0"
            />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold text-white truncate">
                {user.firstName} {user.lastName}
              </div>
              <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
            </div>
          </Link>
          <div className="mt-2.5 flex items-center justify-between pt-2 border-t border-white/10 text-[10px]">
            <span className="font-semibold text-emerald-400 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              {user.status}
            </span>
            <span className="text-slate-300 font-mono tracking-wide">{roleBadgeLabel}</span>
          </div>
        </div>

        {/* Scrollable Navigation Groups */}
        <nav className="flex-1 overflow-y-auto px-3 py-1">
          {renderNavigationSections(false)}
        </nav>

        {/* Sidebar Footer & Logout */}
        <div className="p-3 border-t border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => {
              void logout();
            }}
            className="w-full min-h-[40px] flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-white/5 hover:bg-rose-500/20 hover:text-rose-200 text-slate-300 text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* ==================================================== */}
      {/* MOBILE TOP BAR (<md) */}
      {/* ==================================================== */}
      <header className="md:hidden sticky top-0 z-40 bg-[#001B40] text-white px-3 sm:px-4 h-14 border-b border-white/10 flex items-center justify-between gap-2">
        <Link
          to="/app"
          className="flex items-center gap-2 min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
        >
          <BrandLogo size="sm" variant="white" />
        </Link>

        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton variant="dark-bar" />
          {/* Mobile Notification Trigger & Popover */}
          <div className="relative" ref={mobileNotifRef}>
            <button
              type="button"
              onClick={handleToggleNotifications}
              aria-expanded={notificationsOpen}
              aria-haspopup="region"
              aria-label={
                unreadCount > 0 ? `View ${unreadCount} unread notifications` : 'View notifications'
              }
              className="min-h-[44px] min-w-[44px] rounded-xl inline-flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10 transition-colors relative cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
            >
              <Bell className="w-5 h-5" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FBBF24] text-[#001B40] text-[10px] font-bold font-mono tabular-nums flex items-center justify-center ring-2 ring-[#001B40]">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
            {notificationsOpen && renderNotificationsPopover('mobile')}
          </div>

          <ThemeToggle variant="dark-bar" />

          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-expanded={mobileDrawerOpen}
            aria-controls="mobile-customer-drawer"
            aria-label="Open navigation menu"
            className="min-h-[44px] min-w-[44px] rounded-xl inline-flex items-center justify-center bg-white/10 hover:bg-white/15 text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* ==================================================== */}
      {/* MOBILE SLIDE-OVER DRAWER (SAME NAV CONFIG AS DESKTOP) */}
      {/* ==================================================== */}
      {mobileDrawerOpen && (
        <div
          id="mobile-customer-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Customer portal navigation"
          className="md:hidden fixed inset-0 z-50 flex"
        >
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-[2px] transition-opacity"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative flex flex-col w-[85vw] max-w-xs bg-[#001B40] text-white shadow-2xl z-10 h-full">
            <div className="h-14 px-4 border-b border-white/10 flex items-center justify-between shrink-0">
              <BrandLogo size="sm" variant="white" />
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
              {/* Customer Identity Summary */}
              <Link
                to="/app/profile"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Open your profile"
                className="p-3 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 flex items-center gap-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
              >
                <UserAvatar
                  firstName={user.firstName}
                  lastName={user.lastName}
                  avatarUrl={user.avatarUrl}
                  className="w-9 h-9 rounded-full bg-[#0046AD] text-white font-bold text-xs shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">
                    {user.firstName} {user.lastName}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
                </div>
                <span className="text-[10px] font-mono text-slate-300 shrink-0">
                  {roleBadgeLabel}
                </span>
              </Link>

              <nav aria-label="All portal destinations">{renderNavigationSections(true)}</nav>
            </div>

            <div className="p-4 border-t border-white/10 space-y-3 pb-safe shrink-0">
              <PWAInstallButton variant="drawer" />
              <div className="space-y-1.5">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  Appearance
                </span>
                <ThemeToggle variant="segmented" className="w-full" />
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  void logout();
                }}
                className="w-full min-h-[44px] py-2.5 px-3 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* MAIN CONTENT AREA */}
      {/* ==================================================== */}
      <div className="flex-1 flex flex-col min-w-0 pb-24 md:pb-0">
        {/* Desktop Top Header Bar */}
        <header className="hidden md:flex items-center justify-between h-16 px-6 lg:px-8 bg-white dark:bg-[#0C172B] border-b border-slate-200/80 dark:border-slate-800 sticky top-0 z-20 transition-colors duration-200">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="font-display text-base lg:text-lg font-bold tracking-tight text-[#001B40] dark:text-white truncate">
              {currentPageTitle}
            </h2>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="surface" />
            <ThemeToggle variant="surface" />

            {/* Live Customer Notifications Bell */}
            <div className="relative" ref={desktopNotifRef}>
              <button
                type="button"
                onClick={handleToggleNotifications}
                aria-expanded={notificationsOpen}
                aria-haspopup="region"
                aria-label={
                  unreadCount > 0 ? `View ${unreadCount} unread notifications` : 'View notifications'
                }
                className="min-h-[40px] min-w-[40px] rounded-xl inline-flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors relative cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#0046AD] text-white text-[10px] font-bold font-mono tabular-nums flex items-center justify-center ring-2 ring-white dark:ring-[#0C172B]">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notificationsOpen && renderNotificationsPopover('desktop')}
            </div>

            {/* User Dropdown */}
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setUserDropdownOpen(!userDropdownOpen);
                  setNotificationsOpen(false);
                }}
                aria-expanded={userDropdownOpen}
                aria-haspopup="menu"
                className="min-h-[40px] flex items-center gap-2 py-1.5 px-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]"
              >
                <UserAvatar
                  firstName={user.firstName}
                  lastName={user.lastName}
                  avatarUrl={user.avatarUrl}
                  className="w-7 h-7 rounded-full bg-[#0046AD] text-white text-xs font-bold shrink-0"
                />
                <span className="text-xs font-bold text-[#001B40] dark:text-slate-100 max-w-[140px] truncate">
                  {user.firstName} {user.lastName}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              </button>

              {userDropdownOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 bg-white dark:bg-[#0C172B] rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-2 z-50"
                >
                  <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 mb-1">
                    <div className="text-xs font-bold text-[#001B40] dark:text-white truncate">
                      {user.firstName} {user.lastName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {user.email}
                    </div>
                  </div>

                  <Link
                    to="/app/profile"
                    role="menuitem"
                    onClick={() => setUserDropdownOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                  >
                    <User className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    <span>My Profile</span>
                  </Link>

                  <Link
                    to="/app/security"
                    role="menuitem"
                    onClick={() => setUserDropdownOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                  >
                    <Shield className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    <span>Security &amp; Sessions</span>
                  </Link>

                  <Link
                    to="/"
                    role="menuitem"
                    onClick={() => setUserDropdownOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    <span>Public Website</span>
                  </Link>

                  <div className="px-2 pt-2 mt-1 border-t border-slate-100 dark:border-slate-800">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 mb-1.5">
                      Appearance
                    </div>
                    <ThemeToggle variant="segmented" className="w-full" />
                  </div>

                  <div className="pt-1 mt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserDropdownOpen(false);
                        void logout();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Dynamic Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="max-w-6xl mx-auto">{children}</div>
        </main>
      </div>

      {/* ==================================================== */}
      {/* MOBILE BOTTOM NAVIGATION BAR — APPROVED OPTION A */}
      {/* Home | Wallet | Activity | Savings | Profile */}
      {/* ==================================================== */}
      <nav
        aria-label="Primary mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0C172B]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 shadow-[0_-4px_16px_rgba(0,27,64,0.06)] pb-safe transition-colors duration-200"
      >
        <div className="grid grid-cols-5 items-stretch px-1">
          {MOBILE_BOTTOM_NAV.map((item) => {
            const active = isRouteActive(item.path, item.id);
            return (
              <Link
                key={item.id}
                to={item.path}
                aria-current={active ? 'page' : undefined}
                className={`relative min-h-[56px] min-w-[44px] flex flex-col items-center justify-center gap-1 py-1.5 px-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0046AD] ${
                  active
                    ? 'text-[#0046AD] dark:text-[#60A5FA] font-bold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-slate-200'
                }`}
              >
                {active && (
                  <span
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-b-full bg-[#0046AD] dark:bg-[#FBBF24]"
                    aria-hidden="true"
                  />
                )}
                <span aria-hidden="true">{item.icon}</span>
                <span className="leading-none truncate max-w-full">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
