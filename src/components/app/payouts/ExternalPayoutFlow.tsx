/**
 * Beyond Financials - Guided External Bank Payout Flow (Phase 3B)
 *
 * Implements the complete customer external bank payout journey strictly against
 * existing backend APIs (`GET /api/payments/rail-status`, `POST /api/payments/payouts`):
 *   1. Bank & Account Selection (authoritative supportedBanks + honest enquiry-unavailable notice)
 *   2. Amount & Payout Details (authoritative balance, fee, single-tx & daily KYC limit checks)
 *   3. Payout Review & Explicit Treasury Acknowledgement (not an instant transfer)
 *   4. Authoritative Submission Result (QUEUED / SETTLED / DECLINED / UNCERTAIN)
 *
 * Never fabricates live bank account enquiry, bank codes, or bank settlement confirmation.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileCheck2,
  HelpCircle,
  Info,
  Lock,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { Link } from '../../../router/Router';
import { apiFetch } from '../../../utils/apiSession';
import { WalletOverview, formatKoboToNgn } from '../../../types/ledger';
import { formatNgnAmount, formatTierShort } from '../../../types/kyc';
import { PaymentRailStatus, PayoutRequest } from '../../../types/savingsPayments';
import { Card } from '../../ui/Card';
import { Button } from '../../ui/Button';
import { Badge } from '../../ui/Badge';
import { Input } from '../../ui/Input';
import { Select } from '../../ui/Select';
import { AlertBanner } from '../../ui/AlertBanner';
import { TransactionAuthModal, TransactionAuthProof } from '../TransactionAuthModal';
import { ReceiptImageActions } from '../ReceiptImageActions';
import { buildPayoutReceiptPayload } from '../../../utils/receiptImageGenerator';
import {
  PayoutStep,
  PayoutSubmissionOutcome,
  buildPayoutIdempotencyKey,
  maskNubanAccountNumber,
  normalizePayoutSubmissionOutcome,
  validateExternalPayoutAmount,
  validateExternalPayoutDestination,
} from '../../../utils/payoutViewModel';
import {
  formatWalletAccountDisplay,
  sanitizeNairaInput,
} from '../../../utils/walletTransferViewModel';

export interface ExternalPayoutFlowProps {
  overview: WalletOverview;
  railStatus: PaymentRailStatus | null;
  accountHolderName: string;
  isRefreshingRail?: boolean;
  onRetryRailStatus: () => Promise<void> | void;
  onPayoutQueued: (payout: PayoutRequest, updatedOverview?: WalletOverview) => void;
  onOpenPayoutDetail: (payout: PayoutRequest) => void;
  onViewHistory: () => void;
}

interface PayoutSubmissionRecord {
  outcome: PayoutSubmissionOutcome;
  message: string;
  payout?: PayoutRequest | null;
  idempotentReplay?: boolean;
  requestedAmountKobo?: number;
  requestedFeeKobo?: number | null;
  destinationSummary?: string;
}

const STEP_ITEMS: Array<{ id: Exclude<PayoutStep, 'result'>; label: string }> = [
  { id: 'destination', label: 'Bank & Account' },
  { id: 'amount', label: 'Amount & Details' },
  { id: 'review', label: 'Review & Submit' },
];

export const ExternalPayoutFlow: React.FC<ExternalPayoutFlowProps> = ({
  overview,
  railStatus,
  accountHolderName,
  isRefreshingRail = false,
  onRetryRailStatus,
  onPayoutQueued,
  onOpenPayoutDetail,
  onViewHistory,
}) => {
  const wallet = overview.wallet;
  const supportedBanks = railStatus?.supportedBanks || [];
  const authoritativeFeeKobo = railStatus?.externalPayoutFeeKobo ?? null;

  const [step, setStep] = useState<PayoutStep>('destination');

  // Step 1: Bank & destination account
  const [bankCode, setBankCode] = useState<string>('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [destinationTouched, setDestinationTouched] = useState(false);

  // Step 2: Amount & narration
  const [amountInput, setAmountInput] = useState('');
  const [narration, setNarration] = useState('');
  const [amountTouched, setAmountTouched] = useState(false);

  // Step 3: Review, masking toggle, final auth modal & explicit Treasury acknowledgement
  const [revealFullNuban, setRevealFullNuban] = useState(false);
  const [treasuryAcknowledged, setTreasuryAcknowledged] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => buildPayoutIdempotencyKey());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalError, setAuthModalError] = useState<string | null>(null);

  // Step 4: Submission outcome
  const [submissionResult, setSubmissionResult] = useState<PayoutSubmissionRecord | null>(null);

  // Initialize bankCode strictly from authoritative supportedBanks when available
  useEffect(() => {
    if (!bankCode && supportedBanks.length > 0) {
      setBankCode(supportedBanks[0].code);
    }
  }, [bankCode, supportedBanks]);

  const destinationValidation = useMemo(
    () =>
      validateExternalPayoutDestination({
        bankCode,
        supportedBanks,
        accountNumber,
        accountName,
      }),
    [bankCode, supportedBanks, accountNumber, accountName]
  );

  const singleTransactionLimitKobo = (overview.kycLimits.singleTransactionLimitNgn || 0) * 100;

  const amountValidation = useMemo(
    () =>
      validateExternalPayoutAmount({
        rawAmount: amountInput,
        feeKobo: authoritativeFeeKobo,
        availableBalanceKobo: overview.availableBalanceKobo,
        singleTransactionLimitKobo,
        dailyOutgoingRemainingKobo: overview.dailyOutgoingRemainingKobo,
        walletStatus: wallet?.status || 'FROZEN',
        eligibleForWallet: overview.eligibleForWallet,
      }),
    [
      amountInput,
      authoritativeFeeKobo,
      overview.availableBalanceKobo,
      singleTransactionLimitKobo,
      overview.dailyOutgoingRemainingKobo,
      wallet?.status,
      overview.eligibleForWallet,
    ]
  );

  const currentStepIndex = useMemo(() => {
    if (step === 'result') return STEP_ITEMS.length;
    return STEP_ITEMS.findIndex((item) => item.id === step);
  }, [step]);

  const bankSelectOptions = useMemo(
    () =>
      supportedBanks.map((bank) => ({
        value: bank.code,
        label: `${bank.name} (${bank.code})`,
      })),
    [supportedBanks]
  );

  const resetPayoutFlow = () => {
    setStep('destination');
    setAccountNumber('');
    setAccountName('');
    setDestinationTouched(false);
    setAmountInput('');
    setNarration('');
    setAmountTouched(false);
    setRevealFullNuban(false);
    setTreasuryAcknowledged(false);
    setSubmissionResult(null);
    setIdempotencyKey(buildPayoutIdempotencyKey());
  };

  const handleProceedToAmount = (e: React.FormEvent) => {
    e.preventDefault();
    setDestinationTouched(true);
    if (!destinationValidation.isValid || wallet?.status !== 'ACTIVE') return;
    setStep('amount');
  };

  const handleProceedToReview = (e: React.FormEvent) => {
    e.preventDefault();
    setAmountTouched(true);
    if (!destinationValidation.isValid || !amountValidation.isValid) return;
    // Generate a fresh single-use Idempotency-Key for this reviewed payout intent
    setIdempotencyKey(buildPayoutIdempotencyKey());
    setTreasuryAcknowledged(false);
    setRevealFullNuban(false);
    setStep('review');
  };

  const handleRequestPayoutAuth = () => {
    if (
      !destinationValidation.isValid ||
      !destinationValidation.selectedBank ||
      !amountValidation.isValid ||
      !treasuryAcknowledged ||
      isSubmitting
    ) {
      return;
    }
    setAuthModalError(null);
    setAuthModalOpen(true);
  };

  const handleSubmitPayout = async (proof: TransactionAuthProof) => {
    if (
      !destinationValidation.isValid ||
      !destinationValidation.selectedBank ||
      !amountValidation.isValid ||
      !treasuryAcknowledged ||
      isSubmitting
    ) {
      return;
    }

    setIsSubmitting(true);
    setAuthModalError(null);
    const destSummary = `${destinationValidation.cleanAccountName} · ${destinationValidation.selectedBank.name} (${destinationValidation.cleanAccountNumber})`;

    try {
      const res = await apiFetch('/api/payments/payouts', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          bankCode: destinationValidation.selectedBank.code,
          destinationAccountNumber: destinationValidation.cleanAccountNumber,
          destinationAccountName: destinationValidation.cleanAccountName,
          amountNgn: amountInput.replace(/,/g, '').trim(),
          narration: narration.trim() || undefined,
          ...(proof.authorizationToken ? { authorizationToken: proof.authorizationToken } : {}),
          ...(proof.passcode ? { passcode: proof.passcode } : {}),
        }),
      });

      const payload = await res.json().catch(() => null);
      const errorCode = payload?.error?.code || '';
      const isAuthRetryableError =
        !res.ok &&
        (res.status === 401 ||
          res.status === 423 ||
          errorCode === 'INVALID_PASSCODE' ||
          errorCode === 'INVALID_PASSCODE_FORMAT' ||
          errorCode === 'INVALID_AUTHORIZATION_TOKEN' ||
          errorCode === 'TRANSACTION_AUTH_REQUIRED' ||
          errorCode === 'PASSCODE_NOT_CONFIGURED' ||
          errorCode === 'ACCOUNT_LOCKED');

      if (isAuthRetryableError) {
        setAuthModalError(
          payload?.message || 'Transaction authorization failed. Please verify and try again.'
        );
        return;
      }

      setAuthModalOpen(false);

      const createdPayout: PayoutRequest | null = payload?.data?.payout || null;

      const outcome = normalizePayoutSubmissionOutcome({
        networkError: false,
        httpOk: res.ok,
        payloadSuccess: Boolean(payload?.success),
        payoutStatus: createdPayout?.status || null,
      });

      if ((outcome === 'QUEUED' || outcome === 'SETTLED') && createdPayout) {
        onPayoutQueued(createdPayout, payload?.data?.overview);
        setSubmissionResult({
          outcome,
          message:
            payload?.message ||
            `External bank payout request queued for Treasury review (${createdPayout.reference}).`,
          payout: createdPayout,
          idempotentReplay: Boolean(payload?.data?.idempotentReplay),
          requestedAmountKobo: createdPayout.amountKobo,
          requestedFeeKobo: createdPayout.feeKobo,
          destinationSummary: destSummary,
        });
        setStep('result');
        return;
      }

      setSubmissionResult({
        outcome: 'DECLINED',
        message:
          payload?.message ||
          `Payout request could not be queued (HTTP ${res.status}). No funds were held from your wallet.`,
        payout: null,
        requestedAmountKobo: amountValidation.amountKobo,
        requestedFeeKobo: amountValidation.feeKobo,
        destinationSummary: destSummary,
      });
      setStep('result');
    } catch {
      setAuthModalOpen(false);
      // Network interruption / timeout — NEVER convert into QUEUED or SETTLED, and do NOT auto-retry
      setSubmissionResult({
        outcome: 'UNCERTAIN',
        message:
          'Connection was interrupted before the server returned a confirmation. Please refresh your payout history and wallet balance to check whether the request was queued before submitting again.',
        payout: null,
        requestedAmountKobo: amountValidation.amountKobo,
        requestedFeeKobo: amountValidation.feeKobo,
        destinationSummary: destSummary,
      });
      setStep('result');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!wallet) return null;

  const selectedBank = destinationValidation.selectedBank;
  const effectiveNarration =
    narration.trim() ||
    (selectedBank && destinationValidation.cleanAccountName
      ? `Bank payout to ${destinationValidation.cleanAccountName} (${selectedBank.name})`
      : 'External bank payout');

  return (
    <div className="space-y-5">
      {/* Step Progress Indicator */}
      {step !== 'result' && (
        <nav aria-label="External payout progress" className="w-full">
          <ol className="grid grid-cols-3 gap-2 sm:gap-3">
            {STEP_ITEMS.map((item, idx) => {
              const isCompleted = idx < currentStepIndex;
              const isCurrent = idx === currentStepIndex;
              return (
                <li
                  key={item.id}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                    isCurrent
                      ? 'bg-[#0046AD] text-white border-[#0046AD] shadow-2xs'
                      : isCompleted
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                        : 'bg-white dark:bg-[#0C172B] text-slate-500 dark:text-slate-400 border-slate-200/90 dark:border-slate-800'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                      isCurrent
                        ? 'bg-white/20 text-white'
                        : isCompleted
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {isCompleted ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : idx + 1}
                  </span>
                  <span className="text-xs font-bold truncate">{item.label}</span>
                </li>
              );
            })}
          </ol>
        </nav>
      )}

      {/* Wallet Restricted Warning */}
      {wallet.status !== 'ACTIVE' && step !== 'result' && (
        <AlertBanner variant="warning" title={`Wallet ${wallet.status}`}>
          Your NGN wallet is currently {wallet.status.toLowerCase()}. New external bank payout
          requests are disabled until account restrictions are resolved.
        </AlertBanner>
      )}

      {/* Desktop 12-Col Split Layout / Mobile Single-Column Focus */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className={step === 'result' ? 'lg:col-span-8 lg:col-start-3' : 'lg:col-span-7'}>
          {/* STEP 1: BANK & DESTINATION ACCOUNT */}
          {step === 'destination' && (
            <Card padding="lg">
              <form onSubmit={handleProceedToAmount} className="space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-[#001B40] dark:text-white">
                      Destination Bank &amp; Account
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                      Enter a Nigerian bank account for Treasury-reviewed settlement.
                    </p>
                  </div>
                  <Badge variant="amber" size="sm">
                    Treasury Settlement
                  </Badge>
                </div>

                {/* Supported Bank Directory Picker or Unavailable/Retry State */}
                {supportedBanks.length === 0 ? (
                  <AlertBanner
                    variant="error"
                    title="Supported Bank Directory Unavailable"
                    action={
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        isLoading={isRefreshingRail}
                        onClick={onRetryRailStatus}
                        leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                      >
                        Retry Loading Bank Directory
                      </Button>
                    }
                  >
                    Unable to load the authoritative Nigerian bank settlement list from the server.
                    Please retry before entering a payout request.
                  </AlertBanner>
                ) : (
                  <Select
                    id="bf-payout-bank"
                    label="Destination Nigerian Bank"
                    required
                    value={bankCode}
                    onChange={(e) => setBankCode(e.target.value)}
                    options={bankSelectOptions}
                    error={destinationTouched ? destinationValidation.bankError || undefined : undefined}
                    helperText="Loaded from the authoritative Beyond Financials settlement bank directory."
                  />
                )}

                {/* 10-Digit NUBAN Account Input */}
                <Input
                  id="bf-payout-nuban"
                  label="10-Digit NUBAN Account Number"
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  required
                  placeholder="0123456789"
                  value={accountNumber}
                  onChange={(e) => {
                    setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10));
                    if (!destinationTouched && e.target.value.length >= 10) {
                      setDestinationTouched(true);
                    }
                  }}
                  onBlur={() => setDestinationTouched(true)}
                  error={
                    destinationTouched ? destinationValidation.accountNumberError || undefined : undefined
                  }
                  helperText={
                    !destinationTouched || !destinationValidation.accountNumberError
                      ? `${accountNumber.length}/10 digits entered`
                      : undefined
                  }
                />

                {/* Honest Account Enquiry Status Panel */}
                <div
                  role="status"
                  className="rounded-xl border border-amber-200/90 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-2"
                >
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert
                      className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-amber-950 dark:text-amber-100">
                          Live Bank Account Enquiry Unavailable
                        </span>
                        <Badge variant="amber" size="sm">
                          Manual Entry Required
                        </Badge>
                      </div>
                      <p className="text-xs text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
                        Automated NIBSS/NIP bank account-name lookup is not connected on this rail
                        yet. Enter the exact account holder name below as registered with{' '}
                        <strong>{selectedBank?.name || 'the destination bank'}</strong>. Your entry
                        is marked <strong>unverified</strong> and reviewed by Treasury before
                        external bank settlement.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Manual Account Holder Full Name Entry */}
                <Input
                  id="bf-payout-account-name"
                  label="Account Holder Full Name (Customer-Entered)"
                  type="text"
                  maxLength={100}
                  required
                  placeholder="e.g. Adaeze Chidinma Okafor"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  onBlur={() => setDestinationTouched(true)}
                  error={
                    destinationTouched ? destinationValidation.accountNameError || undefined : undefined
                  }
                  helperText="Enter the full legal name on the destination bank account (min 3 characters). Not automatically verified against NIBSS."
                />

                {/* Honest Separation of Internal vs External Beneficiaries */}
                <div className="rounded-xl bg-slate-50/80 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-3.5 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
                  <Info
                    className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="leading-relaxed">
                    Saved external bank beneficiaries are not yet supported on the payouts API —
                    enter destination bank details directly above. Sending to another Beyond
                    Financials wallet instead?{' '}
                    <Link
                      to="/app/wallet"
                      className="font-bold text-[#0046AD] dark:text-blue-400 hover:underline"
                    >
                      Use Instant Internal Transfers
                    </Link>
                    .
                  </div>
                </div>

                {/* Mobile Compact Balance Strip */}
                <div className="lg:hidden rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Available NGN Balance</span>
                  <span className="font-mono font-bold text-[#001B40] dark:text-white tabular-nums">
                    {formatKoboToNgn(overview.availableBalanceKobo)}
                  </span>
                </div>

                <div className="pt-2 flex justify-end">
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    fullWidth
                    className="sm:w-auto"
                    disabled={
                      supportedBanks.length === 0 ||
                      !destinationValidation.isValid ||
                      wallet.status !== 'ACTIVE'
                    }
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                  >
                    Continue to Amount
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* STEP 2: AMOUNT & PAYOUT DETAILS */}
          {step === 'amount' && selectedBank && (
            <Card padding="lg">
              <form onSubmit={handleProceedToReview} className="space-y-6">
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-[#001B40] dark:text-white">
                      Amount &amp; Payout Details
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                      Enter the principal amount to withdraw to your Nigerian bank account.
                    </p>
                  </div>
                  <Badge variant="blue" size="sm">
                    Step 2 of 3
                  </Badge>
                </div>

                {/* Destination Recap Bar with Change Action */}
                <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020] p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#001B40] dark:bg-[#0046AD] text-[#FBBF24] flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                          {destinationValidation.cleanAccountName}
                        </span>
                        <Badge variant="amber" size="sm">
                          Unverified Entry
                        </Badge>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {selectedBank.name} &middot;{' '}
                        <span className="font-mono">
                          {formatWalletAccountDisplay(destinationValidation.cleanAccountNumber)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setStep('destination')}
                  >
                    Change
                  </Button>
                </div>

                {/* Prominent NGN Amount Input */}
                <div className="space-y-2">
                  <label
                    htmlFor="bf-payout-amount"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                  >
                    Payout Principal Amount (NGN)
                  </label>
                  <div
                    className={`flex items-center rounded-2xl border bg-white dark:bg-[#081020] px-4 transition-colors focus-within:ring-2 ${
                      amountTouched && !amountValidation.isValid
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
                      id="bf-payout-amount"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0.00"
                      value={amountInput}
                      onChange={(e) => {
                        setAmountInput(sanitizeNairaInput(e.target.value));
                        if (!amountTouched) setAmountTouched(true);
                      }}
                      onBlur={() => setAmountTouched(true)}
                      aria-invalid={amountTouched && !amountValidation.isValid}
                      className="w-full min-h-[56px] bg-transparent text-2xl sm:text-3xl font-black font-mono tabular-nums text-[#001B40] dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-700 focus:outline-none"
                    />
                  </div>

                  {amountTouched && !amountValidation.isValid && amountValidation.errorMessage ? (
                    <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                      {amountValidation.errorMessage}
                    </p>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        Available:{' '}
                        <strong className="font-mono tabular-nums text-[#001B40] dark:text-white">
                          {formatKoboToNgn(overview.availableBalanceKobo)}
                        </strong>
                      </span>
                      <span>
                        Daily Remaining:{' '}
                        <strong className="font-mono tabular-nums text-[#001B40] dark:text-white">
                          {formatKoboToNgn(overview.dailyOutgoingRemainingKobo)}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>

                {/* Authoritative Fee & Total Debit Preview */}
                <div className="rounded-xl bg-slate-50/80 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Principal Amount</span>
                    <span className="font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                      {formatKoboToNgn(amountValidation.amountKobo)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">
                      External Settlement Fee
                    </span>
                    <span className="font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                      {authoritativeFeeKobo !== null
                        ? formatKoboToNgn(authoritativeFeeKobo)
                        : 'Unavailable'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <span className="font-bold text-[#001B40] dark:text-white">
                      Estimated Total Wallet Hold
                    </span>
                    <span className="font-mono text-sm font-black tabular-nums text-[#001B40] dark:text-white">
                      {amountValidation.totalDebitKobo !== null && amountValidation.amountKobo > 0
                        ? formatKoboToNgn(amountValidation.totalDebitKobo)
                        : '₦0.00'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                    Fee tariff is supplied by the payment rail service. Final debit &amp; suspense
                    posting are enforced authoritatively by the ledger on submission.
                  </p>
                </div>

                {/* Optional Narration */}
                <Input
                  id="bf-payout-narration"
                  label="Narration / Purpose (Optional)"
                  type="text"
                  maxLength={180}
                  placeholder="e.g. Supplier invoice settlement, contractor payment"
                  value={narration}
                  onChange={(e) => setNarration(e.target.value)}
                  helperText={`${narration.length}/180 characters`}
                />

                {/* Step Navigation */}
                <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => setStep('destination')}
                    leftIcon={<ArrowLeft className="w-4 h-4" />}
                    className="w-full sm:w-auto"
                  >
                    Back
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    disabled={!amountValidation.isValid}
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                    className="w-full sm:w-auto"
                  >
                    Review Payout Request
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* STEP 3: PAYOUT REVIEW & EXPLICIT TREASURY ACKNOWLEDGEMENT */}
          {step === 'review' && selectedBank && amountValidation.totalDebitKobo !== null && (
            <Card padding="lg" className="space-y-6">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#001B40] text-[#FBBF24] flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-[#001B40] dark:text-white">
                      Review &amp; Submit for Treasury Review
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                      Verify every destination detail carefully before queuing this withdrawal.
                    </p>
                  </div>
                </div>
                <Badge variant="amber" size="sm">
                  Not Yet Submitted
                </Badge>
              </div>

              {/* Mandatory Honest Treasury Processing Notice */}
              <AlertBanner
                variant="warning"
                title="Submitted for Treasury processing — Not an instant bank transfer"
              >
                External Nigerian bank payouts are not settled automatically via live NIP. Upon
                submission, principal is held in our suspense custody account (
                <span className="font-mono">SYS_SUSPENSE_NGN</span>) while Finance/Treasury reviews
                and settles the bank transfer. If rejected, both principal and fee are refunded in
                full to your wallet.
              </AlertBanner>

              {/* High-Contrast Debit Highlight */}
              <div className="rounded-2xl bg-[#001B40] text-white p-5 space-y-2 text-center">
                <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
                  Total Wallet Debit (Held on Submission)
                </div>
                <div className="text-3xl sm:text-4xl font-black font-mono tabular-nums text-[#FBBF24]">
                  {formatKoboToNgn(amountValidation.totalDebitKobo)}
                </div>
                <div className="text-xs text-blue-200 font-mono tabular-nums">
                  Principal {formatKoboToNgn(amountValidation.amountKobo)} + Fee{' '}
                  {formatKoboToNgn(amountValidation.feeKobo || 0)}
                </div>
              </div>

              {/* Complete Structured Review Details */}
              <dl className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                <div className="py-3 flex items-start justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Source Wallet</dt>
                  <dd className="text-right min-w-0">
                    <div className="font-semibold text-[#001B40] dark:text-white">
                      {accountHolderName}
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      NGN Wallet #{wallet.accountNumber}
                    </div>
                  </dd>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Destination Bank</dt>
                  <dd className="font-semibold text-[#001B40] dark:text-white text-right">
                    {selectedBank.name}{' '}
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                      ({selectedBank.code})
                    </span>
                  </dd>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">
                    Account Number (NUBAN)
                  </dt>
                  <dd className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[#001B40] dark:text-white">
                      {revealFullNuban
                        ? formatWalletAccountDisplay(destinationValidation.cleanAccountNumber)
                        : maskNubanAccountNumber(destinationValidation.cleanAccountNumber)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRevealFullNuban((prev) => !prev)}
                      aria-label={revealFullNuban ? 'Mask account number' : 'Show full account number'}
                      className="min-h-[36px] px-2 rounded-lg text-xs font-semibold text-[#0046AD] dark:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {revealFullNuban ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>Mask</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>Show</span>
                        </>
                      )}
                    </button>
                  </dd>
                </div>

                <div className="py-3 flex items-start justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Recipient Name</dt>
                  <dd className="text-right space-y-1 min-w-0">
                    <div className="font-bold text-[#001B40] dark:text-white break-words">
                      {destinationValidation.cleanAccountName}
                    </div>
                    <Badge variant="amber" size="sm">
                      Customer-Entered (Not Bank-Verified)
                    </Badge>
                  </dd>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Principal Amount</dt>
                  <dd className="font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                    {formatKoboToNgn(amountValidation.amountKobo)}
                  </dd>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Settlement Fee</dt>
                  <dd className="font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                    {formatKoboToNgn(amountValidation.feeKobo || 0)}
                  </dd>
                </div>

                <div className="py-3 flex items-start justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Narration</dt>
                  <dd className="font-medium text-[#001B40] dark:text-slate-200 text-right break-words max-w-[260px]">
                    {effectiveNarration}
                  </dd>
                </div>
              </dl>

              {/* Explicit Customer Acknowledgement Checkbox */}
              <label
                className={`flex items-start gap-3 p-4 rounded-xl border transition-colors cursor-pointer select-none ${
                  treasuryAcknowledged
                    ? 'border-[#0046AD] bg-blue-50/70 dark:bg-blue-950/35'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081020]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={treasuryAcknowledged}
                  onChange={(e) => setTreasuryAcknowledged(e.target.checked)}
                  disabled={isSubmitting}
                  className="mt-0.5 w-5 h-5 rounded border-slate-300 dark:border-slate-600 text-[#0046AD] focus:ring-[#0046AD] shrink-0"
                />
                <span className="text-sm text-[#001B40] dark:text-slate-100 leading-relaxed">
                  I confirm that the destination bank (<strong>{selectedBank.name}</strong>),
                  10-digit NUBAN (
                  <strong className="font-mono">
                    {destinationValidation.cleanAccountNumber}
                  </strong>
                  ), and recipient name (
                  <strong>{destinationValidation.cleanAccountName}</strong>) are accurate. I
                  understand this request is queued for Treasury settlement (not an instant bank
                  transfer) and authorize holding{' '}
                  <strong className="font-mono">
                    {formatKoboToNgn(amountValidation.totalDebitKobo)}
                  </strong>{' '}
                  from my wallet.
                </span>
              </label>

              {/* Honest Session & Idempotency Note */}
              <div className="rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-3.5 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
                <Lock
                  className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p className="leading-relaxed">
                  Protected by your authenticated session and a single-use idempotency key to
                  prevent duplicate suspense holds. Submissions are never retried automatically.
                </p>
              </div>

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  disabled={isSubmitting}
                  onClick={() => setStep('amount')}
                  leftIcon={<ArrowLeft className="w-4 h-4" />}
                  className="w-full sm:w-auto"
                >
                  Edit Payout
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  isLoading={isSubmitting}
                  disabled={!treasuryAcknowledged || isSubmitting}
                  onClick={handleRequestPayoutAuth}
                  leftIcon={<Send className="w-4 h-4" />}
                  className="w-full sm:w-auto"
                >
                  {isSubmitting
                    ? 'Submitting Request...'
                    : 'Authorize & Submit Payout'}
                </Button>
              </div>
            </Card>
          )}

          {/* Final Step Biometric / 6-Digit Passcode Authorization Modal */}
          {selectedBank && amountValidation.totalDebitKobo !== null && (
            <TransactionAuthModal
              isOpen={authModalOpen}
              onClose={() => {
                if (!isSubmitting) {
                  setAuthModalOpen(false);
                  setAuthModalError(null);
                }
              }}
              title="Authorize Bank Payout"
              recipientName={destinationValidation.cleanAccountName}
              recipientDetail={`${selectedBank.name} · ${destinationValidation.cleanAccountNumber}`}
              amountFormatted={formatKoboToNgn(amountValidation.totalDebitKobo)}
              isSubmitting={isSubmitting}
              serverError={authModalError}
              onClearServerError={() => setAuthModalError(null)}
              onAuthorized={handleSubmitPayout}
            />
          )}

          {/* STEP 4: AUTHORITATIVE SUBMISSION RESULT */}
          {step === 'result' && submissionResult && (
            <Card padding="lg" className="space-y-6">
              <div className="text-center space-y-3 py-2">
                {submissionResult.outcome === 'QUEUED' && (
                  <>
                    <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                      <Clock className="w-9 h-9" aria-hidden="true" />
                    </div>
                    <Badge variant="amber" size="md" dot>
                      Submitted — Awaiting Treasury Review
                    </Badge>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#001B40] dark:text-white">
                      Payout Request Queued
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto leading-relaxed">
                      Your funds are safely held in suspense. This is a request acknowledgement —
                      your external bank transfer has <strong>not</strong> been settled yet. A
                      settlement receipt will become available once Treasury confirms bank
                      disbursement.
                    </p>
                  </>
                )}

                {submissionResult.outcome === 'SETTLED' && (
                  <>
                    <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-9 h-9" aria-hidden="true" />
                    </div>
                    <Badge variant="emerald" size="md" dot>
                      Settled &amp; Confirmed
                    </Badge>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#001B40] dark:text-white">
                      External Payout Settled
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                      {submissionResult.message}
                    </p>
                  </>
                )}

                {submissionResult.outcome === 'DECLINED' && (
                  <>
                    <div className="w-16 h-16 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                      <XCircle className="w-9 h-9" aria-hidden="true" />
                    </div>
                    <Badge variant="rose" size="md" dot>
                      Request Not Queued
                    </Badge>
                    <h2 className="font-display text-2xl font-bold text-[#001B40] dark:text-white">
                      Payout Request Declined
                    </h2>
                    <p className="text-sm text-rose-700 dark:text-rose-300 max-w-md mx-auto">
                      {submissionResult.message}
                    </p>
                  </>
                )}

                {submissionResult.outcome === 'UNCERTAIN' && (
                  <>
                    <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                      <HelpCircle className="w-9 h-9" aria-hidden="true" />
                    </div>
                    <Badge variant="amber" size="md" dot>
                      Submission Status Unconfirmed
                    </Badge>
                    <h2 className="font-display text-2xl font-bold text-[#001B40] dark:text-white">
                      Unable to Confirm Submission
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto leading-relaxed">
                      {submissionResult.message}
                    </p>
                  </>
                )}
              </div>

              {submissionResult.idempotentReplay && (
                <AlertBanner variant="info" title="Duplicate submission prevented">
                  This request matched an already-queued payout for the same idempotency key and
                  returned the original request without holding additional funds.
                </AlertBanner>
              )}

              {submissionResult.outcome === 'UNCERTAIN' && (
                <AlertBanner variant="warning" title="Check Payout History before retrying">
                  Do not assume this payout was queued or declined. Refresh your Payout History and
                  wallet balance first to avoid duplicate requests.
                </AlertBanner>
              )}

              {/* Authoritative Summary */}
              <dl className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020] px-4 py-1 divide-y divide-slate-200/70 dark:divide-slate-800 text-xs sm:text-sm">
                {submissionResult.payout?.reference && (
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Request Reference</dt>
                    <dd className="font-mono font-bold text-[#001B40] dark:text-white">
                      {submissionResult.payout.reference}
                    </dd>
                  </div>
                )}
                {submissionResult.destinationSummary && (
                  <div className="py-3 flex items-start justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400 shrink-0">Destination</dt>
                    <dd className="font-semibold text-[#001B40] dark:text-white text-right">
                      {submissionResult.destinationSummary}
                    </dd>
                  </div>
                )}
                {typeof submissionResult.requestedAmountKobo === 'number' && (
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Principal Amount</dt>
                    <dd className="font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                      {formatKoboToNgn(submissionResult.requestedAmountKobo)}
                    </dd>
                  </div>
                )}
                {typeof submissionResult.requestedFeeKobo === 'number' && (
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Settlement Fee</dt>
                    <dd className="font-mono font-semibold tabular-nums text-[#001B40] dark:text-white">
                      {formatKoboToNgn(submissionResult.requestedFeeKobo)}
                    </dd>
                  </div>
                )}
                {submissionResult.payout?.status && (
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Authoritative Status</dt>
                    <dd>
                      <Badge
                        variant={
                          submissionResult.payout.status === 'SETTLED'
                            ? 'emerald'
                            : submissionResult.payout.status === 'REJECTED'
                              ? 'rose'
                              : 'amber'
                        }
                        size="sm"
                      >
                        {submissionResult.payout.status === 'PENDING_REVIEW'
                          ? 'Awaiting Treasury Review'
                          : submissionResult.payout.status}
                      </Badge>
                    </dd>
                  </div>
                )}
              </dl>

              {/* Instant Receipt / Acknowledgement Image Share & Download */}
              {submissionResult.payout && (
                <div className="pt-1">
                  <ReceiptImageActions
                    payload={buildPayoutReceiptPayload({
                      payout: submissionResult.payout,
                      accountHolderName,
                    })}
                    layout="grid"
                    shareLabel={
                      submissionResult.payout.status === 'SETTLED'
                        ? 'Share Receipt Image'
                        : 'Share Acknowledgement Image'
                    }
                    downloadLabel="Download Image"
                  />
                </div>
              )}

              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-2.5 pt-2">
                {submissionResult.payout && (
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => onOpenPayoutDetail(submissionResult.payout!)}
                    leftIcon={<FileCheck2 className="w-4 h-4" />}
                  >
                    {submissionResult.payout.status === 'SETTLED'
                      ? 'View Settlement Receipt'
                      : 'View Request Acknowledgement'}
                  </Button>
                )}

                {submissionResult.outcome === 'DECLINED' && (
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={() => setStep('amount')}
                    leftIcon={<ArrowLeft className="w-4 h-4" />}
                  >
                    Edit Payout Details
                  </Button>
                )}

                {submissionResult.outcome === 'UNCERTAIN' && (
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={async () => {
                      await onRetryRailStatus();
                      onViewHistory();
                    }}
                    leftIcon={<RefreshCw className="w-4 h-4" />}
                  >
                    Refresh &amp; Check History
                  </Button>
                )}

                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={resetPayoutFlow}
                  leftIcon={<Send className="w-4 h-4" />}
                >
                  New Payout Request
                </Button>

                <Button type="button" variant="ghost" size="md" onClick={onViewHistory}>
                  Track Payout Requests
                </Button>
              </div>
            </Card>
          )}
        </div>

        {/* Desktop Sticky Summary Sidebar */}
        {step !== 'result' && (
          <aside className="hidden lg:block lg:col-span-5 space-y-4 sticky top-24">
            {/* Source Wallet Card */}
            <Card padding="md" className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-[#0046AD] dark:text-blue-400" aria-hidden="true" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Source NGN Wallet
                  </h3>
                </div>
                <Badge variant="blue" size="sm">
                  {formatTierShort(overview.kycTier)}
                </Badge>
              </div>

              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Available Balance</div>
                <div className="text-2xl font-black font-mono tabular-nums text-[#001B40] dark:text-white mt-0.5">
                  {formatKoboToNgn(overview.availableBalanceKobo)}
                </div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-1">
                  Account #{formatWalletAccountDisplay(wallet.accountNumber)}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Single Tx Limit</span>
                  <span className="font-mono font-bold text-[#001B40] dark:text-white">
                    {formatNgnAmount(overview.kycLimits.singleTransactionLimitNgn)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Daily Remaining</span>
                  <span className="font-mono font-bold text-[#001B40] dark:text-white">
                    {formatKoboToNgn(overview.dailyOutgoingRemainingKobo)}
                  </span>
                </div>
              </div>
            </Card>

            {/* Live External Payout Summary */}
            <Card padding="md" className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  External Payout Summary
                </h3>
                <Badge variant="amber" size="sm">
                  Treasury Queue
                </Badge>
              </div>

              {selectedBank ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-3 space-y-1">
                    <div className="text-xs font-bold text-[#001B40] dark:text-white">
                      {selectedBank.name}
                    </div>
                    <div className="text-xs font-mono text-slate-600 dark:text-slate-300">
                      {destinationValidation.cleanAccountNumber
                        ? formatWalletAccountDisplay(destinationValidation.cleanAccountNumber)
                        : '10-digit NUBAN pending'}
                    </div>
                    {destinationValidation.cleanAccountName && (
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {destinationValidation.cleanAccountName}{' '}
                        <span className="text-amber-700 dark:text-amber-400 font-semibold">
                          (unverified)
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Principal</span>
                      <span className="font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                        {amountValidation.amountKobo > 0
                          ? formatKoboToNgn(amountValidation.amountKobo)
                          : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Settlement Fee</span>
                      <span className="font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                        {authoritativeFeeKobo !== null
                          ? formatKoboToNgn(authoritativeFeeKobo)
                          : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-sm">
                      <span className="font-bold text-[#001B40] dark:text-white">Total Debit</span>
                      <span className="font-mono font-black tabular-nums text-[#001B40] dark:text-white">
                        {amountValidation.totalDebitKobo !== null && amountValidation.amountKobo > 0
                          ? formatKoboToNgn(amountValidation.totalDebitKobo)
                          : '₦0.00'}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Select a supported Nigerian bank and enter the 10-digit NUBAN to preview your
                  external payout hold summary.
                </div>
              )}

              {wallet.status !== 'ACTIVE' && (
                <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Payouts are disabled while wallet status is {wallet.status}.</span>
                </div>
              )}
            </Card>
          </aside>
        )}
      </div>
    </div>
  );
};
