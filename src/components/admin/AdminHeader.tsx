/**
 * Beyond Financials - Unified Administrative Workspace Header
 *
 * Shared application shell header across all 4 administrative desks:
 * - /admin/leads   (Lead Desk & Security Operations)
 * - /admin/kyc     (KYC Compliance Desk)
 * - /admin/ledger  (Ledger & Treasury Desk)
 * - /admin/loans   (Credit Underwriting Desk)
 *
 * Preserves RBAC conditional navigation visibility, admin API key access controls,
 * responsive mobile/tablet navigation drawer, and light/dark theme controls.
 */

import React, { useState, useEffect } from 'react';
import { Button } from '../ui/Button';
import { BrandLogo } from '../ui/BrandLogo';
import { ThemeToggle } from '../ui/ThemeToggle';
import { useAuth } from '../../providers/AuthProvider';
import { Link } from '../../router/Router';
import {
  Download,
  RefreshCw,
  ExternalLink,
  Activity,
  Key,
  Menu,
  X,
} from 'lucide-react';

export type AdminDeskId = 'leads' | 'kyc' | 'ledger' | 'loans';
export type AdminDeskAccent = 'blue' | 'emerald' | 'amber' | 'cyan';

interface AdminDeskMeta {
  id: AdminDeskId;
  label: string;
  subtitle: string;
  path: string;
  accent: AdminDeskAccent;
  defaultReturnLink: { to: string; label: string };
}

const ADMIN_DESKS: AdminDeskMeta[] = [
  {
    id: 'leads',
    label: 'Lead Desk',
    subtitle: 'Prospective User Acquisition & Security Operations',
    path: '/admin/leads',
    accent: 'blue',
    defaultReturnLink: { to: '/', label: 'Public Site' },
  },
  {
    id: 'kyc',
    label: 'KYC Compliance',
    subtitle: 'Tiered Identity Verification & Audit Review Desk',
    path: '/admin/kyc',
    accent: 'emerald',
    defaultReturnLink: { to: '/app', label: 'Customer Portal' },
  },
  {
    id: 'ledger',
    label: 'Ledger & Treasury',
    subtitle: 'Double-Entry General Ledger, Settlement & Reconciliation',
    path: '/admin/ledger',
    accent: 'amber',
    defaultReturnLink: { to: '/app/wallet', label: 'Customer Wallet' },
  },
  {
    id: 'loans',
    label: 'Credit Underwriting',
    subtitle: 'Loan Portfolio Oversight, Approval & Disbursement Desk',
    path: '/admin/loans',
    accent: 'cyan',
    defaultReturnLink: { to: '/app', label: 'Customer Portal' },
  },
];

const ACCENT_BADGE_CLASSES: Record<AdminDeskAccent, string> = {
  blue: 'bg-blue-500/20 text-blue-200 border-blue-400/30',
  emerald: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30',
  amber: 'bg-amber-500/20 text-amber-300 border-amber-400/30',
  cyan: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/30',
};

export interface AdminHeaderProps {
  activeDesk?: AdminDeskId;
  deskLabel?: string;
  deskSubtitle?: string;
  deskAccent?: AdminDeskAccent;
  hasAdminKey?: boolean;
  onExport?: () => void;
  onRefresh?: () => void;
  refreshLabel?: string;
  onToggleAudit?: () => void;
  isAuditOpen?: boolean;
  onOpenAuth: () => void;
  authLabel?: string;
  isExporting?: boolean;
  isRefreshing?: boolean;
  returnLink?: {
    to: string;
    label: string;
  };
  totalLeadsCount?: number;
}

