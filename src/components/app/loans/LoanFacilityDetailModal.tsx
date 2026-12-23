/**
 * Beyond Financials - Credit Facility Detail & Schedule Modal (Phase 6)
 *
 * Displays complete, authoritative facility details, lifecycle progression,
 * confirmed balances, underwriting notes, disbursement ledger reference,
 * installment schedule (desktop table + mobile cards), and posted repayments.
 */

import React from 'react';
import { formatKoboToNgn } from '../../../types/ledger';
import { formatTierShort } from '../../../types/kyc';
import {
  LoanFacility,
  LoanInstallmentStatus,
  LoanStatus,
  formatBpsPercent,
  formatEmploymentLabel,
  formatLoanStatusLabel,
} from '../../../types/loans';
import {
  LOAN_LENDING_DISCLOSURES,
  formatLoanDate,
  formatLoanDateTime,
  getLoanRepaymentProgressPercent,
} from '../../../utils/loansViewModel';
import { AlertBanner } from '../../ui/AlertBanner';
import { Badge, BadgeVariant } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { CircularProgress } from '../../ui/CircularProgress';
import { Modal } from '../../ui/Modal';
import {
  Calendar,
  CheckCircle2,
  Clock,
  HandCoins,
  ReceiptText,
  XCircle,
} from 'lucide-react';

export interface LoanFacilityDetailModalProps {
  loan: LoanFacility | null;
  isOpen: boolean;
  isRefreshing?: boolean;
  onClose: () => void;
  onStartRepayment: (loan: LoanFacility) => void;
}

export function getLoanStatusBadgeVariant(status: LoanStatus): BadgeVariant {
  switch (status) {
    case 'ACTIVE':
      return 'blue';
    case 'REPAID':
      return 'emerald';
    case 'REJECTED':
      return 'danger';
    case 'PENDING_REVIEW':
    default:
      return 'amber';
  }
}

function getInstallmentBadgeVariant(status: LoanInstallmentStatus): BadgeVariant {
  switch (status) {
    case 'PAID':
      return 'emerald';
    case 'PARTIAL':
      return 'amber';
    case 'UPCOMING':
    default:
      return 'slate';
  }
}

