/**
 * Beyond Financials - Customer Dashboard Recent Transactions
 *
 * Renders:
 * - Desktop (`hidden md:block`): Clean, high-density table with Description, Date & Time,
 *   Category, Status, and right-aligned tabular Amount.
 * - Mobile (`md:hidden`): Dedicated compact touch-friendly transaction list with zero
 *   horizontal overflow on 360px–430px viewports.
 *
 * Uses authoritative `walletOverview.recentEntries` with full loading, error, and empty states.
 */

import React from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  ReceiptText,
} from 'lucide-react';
import { Link } from '../../../router/Router';
import { Card } from '../../ui/Card';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { AlertBanner } from '../../ui/AlertBanner';
import { EmptyState } from '../../ui/EmptyState';
import { LoadingState } from '../../ui/LoadingState';
import { PrivacyAmount } from '../../ui/PrivacyAmount';
import {
  CustomerStatementEntry,
  formatKoboToNgn,
  formatTransactionTypeLabel,
} from '../../../types/ledger';
import {
  formatDashboardTxTimestamp,
  getTransactionStatusMeta,
} from '../../../utils/dashboardViewModel';

export interface DashboardRecentTransactionsProps {
  entries: CustomerStatementEntry[];
  hasActiveWallet: boolean;
  isLoading: boolean;
  errorMessage: string | null;
  balancesHidden: boolean;
  onRetry: () => void;
  onSelectEntry: (entry: CustomerStatementEntry) => void;
  onOpenAddMoney: () => void;
}

