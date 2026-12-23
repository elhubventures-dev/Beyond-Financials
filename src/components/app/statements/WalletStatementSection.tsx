import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  Filter,
  Landmark,
  Mail,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { Link } from '../../../router/Router';
import { Button } from '../../ui/Button';
import { BrandLogo } from '../../ui/BrandLogo';
import { Badge } from '../../ui/Badge';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { LoadingState } from '../../ui/LoadingState';
import { KpiGrid, StatCard } from '../../ui/StatCard';
import { formatKoboToNgn, formatTransactionTypeLabel } from '../../../types/ledger';
import { MonthlyWalletStatement } from '../../../types/notificationsStatements';
import {
  DEFAULT_WALLET_STATEMENT_FILTERS,
  StatementDirectionFilter,
  StatementMonthOption,
  WalletStatementFilters,
  computeFilteredActivitySummary,
  filterWalletStatementEntries,
  formatStatementDateTime,
  getAvailableTransactionTypes,
  hasActiveStatementFilters,
} from '../../../utils/statementsViewModel';

export interface WalletStatementKpiGridProps {
  statement: MonthlyWalletStatement;
}

export const WalletStatementKpiGrid: React.FC<WalletStatementKpiGridProps> = ({
  statement,
}) => {
  return (
    <KpiGrid columns={4} label="Monthly wallet statement summary">
      <StatCard
        tone="brand"
        label="Closing Balance"
        value={formatKoboToNgn(statement.closingBalanceKobo)}
        badge={
          <Badge variant={statement.isReconciled ? 'emerald' : 'danger'} size="sm" dot>
            {statement.isReconciled ? 'Reconciled' : 'Check Needed'}
          </Badge>
        }
        subtext={`${statement.periodLabel} · ${statement.entryCount} posted ${
          statement.entryCount === 1 ? 'entry' : 'entries'
        }`}
        icon={<Wallet />}
      />
      <StatCard
        label="Opening Balance"
        value={formatKoboToNgn(statement.openingBalanceKobo)}
        subtext={`Account ${statement.accountNumber} · ${statement.kycTier.replace('_', ' ')}`}
        icon={<Landmark />}
      />
      <StatCard
        label="Total Credits"
        value={`+${formatKoboToNgn(statement.totalCreditsKobo)}`}
        subtext={`Net movement ${statement.netChangeKobo >= 0 ? '+' : '-'}${formatKoboToNgn(
          Math.abs(statement.netChangeKobo)
        )}`}
        icon={<ArrowDownLeft />}
      />
      <StatCard
        label="Total Debits"
        value={`-${formatKoboToNgn(statement.totalDebitsKobo)}`}
        subtext={
          statement.totalFeesKobo > 0
            ? `Includes ${formatKoboToNgn(statement.totalFeesKobo)} in fees`
            : 'No transaction fees in period'
        }
        icon={<ArrowUpRight />}
      />
    </KpiGrid>
  );
};

interface WalletStatementSectionProps {
  selectedMonth: string;
  recentMonths: StatementMonthOption[];
  statement: MonthlyWalletStatement | null;
  isLoading: boolean;
  error: string | null;
  isExportingCsv: boolean;
  isEmailing: boolean;
  onSelectMonth: (month: string) => void;
  onRefresh: () => void;
  onEmailStatement: () => void;
  onDownloadCsv: () => void;
  onPrint: () => void;
}