export const LoanFacilityDetailModal: React.FC<LoanFacilityDetailModalProps> = ({
  loan,
  isOpen,
  isRefreshing = false,
  onClose,
  onStartRepayment,
}) => {
  if (!loan) return null;

  const progressPct = getLoanRepaymentProgressPercent(loan);
  const totalPaidKobo = loan.principalPaidKobo + loan.interestPaidKobo;
  const installments = loan.installments ?? [];
  const repayments = loan.repayments ?? [];

  const lifecycleSteps = [
    {
      label: 'Application Submitted',
      timestamp: formatLoanDate(loan.createdAt),
      done: true,
      failed: false,
    },
    {
      label: loan.status === 'REJECTED' ? 'Underwriting Declined' : 'Underwriting Review',
      timestamp: loan.reviewedAt ? formatLoanDate(loan.reviewedAt) : 'In Queue',
      done: loan.status !== 'PENDING_REVIEW',
      failed: loan.status === 'REJECTED',
    },
    {
      label: 'Disbursed to NGN Wallet',
      timestamp: loan.disbursedAt ? formatLoanDate(loan.disbursedAt) : '—',
      done: loan.status === 'ACTIVE' || loan.status === 'REPAID',
      failed: false,
    },
    {
      label: 'Fully Repaid',
      timestamp: loan.repaidAt ? formatLoanDate(loan.repaidAt) : '—',
      done: loan.status === 'REPAID',
      failed: false,
    },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${loan.productName} · ${loan.reference}`}
      subtitle={`Applied ${formatLoanDateTime(loan.createdAt)} · ${formatBpsPercent(
        loan.monthlyRateBps
      )}/mo flat · ${loan.tenorMonths} ${loan.tenorMonths === 1 ? 'month' : 'months'}`}
      maxWidth="xl"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2.5 w-full">
          {loan.status === 'ACTIVE' && (
            <Button
              type="button"
              variant="primary"
              className="min-h-[44px]"
              onClick={() => onStartRepayment(loan)}
              leftIcon={<HandCoins className="w-4 h-4" />}
            >
              Make a Repayment
            </Button>
          )}
          <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Top Status & Balance Summary */}
        <div className="rounded-2xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={getLoanStatusBadgeVariant(loan.status)}>
                {formatLoanStatusLabel(loan.status)}
              </Badge>
              <Badge variant="slate" size="sm">
                KYC at Application: {formatTierShort(loan.kycTierAtApplication)}
              </Badge>
              {isRefreshing && (
                <span className="text-xs text-slate-500 dark:text-slate-400">Syncing…</span>
              )}
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {loan.status === 'PENDING_REVIEW'
                  ? 'Requested Principal (Pending Underwriting)'
                  : loan.status === 'REJECTED'
                    ? 'Requested Principal (Declined)'
                    : 'Remaining Balance'}
              </p>
              <p className="text-2xl font-extrabold font-mono tabular-nums text-[#001B40] dark:text-white mt-0.5">
                {loan.status === 'ACTIVE'
                  ? formatKoboToNgn(loan.totalOutstandingKobo)
                  : loan.status === 'REPAID'
                    ? formatKoboToNgn(0)
                    : formatKoboToNgn(loan.principalKobo)}
              </p>
            </div>
          </div>

          {(loan.status === 'ACTIVE' || loan.status === 'REPAID') && (
            <div className="flex items-center gap-3.5 shrink-0">
              <CircularProgress
                value={progressPct}
                size={64}
                strokeWidth={5}
                tone={loan.status === 'REPAID' ? 'emerald' : 'royal'}
                ariaLabel={`Repayment progress ${progressPct}%`}
              />
              <div className="text-xs space-y-0.5">
                <p className="font-bold text-[#001B40] dark:text-white">
                  {formatKoboToNgn(totalPaidKobo)} paid
                </p>
                <p className="text-slate-500 dark:text-slate-400">
                  of {formatKoboToNgn(loan.totalRepayableKobo)}
                </p>
                {loan.nextDueDate && loan.status === 'ACTIVE' && (
                  <p className="text-[#0046AD] dark:text-blue-400 font-semibold inline-flex items-center gap-1 pt-0.5">
                    <Calendar className="w-3 h-3" aria-hidden="true" />
                    Due {formatLoanDate(loan.nextDueDate)}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Lifecycle Progression */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {lifecycleSteps.map((step) => (
            <div
              key={step.label}
              className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0C172B] p-3"
            >
              <div className="flex items-center gap-1.5">
                {step.failed ? (
                  <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                ) : step.done ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                ) : (
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                )}
                <span className="text-xs font-bold text-[#001B40] dark:text-white truncate">
                  {step.label}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {step.timestamp}
              </p>
            </div>
          ))}
        </div>

        {/* Pending Non-Cancellation or Underwriting Note */}
        {loan.status === 'PENDING_REVIEW' && (
          <AlertBanner variant="info" title="Awaiting Credit Underwriting">
            {LOAN_LENDING_DISCLOSURES.cancellationPolicyNotice}
          </AlertBanner>
        )}

        {loan.decisionNotes && (
          <AlertBanner
            variant={loan.status === 'REJECTED' ? 'error' : 'info'}
            title="Underwriting Decision Note"
          >
            {loan.decisionNotes}
          </AlertBanner>
        )}

        {/* Confirmed Financial Breakdown */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
            Facility Terms &amp; Balances
          </h3>
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
              <dt className="text-slate-500 dark:text-slate-400">Principal</dt>
              <dd className="mt-1 font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                {formatKoboToNgn(loan.principalKobo)}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
              <dt className="text-slate-500 dark:text-slate-400">
                Origination Fee ({formatBpsPercent(loan.originationFeeBps)})
              </dt>
              <dd className="mt-1 font-mono tabular-nums font-bold text-slate-800 dark:text-slate-200">
                {formatKoboToNgn(loan.originationFeeKobo)}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
              <dt className="text-slate-500 dark:text-slate-400">Net Disbursed</dt>
              <dd className="mt-1 font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                {formatKoboToNgn(loan.netDisbursedKobo)}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
              <dt className="text-slate-500 dark:text-slate-400">Principal Outstanding</dt>
              <dd className="mt-1 font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                {formatKoboToNgn(loan.principalOutstandingKobo)}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
              <dt className="text-slate-500 dark:text-slate-400">Interest Outstanding</dt>
              <dd className="mt-1 font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400">
                {formatKoboToNgn(loan.interestOutstandingKobo)}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
              <dt className="text-slate-500 dark:text-slate-400">Declared DTI / Profile</dt>
              <dd className="mt-1 font-semibold text-slate-800 dark:text-slate-200">
                <span className="font-mono tabular-nums">{formatBpsPercent(loan.debtToIncomeBps)}</span>{' '}
                · {formatEmploymentLabel(loan.employmentStatus)}
              </dd>
            </div>
          </dl>

          <div className="mt-3 rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 text-xs space-y-1.5">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Purpose: </span>
              <span className="text-slate-800 dark:text-slate-200 font-medium">{loan.purpose}</span>
            </div>
            {loan.disbursementTransactionId && (
              <div>
                <span className="text-slate-500 dark:text-slate-400">Disbursement Ledger ID: </span>
                <span className="font-mono text-slate-800 dark:text-slate-200 break-all">
                  {loan.disbursementTransactionId}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Installment Schedule */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Repayment Schedule ({installments.length})
          </h3>
          {installments.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4">
              {loan.status === 'PENDING_REVIEW'
                ? 'The confirmed installment schedule is generated automatically once Credit Underwriting approves and disburses this facility.'
                : 'No active installment schedule is attached to this facility.'}
            </p>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden sm:block overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-900/60">
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3 text-left font-semibold">#</th>
                      <th className="py-2.5 px-3 text-left font-semibold">Due Date</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Principal</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Interest</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Total Due</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Paid</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {installments.map((inst) => (
                      <tr key={inst.id} className="bg-white dark:bg-[#0C172B]">
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                          {inst.installmentNumber}
                        </td>
                        <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200 font-sans">
                          {formatLoanDate(inst.dueDate)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                          {formatKoboToNgn(inst.principalDueKobo)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                          {formatKoboToNgn(inst.interestDueKobo)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-[#001B40] dark:text-white">
                          {formatKoboToNgn(inst.totalDueKobo)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400">
                          {formatKoboToNgn(inst.principalPaidKobo + inst.interestPaidKobo)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-sans">
                          <Badge variant={getInstallmentBadgeVariant(inst.status)} size="sm">
                            {inst.status}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="sm:hidden space-y-2.5">
                {installments.map((inst) => (
                  <div
                    key={inst.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C172B] p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#001B40] dark:text-white">
                        Installment #{inst.installmentNumber} · {formatLoanDate(inst.dueDate)}
                      </span>
                      <Badge variant={getInstallmentBadgeVariant(inst.status)} size="sm">
                        {inst.status}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-[11px]">
                      <div>
                        <span className="text-slate-500 block font-sans">Total Due</span>
                        <span className="font-bold text-[#001B40] dark:text-white">
                          {formatKoboToNgn(inst.totalDueKobo)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-500 block font-sans">Paid</span>
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          {formatKoboToNgn(inst.principalPaidKobo + inst.interestPaidKobo)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Posted Repayments */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Posted Repayments ({repayments.length})
          </h3>
          {repayments.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4">
              No repayments have been posted against this facility yet.
            </p>
          ) : (
            <div className="space-y-2">
              {repayments.map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C172B] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <ReceiptText className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="font-semibold text-[#001B40] dark:text-white">
                        {formatLoanDateTime(rep.createdAt)}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                        Ledger Ref: {rep.ledgerTransactionId}
                      </p>
                    </div>
                  </div>
                  <div className="sm:text-right font-mono tabular-nums shrink-0">
                    <p className="font-bold text-emerald-700 dark:text-emerald-400">
                      {formatKoboToNgn(rep.amountKobo)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Interest {formatKoboToNgn(rep.interestPaidKobo)} · Principal{' '}
                      {formatKoboToNgn(rep.principalPaidKobo)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
