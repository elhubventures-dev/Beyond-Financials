/**
 * Beyond Financials - Guided Savings Contribution & Withdrawal Modal (Phase 4)
 *
 * Implements the 3-step vault money-movement journey for:
 * - `DEPOSIT`:  POST /api/savings/vaults/:vaultId/deposit
 * - `WITHDRAW`: POST /api/savings/vaults/:vaultId/withdraw
 *
 * Stages:
 *   1. Amount Entry & Authoritative Validation (exact integer kobo + early-break preview)
 *   2. Review & Explicit Customer Confirmation (mandatory early-break acknowledgement if unmatured)
 *   3. Authoritative Result (SUCCESS / FAILED / UNCERTAIN — never fabricating success)
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpFromLine,
  CheckCircle2,
  HelpCircle,
  Lock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../../utils/apiSession';
import { LedgerTransaction, formatKoboToNgn } from '../../../types/ledger';
import { SavingsOverview, SavingsVault } from '../../../types/savingsPayments';
import { Modal } from '../../ui/Modal';
import { Button } from '../../ui/Button';
import { Badge } from '../../ui/Badge';
import { Input } from '../../ui/Input';
import { AlertBanner } from '../../ui/AlertBanner';
import { ReceiptImageActions } from '../ReceiptImageActions';
import { buildVaultMoveReceiptPayload } from '../../../utils/receiptImageGenerator';
import {
  SavingsOperationOutcome,
  buildSavingsIdempotencyKey,
  classifyVaultLifecycle,
  koboToNairaInputString,
  normalizeSavingsOperationOutcome,
  validateVaultContribution,
  validateVaultWithdrawal,
} from '../../../utils/savingsViewModel';
import { sanitizeNairaInput } from '../../../utils/walletTransferViewModel';

export type VaultMoveMode = 'DEPOSIT' | 'WITHDRAW';

export interface VaultMoveFlowModalProps {
  isOpen: boolean;
  mode: VaultMoveMode;
  vault: SavingsVault | null;
  availableWalletKobo: number;
  hasActiveWallet: boolean;
  onClose: () => void;
  onComplete: (updatedOverview: SavingsOverview, updatedVault: SavingsVault) => void;
  onRefreshOverview: () => Promise<void> | void;
}

type MoveStep = 'amount' | 'review' | 'result';

interface MoveResultState {
  outcome: SavingsOperationOutcome;
  message: string;
  reference?: string;
  amountKobo?: number;
  penaltyKobo?: number;
  newVaultBalanceKobo?: number;
  idempotentReplay?: boolean;
}

export const VaultMoveFlowModal: React.FC<VaultMoveFlowModalProps> = ({
  isOpen,
  mode,
  vault,
  availableWalletKobo,
  hasActiveWallet,
  onClose,
  onComplete,
  onRefreshOverview,
}) => {
  const [step, setStep] = useState<MoveStep>('amount');
  const [amountInput, setAmountInput] = useState('');
  const [narration, setNarration] = useState('');
  const [touched, setTouched] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => buildSavingsIdempotencyKey());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<MoveResultState | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStep('amount');
      setAmountInput('');
      setNarration('');
      setTouched(false);
      setConfirmed(false);
      setIdempotencyKey(buildSavingsIdempotencyKey());
      setIsSubmitting(false);
      setResult(null);
    }
  }, [isOpen, mode, vault?.id]);

  const lifecycle = useMemo(
    () => (vault ? classifyVaultLifecycle(vault) : null),
    [vault]
  );

  const contributionValidation = useMemo(() => {
    if (!vault) return null;
    return validateVaultContribution({
      rawAmount: amountInput,
      availableWalletKobo,
      vaultStatus: vault.status,
      hasActiveWallet,
    });
  }, [amountInput, availableWalletKobo, vault, hasActiveWallet]);

  const withdrawalValidation = useMemo(() => {
    if (!vault) return null;
    // In step 1 (amount), evaluate amount/balance validity independently of the step 2 confirmation checkbox
    return validateVaultWithdrawal({
      rawAmount: amountInput,
      vault,
      hasActiveWallet,
      confirmEarlyBreak: step === 'amount' ? true : confirmed,
    });
  }, [amountInput, vault, hasActiveWallet, step, confirmed]);

  if (!vault || !lifecycle) return null;

  const isDeposit = mode === 'DEPOSIT';
  const amountValid = isDeposit
    ? Boolean(contributionValidation?.isValid)
    : Boolean(withdrawalValidation?.isValid);
  const amountErrorMessage = isDeposit
    ? contributionValidation?.errorMessage
    : withdrawalValidation?.errorMessage;

  const amountKobo = isDeposit
    ? contributionValidation?.amountKobo || 0
    : withdrawalValidation?.amountKobo || 0;
  const feeKobo = isDeposit ? 0 : withdrawalValidation?.penaltyKobo || 0;
  const netCreditKobo = isDeposit
    ? contributionValidation?.netToVaultKobo || 0
    : withdrawalValidation?.netToWalletKobo || 0;
  const isEarlyBreak = !isDeposit && lifecycle.isLockedUnmatured;

  const sourceMaxKobo = isDeposit ? availableWalletKobo : vault.balanceKobo;

  const handleApplyQuickFraction = (numerator: number, denominator: number) => {
    if (sourceMaxKobo <= 0) return;
    const kobo = Math.floor((sourceMaxKobo * numerator) / denominator);
    if (kobo <= 0) return;
    setAmountInput(koboToNairaInputString(kobo));
    setTouched(true);
  };

  const handleProceedToReview = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!amountValid) return;
    setIdempotencyKey(buildSavingsIdempotencyKey());
    setConfirmed(false);
    setStep('review');
  };

  const handleExecuteMove = async () => {
    if (!confirmed || isSubmitting) return;
    setIsSubmitting(true);

    const endpoint = isDeposit
      ? `/api/savings/vaults/${encodeURIComponent(vault.id)}/deposit`
      : `/api/savings/vaults/${encodeURIComponent(vault.id)}/withdraw`;

    try {
      const res = await apiFetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          amountNgn: amountInput.replace(/,/g, '').trim(),
          narration: narration.trim() || undefined,
          confirmEarlyBreak: !isDeposit && isEarlyBreak ? true : undefined,
        }),
      });

      const payload = await res.json().catch(() => null);
      const outcome = normalizeSavingsOperationOutcome({
        networkError: false,
        httpOk: res.ok,
        payloadSuccess: Boolean(payload?.success),
      });

      if (outcome === 'SUCCESS' && payload?.data?.overview && payload?.data?.vault) {
        const updatedOverview: SavingsOverview = payload.data.overview;
        const updatedVault: SavingsVault = payload.data.vault;
        const tx: LedgerTransaction | undefined = payload.data.transaction;

        onComplete(updatedOverview, updatedVault);
        setResult({
          outcome: 'SUCCESS',
          message:
            payload.message ||
            (isDeposit
              ? `Funded "${updatedVault.name}" successfully.`
              : `Withdrew from "${updatedVault.name}" to your NGN wallet.`),
          reference: tx?.reference,
          amountKobo: tx?.amountKobo ?? amountKobo,
          penaltyKobo: typeof payload.data.penaltyKobo === 'number' ? payload.data.penaltyKobo : feeKobo,
          newVaultBalanceKobo: updatedVault.balanceKobo,
          idempotentReplay: Boolean(payload.data.idempotentReplay),
        });
        setStep('result');
        return;
      }

      setResult({
        outcome: 'FAILED',
        message:
          payload?.message ||
          `Unable to complete ${isDeposit ? 'contribution' : 'withdrawal'} (HTTP ${res.status}).`,
        amountKobo,
        penaltyKobo: feeKobo,
      });
      setStep('result');
    } catch {
      // Network interruption / timeout — NEVER convert into SUCCESS
      setResult({
        outcome: 'UNCERTAIN',
        message:
          'We lost connection before receiving final ledger confirmation. Please refresh your savings activity and wallet statement before attempting this transaction again.',
        amountKobo,
        penaltyKobo: feeKobo,
      });
      setStep('result');
    } finally {
      setIsSubmitting(false);
    }
  };

  const title =
    step === 'result'
      ? result?.outcome === 'SUCCESS'
        ? isDeposit
          ? 'Contribution Settled'
          : 'Withdrawal Settled'
        : result?.outcome === 'UNCERTAIN'
          ? 'Outcome Unconfirmed'
          : isDeposit
            ? 'Contribution Declined'
            : 'Withdrawal Declined'
      : isDeposit
        ? `Add Contribution — ${vault.name}`
        : `Withdraw — ${vault.name}`;

  const subtitle =
    step === 'result'
      ? undefined
      : isDeposit
        ? `Available NGN Wallet: ${formatKoboToNgn(availableWalletKobo)}`
        : `Available in Vault: ${formatKoboToNgn(vault.balanceKobo)}`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSubmitting ? () => undefined : onClose}
      title={title}
      subtitle={subtitle}
      maxWidth="md"
    >
      <div className="space-y-5">
        {/* STEP 1: AMOUNT ENTRY */}
        {step === 'amount' && (
          <form onSubmit={handleProceedToReview} className="space-y-5">
            {/* Early-break notice banner for unmatured locked withdrawals */}
            {isEarlyBreak && vault.lockUntil && (
              <AlertBanner
                variant="warning"
                title={`Early-Break Policy (${lifecycle.earlyBreakFeePctLabel} Fee)`}
              >
                This Time-Locked Vault matures on{' '}
                <strong>
                  {new Date(vault.lockUntil).toLocaleDateString('en-NG', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </strong>
                . Withdrawing before maturity incurs a disclosed{' '}
                <strong>{lifecycle.earlyBreakFeePctLabel}</strong> early-break fee credited to
                Beyond Financials fee income.
              </AlertBanner>
            )}

            {/* Amount Field */}
            <div className="space-y-2">
              <label
                htmlFor="bf-vault-move-amount"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
              >
                {isDeposit ? 'Contribution Amount (NGN)' : 'Withdrawal Amount (NGN)'}
              </label>

              <div
                className={`flex items-center rounded-2xl border bg-white dark:bg-[#081020] px-4 transition-colors focus-within:ring-2 ${
                  touched && !amountValid
                    ? 'border-rose-400 focus-within:ring-rose-500/30'
                    : 'border-slate-200 dark:border-slate-700 focus-within:border-[#0046AD] focus-within:ring-[#0046AD]/30'
                }`}
              >
                <span
                  className="text-xl sm:text-2xl font-black text-slate-400 dark:text-slate-500 select-none pr-2"
                  aria-hidden="true"
                >
                  ₦
                </span>
                <input
                  id="bf-vault-move-amount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(sanitizeNairaInput(e.target.value));
                    if (!touched) setTouched(true);
                  }}
                  onBlur={() => setTouched(true)}
                  aria-invalid={touched && !amountValid}
                  className="w-full min-h-[54px] bg-transparent text-2xl sm:text-3xl font-black font-mono tabular-nums text-[#001B40] dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-700 focus:outline-none"
                />
              </div>

              {touched && !amountValid && amountErrorMessage ? (
                <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {amountErrorMessage}
                </p>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {isDeposit ? 'Wallet available:' : 'Vault balance:'}{' '}
                    <strong className="font-mono text-[#001B40] dark:text-white">
                      {formatKoboToNgn(sourceMaxKobo)}
                    </strong>
                  </span>
                  {sourceMaxKobo > 0 && (
                    <div className="flex items-center gap-1.5">
                      {[
                        { label: '25%', num: 1, den: 4 },
                        { label: '50%', num: 1, den: 2 },
                        { label: 'Max', num: 1, den: 1 },
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => handleApplyQuickFraction(chip.num, chip.den)}
                          className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081020] hover:border-[#0046AD] text-[11px] font-bold text-[#001B40] dark:text-slate-200 cursor-pointer transition-colors"
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Live Fee & Net Preview */}
            <div className="rounded-xl bg-slate-50/80 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">
                  {isDeposit ? 'Contribution Amount' : 'Gross Withdrawal'}
                </span>
                <span className="font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                  {formatKoboToNgn(amountKobo)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">
                  {isEarlyBreak ? `Early-Break Fee (${lifecycle.earlyBreakFeePctLabel})` : 'Ledger Fee'}
                </span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    feeKobo > 0
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {feeKobo > 0 ? `-${formatKoboToNgn(feeKobo)}` : '₦0.00'}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800">
                <span className="font-bold text-[#001B40] dark:text-white">
                  {isDeposit ? 'Net Added to Vault' : 'Net Credited to NGN Wallet'}
                </span>
                <span className="font-mono text-sm font-black tabular-nums text-[#001B40] dark:text-white">
                  {formatKoboToNgn(netCreditKobo)}
                </span>
              </div>
            </div>

            <Input
              id="bf-vault-move-narration"
              label="Note / Reference (Optional)"
              type="text"
              maxLength={180}
              placeholder={
                isDeposit ? 'e.g. Monthly emergency reserve allocation' : 'e.g. Planned goal release'
              }
              value={narration}
              onChange={(e) => setNarration(e.target.value)}
            />

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <Button type="button" variant="outline" size="md" onClick={onClose} className="w-full sm:w-auto">
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={!amountValid}
                rightIcon={<ArrowRight className="w-4 h-4" />}
                className="w-full sm:w-auto"
              >
                Review {isDeposit ? 'Contribution' : 'Withdrawal'}
              </Button>
            </div>
          </form>
        )}

        {/* STEP 2: REVIEW & EXPLICIT CONFIRMATION */}
        {step === 'review' && (
          <div className="space-y-5">
            <AlertBanner variant="info" title="Not yet submitted">
              Review the ledger posting details below. No funds have been moved yet.
            </AlertBanner>

            <div className="rounded-2xl bg-[#001B40] text-white p-5 text-center space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
                {isDeposit ? 'Net Added to Vault' : 'Net Credited to NGN Wallet'}
              </div>
              <div className="text-3xl font-black font-mono tabular-nums text-[#FBBF24]">
                {formatKoboToNgn(netCreditKobo)}
              </div>
              {feeKobo > 0 && (
                <div className="text-xs text-amber-300 font-mono">
                  Gross {formatKoboToNgn(amountKobo)} less {formatKoboToNgn(feeKobo)} early-break fee
                </div>
              )}
            </div>

            <dl className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs sm:text-sm">
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">From</dt>
                <dd className="font-semibold text-[#001B40] dark:text-white text-right">
                  {isDeposit ? 'Your NGN Wallet' : vault.name}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">To</dt>
                <dd className="font-semibold text-[#001B40] dark:text-white text-right">
                  {isDeposit ? vault.name : 'Your NGN Wallet'}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Amount</dt>
                <dd className="font-mono font-bold text-[#001B40] dark:text-white">
                  {formatKoboToNgn(amountKobo)}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Fee</dt>
                <dd
                  className={`font-mono font-bold ${
                    feeKobo > 0
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {formatKoboToNgn(feeKobo)}
                </dd>
              </div>
              <div className="py-2.5 flex items-start justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Note</dt>
                <dd className="font-medium text-[#001B40] dark:text-slate-200 text-right break-words max-w-[240px]">
                  {narration.trim() || (isDeposit ? `Deposit to ${vault.name}` : `Withdrawal from ${vault.name}`)}
                </dd>
              </div>
            </dl>

            {/* Explicit Customer Confirmation Checkbox */}
            <label
              className={`flex items-start gap-3 p-4 rounded-xl border transition-colors cursor-pointer select-none ${
                confirmed
                  ? isEarlyBreak
                    ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/35'
                    : 'border-[#0046AD] bg-blue-50/70 dark:bg-blue-950/35'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081020]'
              }`}
            >
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                disabled={isSubmitting}
                className="mt-0.5 w-5 h-5 rounded border-slate-300 dark:border-slate-600 text-[#0046AD] focus:ring-[#0046AD] shrink-0"
              />
              <span className="text-xs sm:text-sm text-[#001B40] dark:text-slate-100 leading-relaxed">
                {isEarlyBreak ? (
                  <>
                    I confirm breaking this locked vault before maturity and accept the disclosed{' '}
                    <strong>{lifecycle.earlyBreakFeePctLabel}</strong> early-break fee (
                    <strong className="font-mono">{formatKoboToNgn(feeKobo)}</strong>), crediting{' '}
                    <strong className="font-mono">{formatKoboToNgn(netCreditKobo)}</strong> to my
                    NGN wallet.
                  </>
                ) : isDeposit ? (
                  <>
                    I authorize Beyond Financials to move{' '}
                    <strong className="font-mono">{formatKoboToNgn(amountKobo)}</strong> from my
                    NGN wallet into <strong>{vault.name}</strong> immediately.
                  </>
                ) : (
                  <>
                    I authorize Beyond Financials to release{' '}
                    <strong className="font-mono">{formatKoboToNgn(amountKobo)}</strong> from{' '}
                    <strong>{vault.name}</strong> back to my NGN wallet.
                  </>
                )}
              </span>
            </label>

            <div className="rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-3 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
              <Lock className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Protected by a single-use idempotency key so retries will never post duplicate
                ledger entries.
              </span>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:justify-between gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="md"
                disabled={isSubmitting}
                onClick={() => setStep('amount')}
                leftIcon={<ArrowLeft className="w-4 h-4" />}
                className="w-full sm:w-auto"
              >
                Edit Amount
              </Button>
              <Button
                type="button"
                variant={isEarlyBreak ? 'danger' : 'primary'}
                size="md"
                isLoading={isSubmitting}
                disabled={!confirmed || isSubmitting}
                onClick={handleExecuteMove}
                leftIcon={
                  isDeposit ? (
                    <ArrowDownToLine className="w-4 h-4" />
                  ) : (
                    <ArrowUpFromLine className="w-4 h-4" />
                  )
                }
                className="w-full sm:w-auto"
              >
                {isSubmitting
                  ? 'Posting to Ledger...'
                  : isDeposit
                    ? `Confirm Contribution`
                    : isEarlyBreak
                      ? `Confirm Early Withdrawal`
                      : `Confirm Withdrawal`}
              </Button>
            </div>
          </div>
        )}

        {/* STEP 3: AUTHORITATIVE RESULT */}
        {step === 'result' && result && (
          <div className="space-y-5">
            <div className="text-center space-y-2.5 py-2">
              {result.outcome === 'SUCCESS' && (
                <>
                  <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
                  </div>
                  <Badge variant="emerald" size="sm" dot>
                    Posted to Ledger
                  </Badge>
                  <div className="text-2xl font-black font-mono tabular-nums text-[#001B40] dark:text-white">
                    {typeof result.amountKobo === 'number'
                      ? formatKoboToNgn(result.amountKobo)
                      : 'Completed'}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                    {result.message}
                  </p>
                </>
              )}

              {result.outcome === 'FAILED' && (
                <>
                  <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                    <XCircle className="w-8 h-8" aria-hidden="true" />
                  </div>
                  <Badge variant="rose" size="sm" dot>
                    Declined
                  </Badge>
                  <p className="text-sm text-rose-700 dark:text-rose-300">{result.message}</p>
                </>
              )}

              {result.outcome === 'UNCERTAIN' && (
                <>
                  <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                    <HelpCircle className="w-8 h-8" aria-hidden="true" />
                  </div>
                  <Badge variant="amber" size="sm" dot>
                    Status Unconfirmed
                  </Badge>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {result.message}
                  </p>
                </>
              )}
            </div>

            {result.idempotentReplay && (
              <AlertBanner variant="info" title="Duplicate posting prevented">
                This request matched your earlier idempotency key and returned the original ledger
                entry without moving funds twice.
              </AlertBanner>
            )}

            {result.outcome === 'UNCERTAIN' && (
              <AlertBanner variant="warning" title="Check transaction history before retrying">
                Refresh your Savings Vaults overview and check Recent Savings Activity before
                attempting another submission.
              </AlertBanner>
            )}

            {result.outcome === 'SUCCESS' && (
              <dl className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020] px-4 py-1 divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
                {result.reference && (
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Ledger Reference</dt>
                    <dd className="font-mono font-bold text-[#001B40] dark:text-white">
                      {result.reference}
                    </dd>
                  </div>
                )}
                {typeof result.penaltyKobo === 'number' && result.penaltyKobo > 0 && (
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Early-Break Fee Applied</dt>
                    <dd className="font-mono font-bold text-amber-700 dark:text-amber-400">
                      {formatKoboToNgn(result.penaltyKobo)}
                    </dd>
                  </div>
                )}
                {typeof result.newVaultBalanceKobo === 'number' && (
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Updated Vault Balance</dt>
                    <dd className="font-mono font-bold text-[#001B40] dark:text-white">
                      {formatKoboToNgn(result.newVaultBalanceKobo)}
                    </dd>
                  </div>
                )}
              </dl>
            )}

            {result.outcome === 'SUCCESS' && (
              <ReceiptImageActions
                payload={buildVaultMoveReceiptPayload({
                  mode: isDeposit ? 'deposit' : 'withdraw',
                  vaultName: vault.name,
                  amountKobo: result.amountKobo ?? amountKobo,
                  penaltyKobo: result.penaltyKobo ?? 0,
                  newVaultBalanceKobo: result.newVaultBalanceKobo,
                  reference: result.reference || `BF-SAV-${Date.now()}`,
                  narration:
                    narration.trim() ||
                    (isDeposit ? `Contribution to ${vault.name}` : `Withdrawal from ${vault.name}`),
                })}
                layout="grid"
                shareLabel="Share Receipt Image"
                downloadLabel="Download Image"
              />
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
              {result.outcome === 'FAILED' && (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => setStep('amount')}
                  leftIcon={<ArrowLeft className="w-4 h-4" />}
                >
                  Edit Amount
                </Button>
              )}

              {result.outcome === 'UNCERTAIN' && (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={async () => {
                    await onRefreshOverview();
                    onClose();
                  }}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Refresh &amp; Check History
                </Button>
              )}

              <Button
                type="button"
                variant={result.outcome === 'SUCCESS' ? 'primary' : 'outline'}
                size="md"
                onClick={onClose}
                leftIcon={result.outcome === 'SUCCESS' ? <ShieldCheck className="w-4 h-4" /> : undefined}
              >
                Done
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
