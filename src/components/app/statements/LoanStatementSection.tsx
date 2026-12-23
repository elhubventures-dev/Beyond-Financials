import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Download,
  FileText,
  Landmark,
  Printer,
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
import { formatKoboToNgn } from '../../../types/ledger';
import { LoanStatementDocument } from '../../../types/notificationsStatements';
import {
  formatStatementDateShort,
  formatStatementDateTime,
  summarizeLoanStatement,
} from '../../../utils/statementsViewModel';

export interface LoanSummaryOption {
  id: string;
  reference: string;
  productName: string;
  status: string;
  principalKobo: number;
  createdAt: string;
}

interface LoanStatementSectionProps {
  loanOptions: LoanSummaryOption[];
  selectedLoanId: string;
  loanStatement: LoanStatementDocument | null;
  isLoading: boolean;
  error: string | null;
  isExportingCsv: boolean;
  onSelectLoan: (loanId: string) => void;
  onRetry: () => void;
  onDownloadCsv: (loanId: string, reference: string) => void;
  onPrint: () => void;
}

export const LoanStatementSection: React.FC<LoanStatementSectionProps> = ({
  loanOptions,
  selectedLoanId,
  loanStatement,
  isLoading,
  error,
  isExportingCsv,
  onSelectLoan,
  onRetry,
  onDownloadCsv,
  onPrint,
}) => {
  const summary = useMemo(
    () => (loanStatement ? summarizeLoanStatement(loanStatement) : null),
    [loanStatement]
  );

  return (
    <div className="space-y-6">
      {/* Facility Selector Toolbar */}
      <Card padding="sm" className="no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
            <span className="whitespace-nowrap">Credit Facility</span>
            <select
              aria-label="Select credit facility"
              value={selectedLoanId}
              onChange={(e) => onSelectLoan(e.target.value)}
              disabled={loanOptions.length === 0}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#091224] text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0046AD] w-full sm:max-w-md disabled:opacity-60"
            >
              {loanOptions.length === 0 ? (
                <option value="">No loan facilities found</option>
              ) : (
                loanOptions.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.reference} — {l.productName} ({l.status})
                  </option>
                ))
              )}
            </select>
          </label>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!loanStatement}
              onClick={onPrint}
              leftIcon={<Printer className="w-3.5 h-3.5" />}
            >
              Print / PDF
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={!loanStatement}
              isLoading={isExportingCsv}
              onClick={() => {
                if (!loanStatement) return;
                onDownloadCsv(loanStatement.loan.id, loanStatement.loan.reference);
              }}
              leftIcon={<Download className="w-3.5 h-3.5" />}
            >
              Download Loan CSV
            </Button>
          </div>
        </div>
      </Card>

      {isLoading ? (
        <Card padding="lg">
          <LoadingState
            variant="skeleton"
            rows={4}
            label="Loading credit facility statement…"
          />
        </Card>
      ) : error ? (
        <Card padding="lg">
          <EmptyState
            icon={<AlertTriangle className="w-6 h-6 text-rose-500" />}
            title="Unable to Load Loan Statement"
            description={error}
            action={
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                Retry
              </Button>
            }
          />
        </Card>
      ) : loanOptions.length === 0 ? (
        <Card padding="lg">
          <EmptyState
            icon={<FileText className="w-6 h-6" />}
            title="No Credit Facilities Yet"
            description="Once you apply for and receive a transparent credit facility, your official amortization schedule and repayment statement will appear here."
            action={
              <Link
                to="/app/loans"
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#0046AD] text-white text-xs font-bold hover:bg-[#00388A] transition-colors"
              >
                <span>Explore Credit &amp; Loans</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            }
          />
        </Card>
      ) : loanStatement && summary ? (
        <>
          <div className="no-print">
            <KpiGrid columns={4} label="Loan statement balance summary">
              <StatCard
                tone="brand"
                label="Remaining Balance"
                value={formatKoboToNgn(loanStatement.totalRemainingKobo)}
                badge={
                  <Badge
                    variant={
                      loanStatement.loan.status === 'REPAID'
                        ? 'emerald'
                        : loanStatement.loan.status === 'ACTIVE'
                          ? 'blue'
                          : 'slate'
                    }
                    size="sm"
                    dot
                  >
                    {loanStatement.loan.status}
                  </Badge>
                }
                subtext={
                  summary.nextUnpaidDueDate
                    ? `Next due ${formatStatementDateShort(summary.nextUnpaidDueDate)}`
                    : `${loanStatement.loan.tenorMonths}-month facility`
                }
                icon={<Wallet />}
              />
              <StatCard
                label="Approved Principal"
                value={formatKoboToNgn(loanStatement.loan.principalKobo)}
                subtext={`Net disbursed ${formatKoboToNgn(loanStatement.loan.netDisbursedKobo)}`}
                icon={<Landmark />}
              />
              <StatCard
                label="Total Paid To Date"
                value={formatKoboToNgn(loanStatement.totalPaidKobo)}
                badge={
                  <Badge variant="emerald" size="sm">
                    {summary.repaymentProgressPercent}% Paid
                  </Badge>
                }
                subtext={`${summary.paidInstallments} of ${summary.totalInstallments} installments settled`}
                icon={<CheckCircle2 />}
              />
              <StatCard
                label="Total Repayable"
                value={formatKoboToNgn(loanStatement.loan.totalRepayableKobo)}
                subtext={`Monthly installment ${formatKoboToNgn(
                  loanStatement.loan.monthlyInstallmentKobo
                )}`}
                icon={<CalendarClock />}
              />
            </KpiGrid>
          </div>

          <article className="statement-document bg-white dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            {/* Masthead */}
            <div className="p-5 sm:p-6 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="print-only-brand hidden print:block mb-2">
                  <span className="font-display font-extrabold text-lg text-[#001B40]">
                    Beyond Financials
                  </span>
                </div>
                <div className="no-print">
                  <BrandLogo size="sm" />
                </div>
                <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white tracking-tight">
                  Official Credit Facility Statement
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {loanStatement.loan.productName} · Ref{' '}
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    {loanStatement.loan.reference}
                  </span>{' '}
                  · Generated {formatStatementDateTime(loanStatement.generatedAt)}
                </p>
              </div>

              <div className="text-xs space-y-1 sm:text-right shrink-0">
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  {loanStatement.borrowerName}
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  Status:{' '}
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {loanStatement.loan.status}
                  </span>{' '}
                  · Tenor: {loanStatement.loan.tenorMonths} months
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  Disbursed: {formatStatementDateShort(loanStatement.loan.disbursedAt)}
                </div>
              </div>
            </div>

            {/* Print-Only Loan Balance Strip */}
            <div className="hidden print:grid grid-cols-4 divide-x divide-slate-200 border-b border-slate-200">
              <div className="p-4">
                <div className="text-xs font-semibold text-slate-500">Approved Principal</div>
                <div className="mt-1.5 font-display text-lg font-bold tabular-amount text-[#001B40]">
                  {formatKoboToNgn(loanStatement.loan.principalKobo)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-semibold text-slate-500">Total Repayable</div>
                <div className="mt-1.5 font-display text-lg font-bold tabular-amount text-slate-900">
                  {formatKoboToNgn(loanStatement.loan.totalRepayableKobo)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-semibold text-slate-500">Total Paid To Date</div>
                <div className="mt-1.5 font-display text-lg font-bold tabular-amount text-emerald-700">
                  {formatKoboToNgn(loanStatement.totalPaidKobo)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-semibold text-slate-500">Remaining Balance</div>
                <div className="mt-1.5 font-display text-lg font-bold tabular-amount text-[#0046AD]">
                  {formatKoboToNgn(loanStatement.totalRemainingKobo)}
                </div>
              </div>
            </div>

            {/* Repayment History */}
            <div className="p-5 sm:p-6 border-b border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#001B40] dark:text-slate-100">
                  Repayment Ledger History
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {summary.repaymentsCount}{' '}
                  {summary.repaymentsCount === 1 ? 'repayment' : 'repayments'}
                </span>
              </div>

              {(loanStatement.loan.repayments || []).length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No repayments have been posted to this facility yet.
                </p>
              ) : (
                <>
                  {/* Mobile cards */}
                  <ul className="md:hidden no-print divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
                    {(loanStatement.loan.repayments || []).map((r) => (
                      <li key={r.id} className="p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {formatStatementDateTime(r.createdAt)}
                          </span>
                          <span className="text-xs font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                            {formatKoboToNgn(r.amountKobo)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          Principal {formatKoboToNgn(r.principalPaidKobo)} · Interest{' '}
                          {formatKoboToNgn(r.interestPaidKobo)}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          Tx: {r.ledgerTransactionId}
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* Desktop & Print table */}
                  <div className="hidden md:block print:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 pr-4">Date</th>
                          <th className="py-2.5 px-4">Ledger Tx ID</th>
                          <th className="py-2.5 px-4 text-right">Principal</th>
                          <th className="py-2.5 px-4 text-right">Interest</th>
                          <th className="py-2.5 pl-4 text-right">Total Paid</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {(loanStatement.loan.repayments || []).map((r) => (
                          <tr key={r.id}>
                            <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {formatStatementDateTime(r.createdAt)}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                              {r.ledgerTransactionId}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                              {formatKoboToNgn(r.principalPaidKobo)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                              {formatKoboToNgn(r.interestPaidKobo)}
                            </td>
                            <td className="py-2.5 pl-4 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                              {formatKoboToNgn(r.amountKobo)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            {/* Amortization Schedule */}
            <div className="p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#001B40] dark:text-slate-100">
                  Amortization Schedule
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {summary.paidInstallments}/{summary.totalInstallments} paid
                </span>
              </div>

              {(loanStatement.loan.installments || []).length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Installment schedule will be populated once the facility is disbursed.
                </p>
              ) : (
                <>
                  {/* Mobile cards */}
                  <ul className="md:hidden no-print divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
                    {(loanStatement.loan.installments || []).map((inst) => (
                      <li key={inst.id} className="p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#001B40] dark:text-white tabular-nums">
                            #{inst.installmentNumber} · Due {formatStatementDateShort(inst.dueDate)}
                          </span>
                          <Badge
                            variant={
                              inst.status === 'PAID'
                                ? 'emerald'
                                : inst.status === 'PARTIAL'
                                  ? 'amber'
                                  : 'slate'
                            }
                            size="sm"
                          >
                            {inst.status}
                          </Badge>
                        </div>
                        <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                          <span className="text-slate-500 dark:text-slate-400">
                            Prin {formatKoboToNgn(inst.principalDueKobo)} + Int{' '}
                            {formatKoboToNgn(inst.interestDueKobo)}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {formatKoboToNgn(inst.totalDueKobo)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* Desktop & Print table */}
                  <div className="hidden md:block print:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 pr-4">#</th>
                          <th className="py-2.5 px-4">Due Date</th>
                          <th className="py-2.5 px-4 text-right">Principal Due</th>
                          <th className="py-2.5 px-4 text-right">Interest Due</th>
                          <th className="py-2.5 px-4 text-right">Total Due</th>
                          <th className="py-2.5 pl-4 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {(loanStatement.loan.installments || []).map((inst) => (
                          <tr key={inst.id}>
                            <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                              {inst.installmentNumber}
                            </td>
                            <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {formatStatementDateShort(inst.dueDate)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                              {formatKoboToNgn(inst.principalDueKobo)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                              {formatKoboToNgn(inst.interestDueKobo)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                              {formatKoboToNgn(inst.totalDueKobo)}
                            </td>
                            <td className="py-2.5 pl-4 text-right font-semibold">
                              <span
                                className={
                                  inst.status === 'PAID'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : inst.status === 'PARTIAL'
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-slate-500 dark:text-slate-400'
                                }
                              >
                                {inst.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 sm:px-6 py-4 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400 shrink-0" />
                <span>Statement ID: {loanStatement.statementId}</span>
              </div>
              <span className="font-mono tabular-nums truncate">
                SHA-256: {loanStatement.verificationHash.slice(0, 32)}
              </span>
            </div>
          </article>
        </>
      ) : null}
    </div>
  );
};