export const AdminHeader: React.FC<AdminHeaderProps> = ({
  activeDesk = 'leads',
  deskLabel,
  deskSubtitle,
  deskAccent,
  hasAdminKey = false,
  onExport,
  onRefresh,
  refreshLabel = 'Refresh',
  onToggleAudit,
  isAuditOpen = false,
  onOpenAuth,
  authLabel = 'Access Key',
  isExporting = false,
  isRefreshing = false,
  returnLink,
}) => {
  const { user } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentDesk = ADMIN_DESKS.find((d) => d.id === activeDesk) || ADMIN_DESKS[0];
  const resolvedLabel = deskLabel || currentDesk.label;
  const resolvedSubtitle = deskSubtitle || currentDesk.subtitle;
  const resolvedAccent = deskAccent || currentDesk.accent;
  const resolvedReturn = returnLink || currentDesk.defaultReturnLink;

  // Preserve RBAC conditional navigation visibility when authenticated via user session
  const normalizedRoles = (user?.roles as string[] | undefined) || [];
  const isFullAdmin =
    hasAdminKey ||
    normalizedRoles.length === 0 ||
    normalizedRoles.includes('ADMIN') ||
    normalizedRoles.includes('SUPER_ADMIN');
  const canAccessKyc = isFullAdmin || normalizedRoles.includes('COMPLIANCE');
  const canAccessFinance = isFullAdmin || normalizedRoles.includes('FINANCE');

  const visibleDesks = ADMIN_DESKS.filter((desk) => {
    if (desk.id === activeDesk) return true;
    if (isFullAdmin) return true;
    if (desk.id === 'kyc') return canAccessKyc;
    if (desk.id === 'ledger' || desk.id === 'loans') return canAccessFinance;
    return false;
  });

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  return (
    <header className="bg-[#001B40] text-white border-b border-white/10 sticky top-0 z-30 shadow-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="min-h-[64px] py-2.5 flex items-center justify-between gap-3">
          {/* Brand Identity + Active Desk Badge */}
          <div className="flex items-center gap-4 min-w-0">
            <Link
              to="/"
              className="flex items-center gap-2.5 group min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
            >
              <BrandLogo variant="icon-only" size="sm" />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display font-bold text-sm tracking-tight text-white group-hover:text-blue-200 transition-colors whitespace-nowrap">
                    Beyond Financials
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold uppercase tracking-wider border whitespace-nowrap ${ACCENT_BADGE_CLASSES[resolvedAccent]}`}
                  >
                    {resolvedLabel}
                  </span>
                </div>
                <p className="hidden sm:block text-[11px] text-blue-200/75 truncate max-w-[300px] lg:max-w-[360px]">
                  {resolvedSubtitle}
                </p>
              </div>
            </Link>

            {/* Desktop Desk Switcher (lg+) */}
            <nav
              aria-label="Administrative desks"
              className="hidden xl:flex items-center gap-1 pl-4 border-l border-white/10"
            >
              {visibleDesks.map((desk) => {
                const isActive = desk.id === activeDesk;
                return (
                  <Link
                    key={desk.id}
                    to={desk.path}
                    aria-current={isActive ? 'page' : undefined}
                    className={`px-3 py-2 rounded-xl text-xs transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] ${
                      isActive
                        ? 'font-bold bg-[#0046AD] text-white shadow-xs'
                        : 'font-semibold text-blue-200 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {desk.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right Action Controls (Desktop) */}
          <div className="hidden md:flex items-center gap-2 shrink-0">
            {onToggleAudit && (
              <Button
                type="button"
                variant={isAuditOpen ? 'accent' : 'ghost'}
                size="sm"
                onClick={onToggleAudit}
                className={
                  isAuditOpen
                    ? ''
                    : 'text-blue-200 hover:text-white hover:bg-white/10 dark:text-blue-200 dark:hover:bg-white/10'
                }
                leftIcon={<Activity className="w-3.5 h-3.5" aria-hidden="true" />}
              >
                Audit Trail
              </Button>
            )}

            {onRefresh && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onRefresh}
                isLoading={isRefreshing}
                className="text-blue-200 hover:text-white hover:bg-white/10 dark:text-blue-200 dark:hover:bg-white/10"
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

            {onExport && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={onExport}
                isLoading={isExporting}
                leftIcon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
              >
                Export CSV
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenAuth}
              className="bg-white/5 border-white/20 text-blue-100 hover:text-white hover:bg-white/15 dark:bg-white/5 dark:border-white/20 dark:text-blue-100 dark:hover:bg-white/15"
              leftIcon={<Key className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />}
            >
              {authLabel}
            </Button>

            <Link
              to={resolvedReturn.to}
              className="inline-flex items-center gap-1.5 min-h-[36px] text-xs text-blue-200 hover:text-white px-2.5 py-1.5 rounded-xl hover:bg-white/10 transition-colors font-semibold whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
            >
              <span>{resolvedReturn.label}</span>
              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
            </Link>

            <ThemeToggle variant="dark-bar" />
          </div>

          {/* Mobile & Compact Controls (<md) */}
          <div className="flex md:hidden items-center gap-1 shrink-0">
            <ThemeToggle variant="dark-bar" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="admin-mobile-menu"
              aria-label={mobileMenuOpen ? 'Close admin navigation' : 'Open admin navigation'}
              className="min-h-[44px] min-w-[44px] rounded-xl inline-flex items-center justify-center bg-white/10 hover:bg-white/15 text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Tablet Desk Switcher Row (md to xl) */}
        <nav
          aria-label="Administrative desks"
          className="hidden md:flex xl:hidden items-center gap-1.5 pb-2.5 pt-1 border-t border-white/10 overflow-x-auto"
        >
          {visibleDesks.map((desk) => {
            const isActive = desk.id === activeDesk;
            return (
              <Link
                key={desk.id}
                to={desk.path}
                aria-current={isActive ? 'page' : undefined}
                className={`px-3 py-1.5 rounded-xl text-xs transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] ${
                  isActive
                    ? 'font-bold bg-[#0046AD] text-white'
                    : 'font-semibold text-blue-200 hover:text-white hover:bg-white/10'
                }`}
              >
                {desk.label}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Collapsible Mobile Navigation & Actions Panel (<md) */}
      {mobileMenuOpen && (
        <div
          id="admin-mobile-menu"
          className="md:hidden border-t border-white/10 bg-[#001533] px-4 py-4 space-y-4 shadow-xl"
        >
          <p className="text-xs text-blue-200/80">{resolvedSubtitle}</p>

          <nav aria-label="Administrative desks" className="grid grid-cols-1 gap-1.5">
            {visibleDesks.map((desk) => {
              const isActive = desk.id === activeDesk;
              return (
                <Link
                  key={desk.id}
                  to={desk.path}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm flex items-center justify-between transition-colors ${
                    isActive
                      ? 'font-bold bg-[#0046AD] text-white'
                      : 'font-semibold text-blue-100 hover:bg-white/10'
                  }`}
                >
                  <span>{desk.label}</span>
                  {isActive && (
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#FBBF24]">
                      Active
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="pt-3 border-t border-white/10 grid grid-cols-2 gap-2">
            {onRefresh && (
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onRefresh();
                }}
                isLoading={isRefreshing}
                className="bg-white/5 border-white/20 text-white hover:bg-white/15"
                leftIcon={<RefreshCw className="w-4 h-4" aria-hidden="true" />}
              >
                {refreshLabel}
              </Button>
            )}

            {onToggleAudit && (
              <Button
                type="button"
                variant={isAuditOpen ? 'accent' : 'outline'}
                size="md"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onToggleAudit();
                }}
                className={
                  isAuditOpen
                    ? ''
                    : 'bg-white/5 border-white/20 text-white hover:bg-white/15'
                }
                leftIcon={<Activity className="w-4 h-4" aria-hidden="true" />}
              >
                Audit Trail
              </Button>
            )}

            {onExport && (
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onExport();
                }}
                isLoading={isExporting}
                leftIcon={<Download className="w-4 h-4" aria-hidden="true" />}
              >
                Export CSV
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAuth();
              }}
              className="bg-white/5 border-white/20 text-blue-100 hover:bg-white/15"
              leftIcon={<Key className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />}
            >
              {authLabel}
            </Button>
          </div>

          <Link
            to={resolvedReturn.to}
            onClick={() => setMobileMenuOpen(false)}
            className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm font-semibold text-blue-200 hover:text-white transition-colors"
          >
            <span>Return to {resolvedReturn.label}</span>
            <ExternalLink className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      )}
    </header>
  );
};
