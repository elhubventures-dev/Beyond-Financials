/**
 * Beyond Financials - Customer Dashboard Financial Overview Summary Cards
 *
 * Displays three authoritative financial overview cards on desktop (`Target Savings`,
 * `Active Loan Summary`, `Wealth Overview`) and compact mobile summary cards on `<md`.
 * Uses Phase 1B Card, Badge, EmptyState, LoadingState, and PrivacyAmount primitives.
 */

import React from 'react';
import {
  ArrowRight,
  HandCoins,
  PiggyBank,
  TrendingUp,
} from 'lucide-react';
import { Link } from '../../../router/Router';
import { Card } from '../../ui/Card';
import { Badge } from '../../ui/Badge';
import { EmptyState } from '../../ui/EmptyState';
import { LoadingState } from '../../ui/LoadingState';
import { PrivacyAmount } from '../../ui/PrivacyAmount';
import { formatKoboToNgn } from '../../../types/ledger';
import {
  DashboardLoanSummary,
  DashboardSavingsSummary,
  DashboardWealthSummary,
  formatShortDate,
} from '../../../utils/dashboardViewModel';

export interface DashboardSummaryCardsProps {
  savings: DashboardSavingsSummary;
  loans: DashboardLoanSummary;
  wealth: DashboardWealthSummary;
  isLoadingOverview: boolean;
  isLoadingAnalytics: boolean;
  balancesHidden: boolean;
}

