/**
 * Beyond Financials - Guided Loan Repayment Modal (Phase 6)
 *
 * 3-step manual NGN wallet repayment flow:
 *   1. Amount Selection (exact integer-kobo presets: Next Installment / Full Payoff + live interest-first preview)
 *   2. Review & Confirm (explicit borrower authorization for immediate NGN wallet debit, ₦0.00 fee, single-use Idempotency-Key)
 *   3. Status Outcome (distinct SUCCESS with ledgerTransactionId / FAILED / UNCERTAIN with zero auto-retry)
 */

import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../../utils/apiSession';
import { formatKoboToNgn } from '../../../types/ledger';
import {
  LoanFacility,
  LoanRepaymentEvent,
  formatLoanStatusLabel,
} from '../../../types/loans';
import {
  LOAN_LENDING_DISCLOSURES,
  LoanMutationOutcomeStatus,
  LoanRepaymentStep,
  buildLoanIdempotencyKey,
  getNextInstallmentDueKobo,
  koboToCleanNairaString,
  normalizeLoanMutationOutcome,
  validateLoanRepaymentInput,
} from '../../../utils/loansViewModel';
import { sanitizeNairaInput } from '../../../utils/walletTransferViewModel';
import { AlertBanner } from '../../ui/AlertBanner';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { Modal } from '../../ui/Modal';
import { ReceiptImageActions } from '../ReceiptImageActions';
import { buildLoanRepaymentReceiptPayload } from '../../../utils/receiptImageGenerator';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  HandCoins,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';

export interface LoanRepaymentModalProps {
  loan: LoanFacility | null;
  isOpen: boolean;
  hasActiveWallet: boolean;
  walletBalanceKobo: number;
  walletAccountNumber: string | null;
  onClose: () => void;
  onRepaymentPosted: (updatedLoan: LoanFacility) => void;
  onRefreshPortfolio: () => void;
}

