/**
 * Beyond Financials - Customer Dashboard Quick Financial Actions
 *
 * Renders:
 * - Desktop (`hidden md:block`): 4 structured action cards
 *   (Bank Transfer, Fund Savings, Loan Repayment, Pay Bills)
 * - Mobile (`md:hidden`): 4 thumb-friendly action tiles
 *   (Transfers, Savings, Loans, Bills) with >= 44px touch targets
 *
 * Every action navigates strictly to its existing working route.
 */

import React from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Building2,
  HandCoins,
  PiggyBank,
  ReceiptText,
} from 'lucide-react';
import { Link } from '../../../router/Router';

interface QuickActionConfig {
  id: string;
  desktopLabel: string;
  desktopHint: string;
  desktopTo: string;
  mobileLabel: string;
  mobileTo: string;
  desktopIcon: React.ReactNode;
  mobileIcon: React.ReactNode;
  iconBgClass: string;
}

const QUICK_ACTIONS: QuickActionConfig[] = [
  {
    id: 'transfers',
    desktopLabel: 'Bank Transfer',
    desktopHint: 'Send to Nigerian bank accounts',
    desktopTo: '/app/payouts',
    mobileLabel: 'Transfers',
    mobileTo: '/app/wallet',
    desktopIcon: <Building2 className="w-4 h-4" aria-hidden="true" />,
    mobileIcon: <ArrowLeftRight className="w-5 h-5" aria-hidden="true" />,
    iconBgClass:
      'bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-300',
  },
  {
    id: 'savings',
    desktopLabel: 'Fund Savings',
    desktopHint: 'Top up target or locked vaults',
    desktopTo: '/app/savings',
    mobileLabel: 'Savings',
    mobileTo: '/app/savings',
    desktopIcon: <PiggyBank className="w-4 h-4" aria-hidden="true" />,
    mobileIcon: <PiggyBank className="w-5 h-5" aria-hidden="true" />,
    iconBgClass:
      'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
  },
  {
    id: 'loans',
    desktopLabel: 'Loan Repayment',
    desktopHint: 'Manage schedules & repayments',
    desktopTo: '/app/loans',
    mobileLabel: 'Loans',
    mobileTo: '/app/loans',
    desktopIcon: <HandCoins className="w-4 h-4" aria-hidden="true" />,
    mobileIcon: <HandCoins className="w-5 h-5" aria-hidden="true" />,
    iconBgClass:
      'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
  },
  {
    id: 'bills',
    desktopLabel: 'Pay Bills',
    desktopHint: 'Airtime, data, power & cable',
    desktopTo: '/app/bills',
    mobileLabel: 'Bills',
    mobileTo: '/app/bills',
    desktopIcon: <ReceiptText className="w-4 h-4" aria-hidden="true" />,
    mobileIcon: <ReceiptText className="w-5 h-5" aria-hidden="true" />,
    iconBgClass:
      'bg-slate-100 dark:bg-slate-800 text-[#001B40] dark:text-slate-200',
  },
];

export interface DashboardQuickActionsProps {
  hasActiveLoan?: boolean;
}

export const DashboardQuickActions: React.FC<DashboardQuickActionsProps> = ({
  hasActiveLoan = false,
}) => {
  return (
    <section aria-label="Quick financial actions">
      {/* Desktop Quick Actions Row (md+) */}
      <div className="hidden md:block space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white tracking-tight">
            Quick Actions
          </h2>
        </div>

        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 w-full min-w-0">
          {QUICK_ACTIONS.map((action) => (
            <Link
              key={action.id}
              to={action.desktopTo}
              className="group min-w-0 rounded-2xl bg-white dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 p-4 shadow-xs hover:border-[#0046AD]/50 dark:hover:border-blue-400/50 hover:shadow-sm transition-all duration-150 flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${action.iconBgClass}`}
                >
                  {action.desktopIcon}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#001B40] dark:text-white group-hover:text-[#0046AD] dark:group-hover:text-blue-400 transition-colors truncate">
                    {action.desktopLabel}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {action.id === 'loans' && !hasActiveLoan
                      ? 'Check eligibility & schedules'
                      : action.desktopHint}
                  </p>
                </div>
              </div>
              <ArrowRight
                className="w-4 h-4 text-slate-400 group-hover:text-[#0046AD] dark:group-hover:text-blue-400 transition-transform group-hover:translate-x-0.5 shrink-0"
                aria-hidden="true"
              />
            </Link>
          ))}
        </div>
      </div>

      {/* Mobile 4-Tile Quick Actions Grid (<md) */}
      <div className="md:hidden grid grid-cols-4 gap-2.5">
        {QUICK_ACTIONS.map((action) => (
          <Link
            key={action.id}
            to={action.mobileTo}
            className="min-h-[78px] min-w-[44px] rounded-2xl bg-white dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 px-1.5 py-3 shadow-xs active:scale-[0.98] transition-all flex flex-col items-center justify-center gap-2 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]"
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${action.iconBgClass}`}
            >
              {action.mobileIcon}
            </div>
            <span className="text-[11px] font-bold text-[#001B40] dark:text-slate-100 leading-tight truncate max-w-full">
              {action.mobileLabel}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
};