export const DashboardRecentTransactions: React.FC<DashboardRecentTransactionsProps> = ({
  entries,
  hasActiveWallet,
  isLoading,
  errorMessage,
  balancesHidden,
  onRetry,
  onSelectEntry,
  onOpenAddMoney,
}) => {
  const visibleEntries = entries.slice(0, 6);
  const mobileVisibleEntries = entries.slice(0, 2);

  return (
    <section aria-label="Recent transactions">
      <Card padding="none" className="overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 sm:px-6 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white tracking-tight">
              Recent Transactions
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block">
              Latest posted double-entry movements on your NGN ledger account
            </p>
          </div>

          <Link
            to="/app/statements"
            className="min-h-[44px] px-2 -mr-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] rounded-lg"
          >
            <span className="hidden sm:inline">View All History</span>
            <span className="sm:hidden">View All</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* Content Body */}
        {isLoading ? (
          <div className="p-5 sm:p-6">
            <LoadingState variant="skeleton" rows={3} label="Loading recent transactions" />
          </div>
        ) : errorMessage ? (
          <div className="p-5 sm:p-6">
            <AlertBanner
              variant="error"
              title="Unable to load recent transactions"
              action={
                <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                  Retry
                </Button>
              }
            >
              {errorMessage}
            </AlertBanner>
          </div>
        ) : visibleEntries.length === 0 ? (
          <div className="p-5 sm:p-6">
            <EmptyState
              compact
              icon={<ReceiptText className="w-5 h-5" />}
              title={hasActiveWallet ? 'No transactions yet' : 'Wallet not activated yet'}
              description={
                hasActiveWallet
                  ? 'Deposits, internal transfers, vault movements, bill payments, and repayments will appear here.'
                  : 'Activate your dedicated 10-digit NGN ledger wallet to begin transacting and viewing statements.'
              }
              action={
                hasActiveWallet ? (
                  <Button type="button" variant="primary" size="sm" onClick={onOpenAddMoney}>
                    Add Money
                  </Button>
                ) : (
                  <Link
                    to="/app/wallet"
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0046AD] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#00388A] transition-colors"
                  >
                    <span>Open Wallet Setup</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                )
              }
            />
          </div>
        ) : (
          <>
            {/* DESKTOP TABLE (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020]/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th scope="col" className="py-3 pl-6 pr-4">
                      Description
                    </th>
                    <th scope="col" className="py-3 px-4">
                      Date &amp; Time
                    </th>
                    <th scope="col" className="py-3 px-4">
                      Category
                    </th>
                    <th scope="col" className="py-3 px-4">
                      Status
                    </th>
                    <th scope="col" className="py-3 pl-4 pr-6 text-right">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {visibleEntries.map((entry) => {
                    const isCredit = entry.direction === 'CREDIT';
                    const statusMeta = getTransactionStatusMeta(entry.status);
                    const typeLabel = formatTransactionTypeLabel(entry.transactionType);
                    const amountText = `${isCredit ? '+' : '-'}${formatKoboToNgn(entry.amountKobo)}`;

                    return (
                      <tr
                        key={entry.entryId}
                        onClick={() => onSelectEntry(entry)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectEntry(entry);
                          }
                        }}
                        aria-label={`View receipt for ${entry.narration || typeLabel}, ${amountText}`}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-blue-50/60 dark:focus-visible:bg-blue-950/30"
                      >
                        <td className="py-3.5 pl-6 pr-4 max-w-[280px]">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isCredit
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                              aria-hidden="true"
                            >
                              {isCredit ? (
                                <ArrowDownLeft className="w-4 h-4" />
                              ) : (
                                <ArrowUpRight className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#001B40] dark:text-white truncate">
                                {entry.narration || typeLabel}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                                {entry.counterpartyLabel || entry.reference}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums whitespace-nowrap">
                          {formatDashboardTxTimestamp(entry.postedAt)}
                        </td>

                        <td className="py-3.5 px-4 text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {typeLabel}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <Badge variant={statusMeta.badgeVariant} size="sm">
                            {statusMeta.label}
                          </Badge>
                        </td>

                        <td className="py-3.5 pl-4 pr-6 text-right whitespace-nowrap">
                          <span
                            className={`font-mono text-sm font-bold tabular-nums ${
                              entry.status === 'REVERSED'
                                ? 'text-slate-400 dark:text-slate-500 line-through'
                                : isCredit
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-[#001B40] dark:text-slate-100'
                            }`}
                          >
                            <PrivacyAmount
                              value={amountText}
                              hidden={balancesHidden}
                              mask={isCredit ? '+₦••••' : '-₦••••'}
                              ariaHiddenLabel="Hidden transaction amount"
                            />
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* MOBILE DEDICATED TRANSACTION LIST (<md) — Latest 2 only */}
            <ul className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
              {mobileVisibleEntries.map((entry) => {
                const isCredit = entry.direction === 'CREDIT';
                const statusMeta = getTransactionStatusMeta(entry.status);
                const typeLabel = formatTransactionTypeLabel(entry.transactionType);
                const amountText = `${isCredit ? '+' : '-'}${formatKoboToNgn(entry.amountKobo)}`;

                return (
                  <li key={entry.entryId}>
                    <button
                      type="button"
                      onClick={() => onSelectEntry(entry)}
                      className="w-full min-h-[64px] px-4 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 active:bg-slate-100 dark:active:bg-slate-800/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0046AD]"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            isCredit
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                          aria-hidden="true"
                        >
                          {isCredit ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#001B40] dark:text-white truncate">
                            {entry.narration || typeLabel}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                            {formatDashboardTxTimestamp(entry.postedAt)}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0 space-y-1 max-w-[44%]">
                        <div
                          className={`font-mono text-sm font-bold tabular-nums truncate ${
                            entry.status === 'REVERSED'
                              ? 'text-slate-400 dark:text-slate-500 line-through'
                              : isCredit
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-[#001B40] dark:text-slate-100'
                          }`}
                        >
                          <PrivacyAmount
                            value={amountText}
                            hidden={balancesHidden}
                            mask={isCredit ? '+₦••••' : '-₦••••'}
                            ariaHiddenLabel="Hidden transaction amount"
                          />
                        </div>
                        <div className="flex justify-end">
                          <Badge variant={statusMeta.badgeVariant} size="sm">
                            {statusMeta.label}
                          </Badge>
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>
    </section>
  );
};