export const DashboardSummaryCards: React.FC<DashboardSummaryCardsProps> = ({
  savings,
  loans,
  wealth,
  isLoadingOverview,
  isLoadingAnalytics,
  balancesHidden,
}) => {
  return (
    <section aria-label="Financial overview summaries" className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white tracking-tight">
          Financial Overview
        </h2>
        <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
          Live balances across savings, credit, and investments
        </span>
      </div>

      {/* Desktop 3-column grid / Tablet & Mobile stacked cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch w-full min-w-0">
        {/* ============================================================ */}
        {/* 1. TARGET SAVINGS SUMMARY                                    */}
        {/* ============================================================ */}
        <Card className="h-full min-w-0 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 [&>svg]:w-[18px] [&>svg]:h-[18px]">
                  <PiggyBank aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                    Target Savings
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {savings.activeVaultCount > 0
                      ? `${savings.activeVaultCount} active ${savings.activeVaultCount === 1 ? 'vault' : 'vaults'}`
                      : 'Disciplined NGN vaults'}
                  </p>
                </div>
              </div>
              {savings.progressPercent !== null && (
                <Badge variant="emerald" size="sm">
                  {savings.progressPercent}%
                </Badge>
              )}
            </div>

            {isLoadingOverview ? (
              <LoadingState variant="skeleton" rows={1} compact label="Loading savings summary" />
            ) : savings.hasVaults ? (
              <div className="space-y-3">
                <div>
                  <p className="text-xs font-semibold leading-snug tracking-[0.01em] text-slate-500 dark:text-slate-400">
                    Current Savings
                  </p>
                  <div className="mt-1 min-w-0 break-words font-display text-2xl lg:text-[26px] font-bold tracking-tight leading-tight text-[#001B40] dark:text-white tabular-amount">
                    <PrivacyAmount
                      value={formatKoboToNgn(savings.totalSavedKobo)}
                      hidden={balancesHidden}
                      ariaHiddenLabel="Hidden total savings balance"
                    />
                  </div>
                </div>

                {savings.combinedTargetKobo > 0 && savings.progressPercent !== null ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Combined target</span>
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                        <PrivacyAmount
                          value={formatKoboToNgn(savings.combinedTargetKobo)}
                          hidden={balancesHidden}
                          mask="₦••••"
                          ariaHiddenLabel="Hidden target savings amount"
                        />
                      </span>
                    </div>
                    <div
                      className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                      role="progressbar"
                      aria-valuenow={savings.progressPercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Target savings progress"
                    >
                      <div
                        className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400 transition-[width] duration-300"
                        style={{ width: `${savings.progressPercent}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {savings.primaryVaultName
                      ? `Leading vault: ${savings.primaryVaultName}. Set a goal target in Savings to track progress.`
                      : 'Add a target amount to any vault to track completion progress.'}
                  </p>
                )}
              </div>
            ) : (
              <EmptyState
                compact
                icon={<PiggyBank className="w-5 h-5" />}
                title="No active savings vaults"
                description="Create a flexible or locked vault to build dedicated NGN reserves."
              />
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <Link
              to="/app/savings"
              className="min-h-[44px] -my-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] rounded-lg px-1"
            >
              <span>Manage Savings</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </Card>

        {/* ============================================================ */}
        {/* 2. ACTIVE LOAN SUMMARY (Desktop always; Mobile if active/pending) */}
        {/* ============================================================ */}
        <Card
          className={`${
            loans.state === 'EMPTY' ? 'hidden md:flex' : 'flex'
          } h-full min-w-0 flex-col justify-between gap-4`}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 [&>svg]:w-[18px] [&>svg]:h-[18px]">
                  <HandCoins aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                    Active Loan Summary
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {loans.productName || 'Transparent credit desk'}
                  </p>
                </div>
              </div>
              {loans.state !== 'EMPTY' && (
                <Badge
                  variant={loans.state === 'ACTIVE' ? 'blue' : 'amber'}
                  size="sm"
                >
                  {loans.statusLabel}
                </Badge>
              )}
            </div>

            {isLoadingOverview ? (
              <LoadingState variant="skeleton" rows={1} compact label="Loading loan summary" />
            ) : loans.state === 'ACTIVE' ? (
              <div className="space-y-3">
                <div>
                  <p className="text-xs font-semibold leading-snug tracking-[0.01em] text-slate-500 dark:text-slate-400">
                    Outstanding Balance
                  </p>
                  <div className="mt-1 min-w-0 break-words font-display text-2xl lg:text-[26px] font-bold tracking-tight leading-tight text-[#001B40] dark:text-white tabular-amount">
                    <PrivacyAmount
                      value={formatKoboToNgn(loans.totalOutstandingKobo)}
                      hidden={balancesHidden}
                      ariaHiddenLabel="Hidden outstanding loan balance"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                  <div className="min-w-0">
                    <p className="text-slate-500 dark:text-slate-400">Next Repayment</p>
                    <p className="mt-0.5 font-semibold text-[#001B40] dark:text-slate-100 tabular-nums truncate">
                      {formatShortDate(loans.nextDueDate)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-slate-500 dark:text-slate-400">Installment</p>
                    <p className="mt-0.5 font-mono font-semibold text-[#001B40] dark:text-slate-100 tabular-nums truncate">
                      {loans.nextInstallmentKobo !== null ? (
                        <PrivacyAmount
                          value={formatKoboToNgn(loans.nextInstallmentKobo)}
                          hidden={balancesHidden}
                          mask="₦••••"
                          ariaHiddenLabel="Hidden next loan installment"
                        />
                      ) : (
                        '—'
                      )}
                    </p>
                  </div>
                </div>
              </div>
            ) : loans.state === 'PENDING_REVIEW' ? (
              <div className="space-y-2.5">
                <div>
                  <p className="text-xs font-semibold leading-snug tracking-[0.01em] text-slate-500 dark:text-slate-400">
                    Requested Principal
                  </p>
                  <div className="mt-1 min-w-0 break-words font-display text-2xl lg:text-[26px] font-bold tracking-tight leading-tight text-[#001B40] dark:text-white tabular-amount">
                    <PrivacyAmount
                      value={formatKoboToNgn(loans.pendingLoanPrincipalKobo ?? 0)}
                      hidden={balancesHidden}
                      ariaHiddenLabel="Hidden pending loan amount"
                    />
                  </div>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Your credit application is currently in underwriting review. Funds disburse directly to your NGN wallet upon approval.
                </p>
              </div>
            ) : (
              <EmptyState
                compact
                icon={<HandCoins className="w-5 h-5" />}
                title="No active loan facility"
                description={
                  loans.maxEligiblePrincipalKobo > 0
                    ? `Eligible to model up to ${formatKoboToNgn(loans.maxEligiblePrincipalKobo)} with transparent repayment schedules.`
                    : 'Check your credit eligibility or preview repayment schedules anytime.'
                }
              />
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <Link
              to="/app/loans"
              className="min-h-[44px] -my-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] rounded-lg px-1"
            >
              <span>View Loans</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </Card>

        {/* ============================================================ */}
        {/* 3. WEALTH OVERVIEW                                           */}
        {/* ============================================================ */}
        <Card className="h-full min-w-0 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-300 flex items-center justify-center shrink-0 [&>svg]:w-[18px] [&>svg]:h-[18px]">
                  <TrendingUp aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                    Wealth Overview
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {wealth.activePositionCount > 0
                      ? `${wealth.activePositionCount} active ${wealth.activePositionCount === 1 ? 'position' : 'positions'}`
                      : 'Fixed-income & wealth portfolio'}
                  </p>
                </div>
              </div>
              {wealth.hasPortfolio && wealth.realizedYieldKobo > 0 && (
                <Badge variant="emerald" size="sm">
                  +Yield
                </Badge>
              )}
            </div>

            {isLoadingAnalytics ? (
              <LoadingState variant="skeleton" rows={1} compact label="Loading wealth overview" />
            ) : wealth.hasPortfolio ? (
              <div className="space-y-3">
                <div>
                  <p className="text-xs font-semibold leading-snug tracking-[0.01em] text-slate-500 dark:text-slate-400">
                    Portfolio Value
                  </p>
                  <div className="mt-1 min-w-0 break-words font-display text-2xl lg:text-[26px] font-bold tracking-tight leading-tight text-[#001B40] dark:text-white tabular-amount">
                    <PrivacyAmount
                      value={formatKoboToNgn(wealth.portfolioValueKobo)}
                      hidden={balancesHidden}
                      ariaHiddenLabel="Hidden wealth portfolio value"
                    />
                  </div>
                </div>

                {wealth.allocationSummary.length > 0 ? (
                  <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    {wealth.allocationSummary.slice(0, 2).map((slice) => (
                      <div
                        key={slice.label}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-slate-600 dark:text-slate-300 truncate">
                          {slice.label}
                        </span>
                        <span className="font-mono font-semibold text-[#001B40] dark:text-slate-100 tabular-nums shrink-0">
                          {slice.sharePercent}%
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-amount">
                    Realized yield:{' '}
                    <PrivacyAmount
                      value={formatKoboToNgn(wealth.realizedYieldKobo)}
                      hidden={balancesHidden}
                      mask="₦••••"
                      ariaHiddenLabel="Hidden realized yield"
                    />
                  </p>
                )}
              </div>
            ) : (
              <EmptyState
                compact
                icon={<TrendingUp className="w-5 h-5" />}
                title="No investment positions yet"
                description="Explore Money Market, Treasury Bills, or Sovereign Bonds to grow long-term wealth."
              />
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <Link
              to="/app/wealth"
              className="min-h-[44px] -my-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] rounded-lg px-1"
            >
              <span>View Portfolio</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
            <Link
              to="/app/investments"
              className="min-h-[44px] -my-2 inline-flex items-center text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0046AD] dark:hover:text-blue-400 px-1"
            >
              Capital Markets
            </Link>
          </div>
        </Card>
      </div>
    </section>
  );
};