export const LoanRepaymentModal: React.FC<LoanRepaymentModalProps> = ({
  loan,
  isOpen,
  hasActiveWallet,
  walletBalanceKobo,
  walletAccountNumber,
  onClose,
  onRepaymentPosted,
  onRefreshPortfolio,
}) => {
  const [step, setStep] = useState<LoanRepaymentStep>('amount');
  const [rawAmount, setRawAmount] = useState<string>('');
  const [confirmChecked, setConfirmChecked] = useState<boolean>(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    buildLoanIdempotencyKey('loan_repay')
  );
  const [outcomeStatus, setOutcomeStatus] = useState<LoanMutationOutcomeStatus>('IDLE');
  const [outcomeMessage, setOutcomeMessage] = useState<string | null>(null);
  const [postedRepayment, setPostedRepayment] = useState<LoanRepaymentEvent | null>(null);
  const [updatedLoan, setUpdatedLoan] = useState<LoanFacility | null>(null);
  const [wasIdempotentReplay, setWasIdempotentReplay] = useState<boolean>(false);

  const nextInstallmentKobo = useMemo(
    () => (loan ? getNextInstallmentDueKobo(loan) : 0),
    [loan]
  );

  // Reset cleanly whenever a new loan opens in the modal
  useEffect(() => {
    if (!isOpen || !loan) return;
    const suggested = getNextInstallmentDueKobo(loan);
    setRawAmount(koboToCleanNairaString(suggested));
    setStep('amount');
    setConfirmChecked(false);
    setOutcomeStatus('IDLE');
    setOutcomeMessage(null);
    setPostedRepayment(null);
    setUpdatedLoan(null);
    setWasIdempotentReplay(false);
    setIdempotencyKey(buildLoanIdempotencyKey('loan_repay'));
  }, [isOpen, loan]);

  const validation = useMemo(() => {
    if (!loan) return null;
    return validateLoanRepaymentInput({
      loan,
      rawAmountNgn: rawAmount,
      hasActiveWallet,
      walletBalanceKobo,
    });
  }, [loan, rawAmount, hasActiveWallet, walletBalanceKobo]);

  if (!loan || !validation) return null;

  const handleContinueToReview = () => {
    if (!validation.isValid) return;
    setConfirmChecked(false);
    setIdempotencyKey(buildLoanIdempotencyKey('loan_repay'));
    setStep('review');
  };

  const handleConfirmRepayment = async () => {
    if (!validation.isValid || !confirmChecked || outcomeStatus === 'PROCESSING') return;

    setOutcomeStatus('PROCESSING');
    setOutcomeMessage(null);
    setWasIdempotentReplay(false);

    try {
      const res = await apiFetch(`/api/loans/${loan.id}/repay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          amountKobo: validation.amountKobo,
        }),
      });

      let payload: any = null;
      try {
        payload = await res.json();
      } catch {
        setOutcomeStatus('UNCERTAIN');
        setOutcomeMessage(
          'Your repayment response could not be read cleanly. Refresh your loan balance and wallet statement before retrying.'
        );
        setStep('outcome');
        return;
      }

      const normalized = normalizeLoanMutationOutcome({
        httpOk: res.ok,
        payloadSuccess: Boolean(payload?.success && payload?.data?.loan),
      });

      if (normalized === 'SUCCESS') {
        const nextLoan = payload.data.loan as LoanFacility;
        const repayment = (payload.data.repayment ?? null) as LoanRepaymentEvent | null;
        setUpdatedLoan(nextLoan);
        setPostedRepayment(repayment);
        setWasIdempotentReplay(Boolean(payload.data.idempotentReplay));
        setOutcomeStatus('SUCCESS');
        setOutcomeMessage(
          payload.message || 'Your loan repayment has been posted from your NGN wallet.'
        );
        setStep('outcome');
        onRepaymentPosted(nextLoan);
      } else {
        setOutcomeStatus('FAILED');
        setOutcomeMessage(payload?.message || 'Unable to post loan repayment.');
        setStep('outcome');
      }
    } catch {
      setOutcomeStatus('UNCERTAIN');
      setOutcomeMessage(
        'The connection dropped before repayment confirmation was received. Refresh your credit facilities and NGN wallet balance before attempting another repayment.'
      );
      setStep('outcome');
    }
  };

  const handleEditAndRetry = () => {
    setOutcomeStatus('IDLE');
    setOutcomeMessage(null);
    setConfirmChecked(false);
    setIdempotencyKey(buildLoanIdempotencyKey('loan_repay'));
    setStep('amount');
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={outcomeStatus === 'PROCESSING' ? () => {} : onClose}
      title={`Repay ${loan.reference}`}
      subtitle={`${loan.productName} · Manual NGN wallet repayment · ₦0.00 fee`}
      maxWidth="md"
    >
      {/* STEP 1: AMOUNT */}
      {step === 'amount' && (
        <div className="space-y-5">
          <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Remaining Facility Balance</span>
              <span className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                {formatKoboToNgn(loan.totalOutstandingKobo)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">
                Breakdown (Interest / Principal)
              </span>
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {formatKoboToNgn(loan.interestOutstandingKobo)} /{' '}
                {formatKoboToNgn(loan.principalOutstandingKobo)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">
                NGN Wallet Available{walletAccountNumber ? ` (${walletAccountNumber})` : ''}
              </span>
              <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                {hasActiveWallet ? formatKoboToNgn(walletBalanceKobo) : 'Inactive'}
              </span>
            </div>
          </div>

          {/* Exact-kobo Quick Presets */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setRawAmount(koboToCleanNairaString(nextInstallmentKobo))}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C172B] hover:border-[#0046AD] text-left transition-colors cursor-pointer"
            >
              <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Next Installment
              </span>
              <span className="block font-mono tabular-nums text-xs font-bold text-[#001B40] dark:text-white mt-0.5">
                {formatKoboToNgn(nextInstallmentKobo)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setRawAmount(koboToCleanNairaString(loan.totalOutstandingKobo))}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C172B] hover:border-[#0046AD] text-left transition-colors cursor-pointer"
            >
              <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Full Payoff
              </span>
              <span className="block font-mono tabular-nums text-xs font-bold text-[#0046AD] dark:text-blue-400 mt-0.5">
                {formatKoboToNgn(loan.totalOutstandingKobo)}
              </span>
            </button>
          </div>

          <Input
            id="loan-repay-amount"
            label="Repayment Amount (NGN)"
            type="text"
            inputMode="decimal"
            required
            leftAdornment={<span className="font-mono font-bold text-slate-500">₦</span>}
            value={rawAmount}
            onChange={(e) => setRawAmount(sanitizeNairaInput(e.target.value))}
            helperText="Allocated to accrued interest first, then outstanding principal. ₦0.00 repayment fee."
            error={
              rawAmount.length > 0 && !validation.isValid
                ? validation.errorMessage ?? undefined
                : undefined
            }
          />

          {/* Live Allocation Preview */}
          {validation.amountKobo > 0 && (
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0C172B] p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Applied to Interest First</span>
                <span className="font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                  {formatKoboToNgn(validation.previewInterestPaidKobo)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Applied to Principal</span>
                <span className="font-mono tabular-nums font-semibold text-[#001B40] dark:text-white">
                  {formatKoboToNgn(validation.previewPrincipalPaidKobo)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Projected Remaining Loan</span>
                <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                  {formatKoboToNgn(validation.projectedLoanRemainingKobo)}
                  {validation.willSettleInFull ? ' (Full Settlement)' : ''}
                </span>
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              className="min-h-[44px]"
              disabled={!validation.isValid}
              onClick={handleContinueToReview}
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              Review Repayment
            </Button>
          </div>
        </div>
      )}

      {/* STEP 2: REVIEW & CONFIRM */}
      {step === 'review' && (
        <div className="space-y-5">
          {validation.willSettleInFull && (
            <AlertBanner variant="success" title="Full Payoff Selected">
              This repayment settles your remaining principal and interest in full and closes facility{' '}
              {loan.reference}.
            </AlertBanner>
          )}

          <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Facility</span>
              <span className="font-mono font-bold text-[#001B40] dark:text-white">
                {loan.reference} ({loan.productName})
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Wallet Debit Amount</span>
              <span className="font-mono tabular-nums text-base font-extrabold text-[#001B40] dark:text-white">
                {formatKoboToNgn(validation.amountKobo)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Repayment Fee</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                ₦0.00
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Allocation (Interest / Principal)</span>
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {formatKoboToNgn(validation.previewInterestPaidKobo)} /{' '}
                {formatKoboToNgn(validation.previewPrincipalPaidKobo)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">Projected Wallet Balance After</span>
              <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                {formatKoboToNgn(validation.projectedWalletBalanceAfterKobo)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Projected Loan Remaining</span>
              <span className="font-mono tabular-nums font-bold text-[#0046AD] dark:text-blue-400">
                {formatKoboToNgn(validation.projectedLoanRemainingKobo)}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {LOAN_LENDING_DISCLOSURES.repaymentPolicyNotice}
          </p>

          <label
            htmlFor="loan-repay-confirm"
            className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C172B] p-3.5 cursor-pointer"
          >
            <input
              id="loan-repay-confirm"
              type="checkbox"
              checked={confirmChecked}
              onChange={(e) => setConfirmChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0046AD] focus:ring-[#0046AD] cursor-pointer shrink-0"
            />
            <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              I authorize Beyond Financials to immediately debit{' '}
              <strong className="font-mono tabular-nums">
                {formatKoboToNgn(validation.amountKobo)}
              </strong>{' '}
              from my NGN wallet toward facility {loan.reference}.
            </span>
          </label>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              disabled={outcomeStatus === 'PROCESSING'}
              onClick={() => setStep('amount')}
              leftIcon={<ArrowLeft className="w-4 h-4" />}
            >
              Back
            </Button>
            <Button
              type="button"
              variant="primary"
              className="min-h-[44px]"
              disabled={!confirmChecked || outcomeStatus === 'PROCESSING'}
              isLoading={outcomeStatus === 'PROCESSING'}
              onClick={handleConfirmRepayment}
              leftIcon={<HandCoins className="w-4 h-4" />}
            >
              Confirm Wallet Debit
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3: OUTCOME */}
      {step === 'outcome' && (
        <div className="space-y-5">
          {outcomeStatus === 'SUCCESS' && updatedLoan && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-100">
                      Repayment Posted
                    </h3>
                    <Badge
                      variant={updatedLoan.status === 'REPAID' ? 'emerald' : 'blue'}
                      size="sm"
                    >
                      {formatLoanStatusLabel(updatedLoan.status)}
                    </Badge>
                    {wasIdempotentReplay && (
                      <Badge variant="slate" size="sm">
                        Duplicate-Safe Replay
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
                    {outcomeMessage}
                  </p>
                </div>
              </div>

              <dl className="space-y-1.5 pt-2.5 border-t border-emerald-200/70 dark:border-emerald-900/50 text-xs">
                {postedRepayment && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-600 dark:text-slate-400">Amount Debited</dt>
                      <dd className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                        {formatKoboToNgn(postedRepayment.amountKobo)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-600 dark:text-slate-400">Interest / Principal Paid</dt>
                      <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatKoboToNgn(postedRepayment.interestPaidKobo)} /{' '}
                        {formatKoboToNgn(postedRepayment.principalPaidKobo)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-600 dark:text-slate-400">Ledger Reference</dt>
                      <dd className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate max-w-[200px]">
                        {postedRepayment.ledgerTransactionId}
                      </dd>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-600 dark:text-slate-400">Updated Loan Balance</dt>
                  <dd className="font-mono tabular-nums font-bold text-[#0046AD] dark:text-blue-400">
                    {formatKoboToNgn(updatedLoan.totalOutstandingKobo)}
                  </dd>
                </div>
              </dl>

              {postedRepayment && (
                <div className="pt-2">
                  <ReceiptImageActions
                    payload={buildLoanRepaymentReceiptPayload({
                      loanReference: updatedLoan.reference,
                      productName: updatedLoan.productName,
                      amountKobo: postedRepayment.amountKobo,
                      interestPaidKobo: postedRepayment.interestPaidKobo,
                      principalPaidKobo: postedRepayment.principalPaidKobo,
                      remainingBalanceKobo: updatedLoan.totalOutstandingKobo,
                      ledgerTransactionId: postedRepayment.ledgerTransactionId,
                      loanStatusLabel: formatLoanStatusLabel(updatedLoan.status),
                      timestampIso: postedRepayment.postedAt,
                    })}
                    layout="grid"
                    shareLabel="Share Receipt Image"
                    downloadLabel="Download Image"
                  />
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
                  Done
                </Button>
              </div>
            </div>
          )}

          {outcomeStatus === 'FAILED' && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/20 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-rose-950 dark:text-rose-100">
                    Repayment Failed
                  </h3>
                  <p className="text-xs text-rose-900 dark:text-rose-200 leading-relaxed">
                    {outcomeMessage}
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
                  Close
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  className="min-h-[44px]"
                  onClick={handleEditAndRetry}
                  leftIcon={<RotateCcw className="w-4 h-4" />}
                >
                  Edit &amp; Retry
                </Button>
              </div>
            </div>
          )}

          {outcomeStatus === 'UNCERTAIN' && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <Clock className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-amber-950 dark:text-amber-100">
                    Repayment Status Unconfirmed
                  </h3>
                  <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                    {outcomeMessage}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="primary"
                  className="min-h-[44px]"
                  onClick={() => {
                    onRefreshPortfolio();
                    onClose();
                  }}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Refresh &amp; Verify
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