export const WalletStatementSection: React.FC<WalletStatementSectionProps> = ({
  selectedMonth,
  recentMonths,
  statement,
  isLoading,
  error,
  isExportingCsv,
  isEmailing,
  onSelectMonth,
  onRefresh,
  onEmailStatement,
  onDownloadCsv,
  onPrint,
}) => {
  const [filters, setFilters] = useState<WalletStatementFilters>(
    DEFAULT_WALLET_STATEMENT_FILTERS
  );

  // Reset search/type filters when switching statement month so entries aren't hidden unexpectedly
  useEffect(() => {
    setFilters(DEFAULT_WALLET_STATEMENT_FILTERS);
  }, [selectedMonth]);

  const availableTypes = useMemo(
    () => (statement ? getAvailableTransactionTypes(statement.entries) : []),
    [statement]
  );

  const filteredEntries = useMemo(
    () => (statement ? filterWalletStatementEntries(statement.entries, filters) : []),
    [statement, filters]
  );

  const filtersActive = hasActiveStatementFilters(filters);

  const filteredSummary = useMemo(
    () => computeFilteredActivitySummary(filteredEntries),
    [filteredEntries]
  );

  return (
    <div className="space-y-6">
      {/* Period & Export Controls */}
      <Card padding="sm" className="no-print space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-wrap">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2.5">
              <span className="whitespace-nowrap">Statement Month</span>
              <input
                type="month"
                aria-label="Statement month"
                value={selectedMonth}
                onChange={(e) => {
                  if (e.target.value) onSelectMonth(e.target.value);
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#091224] text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
              />
            </label>

            <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Quick month selection">
              {recentMonths.slice(0, 4).map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => onSelectMonth(m.value)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
                    selectedMonth === m.value
                      ? 'bg-[#0046AD] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRefresh}
              isLoading={isLoading}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Refresh
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!statement}
              isLoading={isEmailing}
              onClick={onEmailStatement}
              leftIcon={<Mail className="w-3.5 h-3.5" />}
            >
              Email Summary
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!statement}
              onClick={onPrint}
              leftIcon={<Printer className="w-3.5 h-3.5" />}
            >
              Print / PDF
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={!statement}
              isLoading={isExportingCsv}
              onClick={onDownloadCsv}
              leftIcon={<Download className="w-3.5 h-3.5" />}
            >
              Download CSV
            </Button>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Account scope: <strong className="font-semibold text-slate-700 dark:text-slate-200">Primary NGN Wallet</strong>
            {statement ? ` · ${statement.accountNumber}` : ''}
          </span>
          <span>
            Statements are issued per calendar month directly from the double-entry ledger.
          </span>
        </div>
      </Card>

      {isLoading ? (
        <Card padding="lg">
          <LoadingState
            variant="skeleton"
            rows={4}
            label="Loading monthly wallet statement…"
          />
        </Card>
      ) : error ? (
        <Card padding="lg">
          <EmptyState
            icon={<AlertTriangle className="w-6 h-6 text-amber-500" />}
            title="Wallet Statement Unavailable"
            description={error}
            action={
              <>
                <Button type="button" variant="outline" size="sm" onClick={onRefresh}>
                  Try Again
                </Button>
                <Link
                  to="/app/wallet"
                  className="inline-flex items-center gap-2 min-h-[36px] px-4 py-2 rounded-xl bg-[#0046AD] text-white text-xs font-semibold hover:bg-[#00388A] transition-colors"
                >
                  <span>Go to NGN Wallet</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </>
            }
          />
        </Card>
      ) : statement ? (
        <>
          {/* Standardized 4-column Workspace KPI Strip (screen view) */}
          <div className="no-print">
            <WalletStatementKpiGrid statement={statement} />
          </div>

          {/* Official Statement Document */}
          <article className="statement-document bg-white dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            {/* Official Statement Masthead */}
            <div className="p-5 sm:p-6 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-2 min-w-0">
                <div className="print-only-brand hidden print:block mb-2">
                  <span className="font-display font-extrabold text-lg text-[#001B40]">
                    Beyond Financials
                  </span>
                </div>
                <div className="no-print">
                  <BrandLogo size="sm" />
                </div>
                <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white tracking-tight">
                  Official Monthly NGN Wallet Statement
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {statement.periodLabel} · Statement ID{' '}
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    {statement.statementId}
                  </span>{' '}
                  · Generated {formatStatementDateTime(statement.generatedAt)}
                </p>
              </div>

              <div className="text-xs space-y-1 sm:text-right shrink-0">
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  {statement.accountHolderName}
                </div>
                <div className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  Account No: {statement.accountNumber}
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  {statement.kycTier.replace('_', ' ')} · Status: {statement.accountStatus} ·{' '}
                  <span
                    className={
                      statement.isReconciled
                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        : 'text-rose-700 dark:text-rose-400 font-semibold'
                    }
                  >
                    {statement.isReconciled ? 'Ledger Reconciled' : 'Check Required'}
                  </span>
                </div>
              </div>
            </div>

            {/* Print-Only Authoritative Balance Strip (avoids duplicating KPI grid on screen while preserving full official PDF) */}
            <div className="hidden print:grid grid-cols-4 divide-x divide-slate-200 border-b border-slate-200">
              <div className="p-4">
                <div className="text-xs font-semibold text-slate-500">Opening Balance</div>
                <div className="mt-1.5 font-display text-lg font-bold tabular-amount text-[#001B40]">
                  {formatKoboToNgn(statement.openingBalanceKobo)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-semibold text-slate-500">Total Credits</div>
                <div className="mt-1.5 font-display text-lg font-bold tabular-amount text-emerald-700">
                  +{formatKoboToNgn(statement.totalCreditsKobo)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-semibold text-slate-500">Total Debits</div>
                <div className="mt-1.5 font-display text-lg font-bold tabular-amount text-rose-700">
                  -{formatKoboToNgn(statement.totalDebitsKobo)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-semibold text-slate-500">Closing Balance</div>
                <div className="mt-1.5 font-display text-lg font-bold tabular-amount text-[#0046AD]">
                  {formatKoboToNgn(statement.closingBalanceKobo)}
                </div>
              </div>
            </div>

            {/* Interactive Transaction Filter Bar (only when entries exist) */}
            {statement.entries.length > 0 && (
              <div className="no-print px-5 sm:px-6 py-4 bg-slate-50/70 dark:bg-[#081020] border-b border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                  {/* Search */}
                  <div className="relative flex-1 min-w-0">
                    <Search
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      aria-label="Filter transactions by reference, narration, or counterparty"
                      value={filters.search}
                      onChange={(e) =>
                        setFilters((prev) => ({ ...prev, search: e.target.value }))
                      }
                      placeholder="Search reference, description, or counterparty…"
                      className="w-full min-h-[40px] pl-10 pr-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0C172B] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                    />
                  </div>

                  {/* Direction Segmented Control */}
                  <div
                    role="group"
                    aria-label="Filter by debit or credit"
                    className="inline-flex items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 self-start lg:self-auto"
                  >
                    {(
                      [
                        ['ALL', 'All'],
                        ['CREDIT', 'Credits'],
                        ['DEBIT', 'Debits'],
                      ] as Array<[StatementDirectionFilter, string]>
                    ).map(([dir, label]) => (
                      <button
                        key={dir}
                        type="button"
                        onClick={() =>
                          setFilters((prev) => ({ ...prev, direction: dir }))
                        }
                        className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          filters.direction === dir
                            ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-2xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Transaction Type Select */}
                  {availableTypes.length > 1 && (
                    <div className="flex items-center gap-2 shrink-0">
                      <Filter className="w-3.5 h-3.5 text-slate-400 hidden sm:block" aria-hidden="true" />
                      <select
                        aria-label="Filter by transaction type"
                        value={filters.transactionType}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            transactionType: e.target.value,
                          }))
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0C172B] text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                      >
                        <option value="ALL">All Types ({statement.entries.length})</option>
                        {availableTypes.map((txType) => (
                          <option key={txType} value={txType}>
                            {formatTransactionTypeLabel(txType as any)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {filtersActive && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setFilters(DEFAULT_WALLET_STATEMENT_FILTERS)}
                      leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                    >
                      Reset
                    </Button>
                  )}
                </div>

                {/* Filtered Subtotal Notice (explicitly separated from official monthly balances) */}
                {filtersActive && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                      <span className="font-semibold text-[#001B40] dark:text-white">
                        Filtered view: {filteredSummary.count} of {statement.entries.length}{' '}
                        {statement.entries.length === 1 ? 'entry' : 'entries'}
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        Credits +{formatKoboToNgn(filteredSummary.creditsKobo)}
                      </span>
                      <span className="text-rose-700 dark:text-rose-400 font-semibold">
                        Debits -{formatKoboToNgn(filteredSummary.debitsKobo)}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Official opening &amp; closing balances reflect the full month.
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Ledger Entries Content */}
            {statement.entries.length === 0 ? (
              <div className="p-6 sm:p-8">
                <EmptyState
                  compact
                  icon={<FileSpreadsheet className="w-5 h-5" />}
                  title={`No posted ledger entries for ${statement.periodLabel}`}
                  description={`Your opening and closing balance remained ${formatKoboToNgn(
                    statement.openingBalanceKobo
                  )} throughout this statement period.`}
                />
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className="p-6 sm:p-8">
                <EmptyState
                  compact
                  icon={<Search className="w-5 h-5" />}
                  title="No statement entries match your filter"
                  description="Try clearing your search keyword or switching the direction and transaction type filters."
                  action={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setFilters(DEFAULT_WALLET_STATEMENT_FILTERS)}
                    >
                      Clear Filters
                    </Button>
                  }
                />
              </div>
            ) : (
              <>
                {/* Mobile Stacked Cards (< md, hidden in print) */}
                <ul className="md:hidden no-print divide-y divide-slate-100 dark:divide-slate-800/90">
                  {filteredEntries.map((row) => {
                    const isCredit = row.creditKobo > 0;
                    return (
                      <li key={row.entryId} className="p-4 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
                              {row.narration}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {formatTransactionTypeLabel(row.transactionType as any)}
                              {row.counterpartyLabel ? ` · ${row.counterpartyLabel}` : ''}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <div
                              className={`font-mono text-sm font-bold tabular-nums ${
                                isCredit
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {isCredit
                                ? `+${formatKoboToNgn(row.creditKobo)}`
                                : `-${formatKoboToNgn(row.debitKobo)}`}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              Bal {formatKoboToNgn(row.balanceAfterKobo)}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-1 border-t border-slate-100 dark:border-slate-800/60">
                          <span>{formatStatementDateTime(row.postedAt)}</span>
                          <span className="truncate max-w-[180px]" title={row.reference}>
                            {row.reference}
                          </span>
                        </div>
                        {row.feeKobo > 0 && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            Fee: {formatKoboToNgn(row.feeKobo)}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>

                {/* Desktop & Print Official Ledger Table */}
                <div className="hidden md:block print:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        <th className="py-3 px-4 whitespace-nowrap">Date</th>
                        <th className="py-3 px-4 whitespace-nowrap">Reference</th>
                        <th className="py-3 px-4">Description</th>
                        <th className="py-3 px-4 whitespace-nowrap text-right">Debit</th>
                        <th className="py-3 px-4 whitespace-nowrap text-right">Credit</th>
                        <th className="py-3 px-4 whitespace-nowrap text-right">Running Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                      {filteredEntries.map((row) => (
                        <tr
                          key={row.entryId}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {formatStatementDateTime(row.postedAt)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-slate-700 dark:text-slate-300">
                            {row.reference}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {row.narration}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {formatTransactionTypeLabel(row.transactionType as any)}
                              {row.counterpartyLabel ? ` · ${row.counterpartyLabel}` : ''}
                              {row.feeKobo > 0 ? ` · Fee ${formatKoboToNgn(row.feeKobo)}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 font-semibold">
                            {row.debitKobo > 0 ? formatKoboToNgn(row.debitKobo) : '—'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                            {row.creditKobo > 0 ? formatKoboToNgn(row.creditKobo) : '—'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                            {formatKoboToNgn(row.balanceAfterKobo)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* Statement Verification Footer */}
            <div className="px-5 sm:px-6 py-4 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400 shrink-0" />
                <span>
                  Double-entry ledger verified · {statement.entryCount} posted{' '}
                  {statement.entryCount === 1 ? 'entry' : 'entries'}
                </span>
              </div>
              <div className="font-mono tabular-nums truncate">
                SHA-256: {statement.verificationHash.slice(0, 32)}
              </div>
            </div>
          </article>
        </>
      ) : null}
    </div>
  );
};
