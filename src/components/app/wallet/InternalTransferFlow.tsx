/**
 * Beyond Financials - Guided Internal Wallet-to-Wallet Transfer Flow (Phase 3A)
 *
 * Implements the complete 4-stage internal P2P transfer journey + authoritative
 * result screen with distinct desktop split-view and mobile single-focus layouts:
 *   1. Recipient Selection (saved beneficiaries search + live 10-digit lookup)
 *   2. Amount & Transfer Details (real-time balance & KYC limit validation, ₦0 fee)
 *   3. Transfer Review (pre-submission breakdown — explicitly not yet debited)
 *   4. Secure Confirmation (explicit customer authorization + stable Idempotency-Key)
 *   5. Authoritative Result (SUCCESS / FAILED / UNCERTAIN — never fabricating success)
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  HelpCircle,
  Loader2,
  Lock,
  ReceiptText,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../../utils/apiSession';
import {
  Beneficiary,
  CustomerStatementEntry,
  LedgerTransaction,
  WalletOverview,
  formatKoboToNgn,
} from '../../../types/ledger';
import { formatNgnAmount, formatTierShort } from '../../../types/kyc';
import { Card } from '../../ui/Card';
import { Button } from '../../ui/Button';
import { Badge } from '../../ui/Badge';
import { Input } from '../../ui/Input';
import { AlertBanner } from '../../ui/AlertBanner';
import { UserAvatar } from '../../ui/UserAvatar';
import { TransactionAuthModal, TransactionAuthProof } from '../TransactionAuthModal';
import { ReceiptImageActions } from '../ReceiptImageActions';
import { AnimatedSuccessCheckmark, ConfettiBurst } from '../SuccessCelebration';
import { buildWalletReceiptPayload } from '../../../utils/receiptImageGenerator';
import {
  INTERNAL_P2P_FEE_KOBO,
  TransferOutcomeStatus,
  TransferStep,
  VerifiedRecipient,
  buildTransferIdempotencyKey,
  filterBeneficiaries,
  formatWalletAccountDisplay,
  getRecipientInitials,
  normalizeTransferResultStatus,
  sanitizeNairaInput,
  validateInternalTransferAmount,
} from '../../../utils/walletTransferViewModel';

export interface TransferPrefillIntent {
  recipient: VerifiedRecipient;
  saveBeneficiary?: boolean;
  beneficiaryNickname?: string;
  key: number;
}

export interface InternalTransferFlowProps {
  overview: WalletOverview;
  accountHolderName: string;
  prefillIntent?: TransferPrefillIntent | null;
  onPrefillConsumed?: () => void;
  onTransferComplete: (updatedOverview: WalletOverview, tx: LedgerTransaction) => void;
  onRefreshWallet: () => Promise<void> | void;
  onOpenReceipt: (entry: CustomerStatementEntry) => void;
  onViewStatement: () => void;
  onManageBeneficiaries: () => void;
}

interface TransferResultRecord {
  status: Exclude<TransferOutcomeStatus, 'IDLE' | 'PROCESSING'>;
  message: string;
  reference?: string;
  transactionId?: string;
  amountKobo?: number;
  feeKobo?: number;
  recipientName?: string;
  recipientAccountNumber?: string;
  postedAt?: string;
  idempotentReplay?: boolean;
  receiptEntry?: CustomerStatementEntry | null;
}

const STEP_ORDER: Array<{ id: Exclude<TransferStep, 'result'>; label: string; shortLabel: string }> = [
  { id: 'recipient', label: 'Recipient', shortLabel: '1. Recipient' },
  { id: 'details', label: 'Amount & Details', shortLabel: '2. Amount' },
  { id: 'review', label: 'Review', shortLabel: '3. Review' },
  { id: 'confirm', label: 'Confirm', shortLabel: '4. Confirm' },
];

export const InternalTransferFlow: React.FC<InternalTransferFlowProps> = ({
  overview,
  accountHolderName,
  prefillIntent,
  onPrefillConsumed,
  onTransferComplete,
  onRefreshWallet,
  onOpenReceipt,
  onViewStatement,
  onManageBeneficiaries,
}) => {
  const wallet = overview.wallet;

  const [step, setStep] = useState<TransferStep>('recipient');

  // Step 1: Recipient selection & live lookup
  const [recipientSearch, setRecipientSearch] = useState('');
  const [accountInput, setAccountInput] = useState('');
  const [selectedRecipient, setSelectedRecipient] = useState<VerifiedRecipient | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const lookupCounterRef = useRef(0);

  // Step 2: Amount & details
  const [amountInput, setAmountInput] = useState('');
  const [narration, setNarration] = useState('');
  const [saveBeneficiary, setSaveBeneficiary] = useState(false);
  const [beneficiaryNickname, setBeneficiaryNickname] = useState('');
  const [amountTouched, setAmountTouched] = useState(false);

  // Step 4: Secure confirmation, final auth modal & idempotency
  const [authorizationChecked, setAuthorizationChecked] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => buildTransferIdempotencyKey());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalError, setAuthModalError] = useState<string | null>(null);

  // Step 5: Authoritative result
  const [result, setResult] = useState<TransferResultRecord | null>(null);

  // Handle prefill from Beneficiary Directory ("Send Money" or "Verify & Save Recipient")
  useEffect(() => {
    if (!prefillIntent) return;
    setSelectedRecipient(prefillIntent.recipient);
    setAccountInput(prefillIntent.recipient.accountNumber);
    setLookupError(null);
    setSaveBeneficiary(Boolean(prefillIntent.saveBeneficiary));
    setBeneficiaryNickname(prefillIntent.beneficiaryNickname || '');
    setAuthorizationChecked(false);
    setResult(null);
    setIdempotencyKey(buildTransferIdempotencyKey());
    setStep('details');
    onPrefillConsumed?.();
  }, [prefillIntent, onPrefillConsumed]);

  const savedBeneficiaries = overview.beneficiaries || [];

  const filteredSavedRecipients = useMemo(
    () => filterBeneficiaries(savedBeneficiaries, recipientSearch, 'INTERNAL'),
    [savedBeneficiaries, recipientSearch]
  );

  const existingBeneficiaryMatch = useMemo(() => {
    if (!selectedRecipient) return null;
    return (
      savedBeneficiaries.find((b) => b.accountNumber === selectedRecipient.accountNumber) || null
    );
  }, [savedBeneficiaries, selectedRecipient]);

  const singleTransactionLimitKobo = (overview.kycLimits.singleTransactionLimitNgn || 0) * 100;

  const amountValidation = useMemo(
    () =>
      validateInternalTransferAmount({
        rawAmount: amountInput,
        availableBalanceKobo: overview.availableBalanceKobo,
        singleTransactionLimitKobo,
        dailyOutgoingRemainingKobo: overview.dailyOutgoingRemainingKobo,
        walletStatus: wallet?.status || 'FROZEN',
      }),
    [
      amountInput,
      overview.availableBalanceKobo,
      singleTransactionLimitKobo,
      overview.dailyOutgoingRemainingKobo,
      wallet?.status,
    ]
  );

  const currentStepIndex = useMemo(() => {
    if (step === 'result') return STEP_ORDER.length;
    return STEP_ORDER.findIndex((s) => s.id === step);
  }, [step]);

  const resultCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (step === 'result') {
      resultCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [step]);

  const resetTransferIntent = () => {
    setStep('recipient');
    setRecipientSearch('');
    setAccountInput('');
    setSelectedRecipient(null);
    setLookupError(null);
    setAmountInput('');
    setAmountTouched(false);
    setNarration('');
    setSaveBeneficiary(false);
    setBeneficiaryNickname('');
    setAuthorizationChecked(false);
    setResult(null);
    setIdempotencyKey(buildTransferIdempotencyKey());
  };

  const handleAccountNumberChange = async (rawValue: string) => {
    const digits = rawValue.replace(/\D/g, '').slice(0, 10);
    setAccountInput(digits);
    setLookupError(null);

    // Clear prior lookup selection if user edits digits away from selected recipient
    if (selectedRecipient && selectedRecipient.accountNumber !== digits) {
      setSelectedRecipient(null);
    }

    if (digits.length !== 10) {
      setIsLookingUp(false);
      return;
    }

    // Check if matches user's own wallet immediately for instant feedback
    if (wallet && digits === wallet.accountNumber) {
      setLookupError('You cannot transfer funds to your own Beyond Financials wallet.');
      setSelectedRecipient(null);
      return;
    }

    // Check if matches an existing saved beneficiary, but still verify active status live
    const requestId = ++lookupCounterRef.current;
    setIsLookingUp(true);

    try {
      const res = await apiFetch(`/api/wallet/lookup/${digits}`, {
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = await res.json().catch(() => null);

      if (requestId !== lookupCounterRef.current) return;

      if (!res.ok || !payload?.success) {
        setLookupError(payload?.message || 'Account not found on Beyond Financials.');
        setSelectedRecipient(null);
        return;
      }

      if (!payload.data?.active) {
        setLookupError('This recipient wallet is currently restricted and cannot receive funds.');
        setSelectedRecipient(null);
        return;
      }

      const matchingBen = savedBeneficiaries.find((b) => b.accountNumber === digits);
      setSelectedRecipient({
        accountNumber: payload.data.accountNumber,
        accountName: payload.data.accountName,
        bankName: payload.data.bankName || 'Beyond Financials',
        source: matchingBen ? 'beneficiary' : 'lookup',
        beneficiaryId: matchingBen?.id,
        nickname: matchingBen?.nickname,
        avatarUrl: payload.data.avatarUrl ?? matchingBen?.avatarUrl ?? null,
      });
      setIdempotencyKey(buildTransferIdempotencyKey());
    } catch {
      if (requestId !== lookupCounterRef.current) return;
      setLookupError('Unable to verify recipient account right now. Check your connection and try again.');
      setSelectedRecipient(null);
    } finally {
      if (requestId === lookupCounterRef.current) {
        setIsLookingUp(false);
      }
    }
  };

  const handleSelectSavedBeneficiary = (ben: Beneficiary) => {
    setLookupError(null);
    setAccountInput(ben.accountNumber);
    setSelectedRecipient({
      accountNumber: ben.accountNumber,
      accountName: ben.accountName,
      bankName: ben.bankName || 'Beyond Financials',
      source: 'beneficiary',
      beneficiaryId: ben.id,
      nickname: ben.nickname,
      avatarUrl: ben.avatarUrl ?? null,
    });
    setSaveBeneficiary(false);
    setBeneficiaryNickname('');
    setIdempotencyKey(buildTransferIdempotencyKey());
  };

  const handleProceedToDetails = () => {
    if (!selectedRecipient || wallet?.status !== 'ACTIVE') return;
    setStep('details');
  };

  const handleProceedToReview = (e: React.FormEvent) => {
    e.preventDefault();
    setAmountTouched(true);
    if (!selectedRecipient || !amountValidation.isValid) return;
    // Generate a fresh idempotency key for this confirmed transfer intent
    setIdempotencyKey(buildTransferIdempotencyKey());
    setAuthorizationChecked(false);
    setStep('review');
  };

  const handleProceedToConfirm = () => {
    if (!selectedRecipient || !amountValidation.isValid) return;
    setAuthorizationChecked(false);
    setStep('confirm');
  };

  const handleRequestTransferAuth = () => {
    if (!selectedRecipient || !amountValidation.isValid || !authorizationChecked || isSubmitting) {
      return;
    }
    setAuthModalError(null);
    setAuthModalOpen(true);
  };

  const handleExecuteTransfer = async (proof: TransactionAuthProof) => {
    if (!selectedRecipient || !amountValidation.isValid || !authorizationChecked || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setAuthModalError(null);
    const cleanedNarration = narration.trim() || 'Beyond Financials P2P Transfer';
    const shouldSave = saveBeneficiary && !existingBeneficiaryMatch;
    const cleanedNickname = beneficiaryNickname.trim();

    try {
      const res = await apiFetch('/api/wallet/transfer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          recipientAccountNumber: selectedRecipient.accountNumber,
          amountNgn: amountInput.replace(/,/g, '').trim(),
          narration: cleanedNarration,
          saveBeneficiary: shouldSave,
          ...(shouldSave && cleanedNickname ? { beneficiaryNickname: cleanedNickname } : {}),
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

      const outcome = normalizeTransferResultStatus({
        networkError: false,
        httpOk: res.ok,
        payloadSuccess: Boolean(payload?.success),
      });

      if (outcome === 'SUCCESS' && payload?.data?.transaction && payload?.data?.overview) {
        const tx: LedgerTransaction = payload.data.transaction;
        const updatedOverview: WalletOverview = payload.data.overview;
        const matchingEntry =
          (updatedOverview.recentEntries || []).find((entry) => entry.reference === tx.reference) ||
          null;

        onTransferComplete(updatedOverview, tx);
        setResult({
          status: 'SUCCESS',
          message: payload.message || 'Transfer completed and settled immediately.',
          reference: tx.reference,
          transactionId: tx.id,
          amountKobo: tx.amountKobo,
          feeKobo: tx.feeKobo,
          recipientName: payload.data.recipient?.accountName || selectedRecipient.accountName,
          recipientAccountNumber:
            payload.data.recipient?.accountNumber || selectedRecipient.accountNumber,
          postedAt: tx.postedAt,
          idempotentReplay: Boolean(payload.data.idempotentReplay),
          receiptEntry: matchingEntry,
        });
        setStep('result');
        return;
      }

      // Authoritative backend failure (4xx/5xx)
      setResult({
        status: 'FAILED',
        message:
          payload?.message ||
          `Transfer was declined (HTTP ${res.status}). No funds were debited from your wallet.`,
        amountKobo: amountValidation.amountKobo,
        feeKobo: INTERNAL_P2P_FEE_KOBO,
        recipientName: selectedRecipient.accountName,
        recipientAccountNumber: selectedRecipient.accountNumber,
      });
      setStep('result');
    } catch {
      setAuthModalOpen(false);
      // Network interruption / timeout / abort — NEVER convert into SUCCESS
      setResult({
        status: 'UNCERTAIN',
        message:
          'We lost connection before receiving a final confirmation from the ledger. Please refresh your wallet and check your transaction statement before attempting another transfer.',
        amountKobo: amountValidation.amountKobo,
        feeKobo: INTERNAL_P2P_FEE_KOBO,
        recipientName: selectedRecipient.accountName,
        recipientAccountNumber: selectedRecipient.accountNumber,
      });
      setStep('result');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!wallet) return null;

  const effectiveNarration = narration.trim() || 'Beyond Financials P2P Transfer';

  return (
    <div className="space-y-5">
      {/* Stepper Header (Visible during Steps 1-4) */}
      {step !== 'result' && (
        <nav aria-label="Transfer progress" className="w-full">
          <ol className="grid grid-cols-4 gap-2 sm:gap-3">
            {STEP_ORDER.map((item, idx) => {
              const isCompleted = idx < currentStepIndex;
              const isCurrent = idx === currentStepIndex;
              return (
                <li
                  key={item.id}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 sm:px-3.5 sm:py-2.5 transition-colors ${
                    isCurrent
                      ? 'bg-[#0046AD] text-white border-[#0046AD] shadow-2xs'
                      : isCompleted
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                        : 'bg-white dark:bg-[#0C172B] text-slate-500 dark:text-slate-400 border-slate-200/90 dark:border-slate-800'
                  }`}
                >
                  <span
                    className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                      isCurrent
                        ? 'bg-white/20 text-white'
                        : isCompleted
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {isCompleted ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : idx + 1}
                  </span>
                  <span className="text-[11px] sm:text-xs font-bold truncate hidden sm:inline">
                    {item.label}
                  </span>
                  <span className="text-[10px] font-bold truncate sm:hidden">
                    {item.label.split(' ')[0]}
                  </span>
                </li>
              );
            })}
          </ol>
        </nav>
      )}

      {/* Wallet Restricted Warning */}
      {wallet.status !== 'ACTIVE' && step !== 'result' && (
        <AlertBanner variant="warning" title={`Wallet ${wallet.status}`}>
          Your NGN wallet is currently {wallet.status.toLowerCase()}. Outgoing internal transfers
          are disabled until account restrictions are cleared.
        </AlertBanner>
      )}

      {/* Main Split Layout (Desktop 12-col split; Mobile single-focus card) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Primary Active Step Column */}
        <div className={step === 'result' ? 'lg:col-span-8 lg:col-start-3' : 'lg:col-span-7'}>
          {/* STEP 1: RECIPIENT SELECTION */}
          {step === 'recipient' && (
            <Card padding="lg" className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-lg sm:text-xl font-bold text-[#001B40] dark:text-white">
                    Select Recipient
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                    Send instantly at ₦0.00 fee to any 10-digit Beyond Financials NGN wallet.
                  </p>
                </div>
                <Badge variant="emerald" size="sm">
                  ₦0.00 Fee
                </Badge>
              </div>

              {/* 10-Digit Live Account Lookup */}
              <div className="space-y-3">
                <Input
                  id="bf-transfer-account-lookup"
                  label="Beyond Financials 10-Digit Wallet Account"
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="Enter 10-digit account number (e.g. 9012345678)"
                  value={accountInput}
                  onChange={(e) => handleAccountNumberChange(e.target.value)}
                  error={lookupError || undefined}
                  helperText={
                    !lookupError && !selectedRecipient
                      ? 'We verify the exact account holder name live before you proceed.'
                      : undefined
                  }
                  rightAdornment={
                    isLookingUp ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#0046AD]" />
                    ) : accountInput ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountInput('');
                          setSelectedRecipient(null);
                          setLookupError(null);
                        }}
                        aria-label="Clear account number"
                        className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : undefined
                  }
                />

                {/* Verified Recipient Confirmation Panel */}
                {selectedRecipient && (
                  <div
                    role="status"
                    className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        avatarUrl={selectedRecipient.avatarUrl}
                        initials={getRecipientInitials(selectedRecipient.accountName)}
                        alt={selectedRecipient.accountName}
                        className="w-11 h-11 rounded-xl bg-emerald-600 text-white font-display font-bold text-sm ring-2 ring-emerald-500/20"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                            {selectedRecipient.accountName}
                          </span>
                          <Badge variant="emerald" size="sm">
                            <UserCheck className="w-3 h-3" aria-hidden="true" />
                            Verified
                          </Badge>
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 font-mono mt-0.5">
                          {formatWalletAccountDisplay(selectedRecipient.accountNumber)} &middot;{' '}
                          {selectedRecipient.bankName}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Saved Beneficiaries Search & Quick List */}
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Saved Internal Recipients
                    </h3>
                    <Badge variant="slate" size="sm">
                      {savedBeneficiaries.length}
                    </Badge>
                  </div>
                  <button
                    type="button"
                    onClick={onManageBeneficiaries}
                    className="text-xs font-semibold text-[#0046AD] dark:text-blue-400 hover:underline min-h-[36px] px-1 cursor-pointer"
                  >
                    Manage directory
                  </button>
                </div>

                {savedBeneficiaries.length > 0 ? (
                  <>
                    <div className="relative">
                      <Search
                        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={recipientSearch}
                        onChange={(e) => setRecipientSearch(e.target.value)}
                        placeholder="Search saved recipients by name, nickname, or account..."
                        aria-label="Search saved recipients"
                        className="w-full min-h-[44px] pl-10 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#081020] text-sm text-[#001B40] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                      />
                      {recipientSearch && (
                        <button
                          type="button"
                          onClick={() => setRecipientSearch('')}
                          aria-label="Clear recipient search"
                          className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {filteredSavedRecipients.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-5 text-center space-y-1.5">
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          No saved recipients match &ldquo;{recipientSearch}&rdquo;.
                        </p>
                        <button
                          type="button"
                          onClick={() => setRecipientSearch('')}
                          className="text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          Clear search
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                        {filteredSavedRecipients.map((ben) => {
                          const isSelected = selectedRecipient?.accountNumber === ben.accountNumber;
                          return (
                            <button
                              key={ben.id}
                              type="button"
                              onClick={() => handleSelectSavedBeneficiary(ben)}
                              aria-pressed={isSelected}
                              className={`w-full min-h-[60px] text-left rounded-xl border p-3 flex items-center justify-between gap-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
                                isSelected
                                  ? 'border-[#0046AD] bg-blue-50/70 dark:bg-blue-950/35 ring-1 ring-[#0046AD]/30'
                                  : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#081020]/70 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <UserAvatar
                                  avatarUrl={ben.avatarUrl}
                                  initials={getRecipientInitials(ben.accountName)}
                                  alt={ben.accountName}
                                  className={`w-10 h-10 rounded-xl font-display font-bold text-xs ${
                                    isSelected
                                      ? 'bg-[#0046AD] text-white'
                                      : 'bg-[#001B40]/10 dark:bg-slate-800 text-[#001B40] dark:text-blue-300'
                                  }`}
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                                      {ben.nickname}
                                    </span>
                                    {ben.nickname.toLowerCase() !== ben.accountName.toLowerCase() && (
                                      <span className="text-xs text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
                                        ({ben.accountName})
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono flex items-center gap-2 mt-0.5">
                                    <span>{formatWalletAccountDisplay(ben.accountNumber)}</span>
                                    <span>&middot;</span>
                                    <span className="font-sans text-[11px]">Internal Wallet</span>
                                  </div>
                                </div>
                              </div>

                              <div
                                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border ${
                                  isSelected
                                    ? 'bg-[#0046AD] border-[#0046AD] text-white'
                                    : 'border-slate-300 dark:border-slate-700 text-transparent'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#081020]/50 p-4 flex items-start gap-3">
                    <Users
                      className="w-5 h-5 text-slate-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      No saved recipients yet. Enter any 10-digit Beyond Financials account above
                      and choose <strong className="text-[#001B40] dark:text-white">Save as beneficiary</strong>{' '}
                      on the next step to build your directory.
                    </div>
                  </div>
                )}
              </div>

              {/* Mobile Compact Available Balance Strip */}
              <div className="lg:hidden rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">Available Balance</span>
                <span className="font-mono font-bold text-[#001B40] dark:text-white tabular-nums">
                  {formatKoboToNgn(overview.availableBalanceKobo)}
                </span>
              </div>

              <div className="pt-2 flex justify-end">
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  fullWidth
                  className="sm:w-auto"
                  disabled={!selectedRecipient || wallet.status !== 'ACTIVE' || isLookingUp}
                  onClick={handleProceedToDetails}
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                >
                  Continue to Amount
                </Button>
              </div>
            </Card>
          )}

          {/* STEP 2: AMOUNT & TRANSFER DETAILS */}
          {step === 'details' && selectedRecipient && (
            <Card padding="lg">
              <form onSubmit={handleProceedToReview} className="space-y-6">
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-[#001B40] dark:text-white">
                      Amount &amp; Transfer Details
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                      Enter the Naira amount and an optional reference note for your statement.
                    </p>
                  </div>
                  <Badge variant="blue" size="sm">
                    Step 2 of 4
                  </Badge>
                </div>

                {/* Selected Recipient Pill Bar */}
                <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020] p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      avatarUrl={selectedRecipient.avatarUrl}
                      initials={getRecipientInitials(selectedRecipient.accountName)}
                      alt={selectedRecipient.accountName}
                      className="w-10 h-10 rounded-xl bg-[#001B40] dark:bg-[#0046AD] text-white font-display font-bold text-xs"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                        {selectedRecipient.accountName}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {formatWalletAccountDisplay(selectedRecipient.accountNumber)} &middot;{' '}
                        {selectedRecipient.bankName}
                      </div>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setStep('recipient')}
                  >
                    Change
                  </Button>
                </div>

                {/* Prominent NGN Amount Input */}
                <div className="space-y-2">
                  <label
                    htmlFor="bf-transfer-amount"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                  >
                    Transfer Amount (NGN)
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
                      id="bf-transfer-amount"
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

                {/* Authoritative Fee & Total Debit Breakdown */}
                <div className="rounded-xl bg-slate-50/80 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">
                      Internal Transfer Fee
                    </span>
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {formatKoboToNgn(INTERNAL_P2P_FEE_KOBO)} (Instant P2P)
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <span className="font-bold text-[#001B40] dark:text-white">Total Debit</span>
                    <span className="font-mono text-sm font-black tabular-nums text-[#001B40] dark:text-white">
                      {formatKoboToNgn(amountValidation.totalDebitKobo)}
                    </span>
                  </div>
                </div>

                {/* Narration / Reference */}
                <Input
                  id="bf-transfer-narration"
                  label="Narration / Note (Optional)"
                  type="text"
                  maxLength={140}
                  placeholder="e.g. Invoice settlement, rent split, family upkeep"
                  value={narration}
                  onChange={(e) => setNarration(e.target.value)}
                  helperText={`${narration.length}/140 characters — defaults to "Beyond Financials P2P Transfer" if left blank.`}
                />

                {/* Save Beneficiary Toggle + Optional Nickname */}
                {existingBeneficiaryMatch ? (
                  <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#081020]/60 px-4 py-3 flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                    <UserCheck
                      className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Already saved in your beneficiary directory as{' '}
                      <strong className="text-[#001B40] dark:text-white">
                        {existingBeneficiaryMatch.nickname}
                      </strong>
                      .
                    </span>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5">
                    <label className="flex items-center gap-3 min-h-[36px] text-sm text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={saveBeneficiary}
                        onChange={(e) => setSaveBeneficiary(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#0046AD] focus:ring-[#0046AD]"
                      />
                      <span className="font-medium">
                        Save recipient to my beneficiary directory
                      </span>
                    </label>

                    {saveBeneficiary && (
                      <Input
                        id="bf-beneficiary-nickname"
                        label="Custom Nickname (Optional)"
                        type="text"
                        maxLength={60}
                        placeholder={selectedRecipient.accountName}
                        value={beneficiaryNickname}
                        onChange={(e) => setBeneficiaryNickname(e.target.value)}
                        helperText="Leave blank to use the verified account holder name."
                      />
                    )}
                  </div>
                )}

                {/* Navigation Controls */}
                <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => setStep('recipient')}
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
                    Review Transfer
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* STEP 3: TRANSFER REVIEW */}
          {step === 'review' && selectedRecipient && (
            <Card padding="lg" className="space-y-6">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-lg sm:text-xl font-bold text-[#001B40] dark:text-white">
                    Review Transfer Details
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                    Verify the recipient and amount carefully before continuing to confirmation.
                  </p>
                </div>
                <Badge variant="amber" size="sm">
                  Not Yet Submitted
                </Badge>
              </div>

              <AlertBanner variant="info" title="No funds have been debited yet">
                This transfer has not been submitted to the ledger. Review every detail below and
                select <strong>Continue to Confirm</strong> when ready.
              </AlertBanner>

              {/* Amount Highlight Box */}
              <div className="rounded-2xl bg-slate-50 dark:bg-[#081020] border border-slate-200/90 dark:border-slate-800 p-5 text-center space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Total Debit Amount
                </div>
                <div className="text-3xl sm:text-4xl font-black font-mono tabular-nums text-[#001B40] dark:text-white tracking-tight">
                  {formatKoboToNgn(amountValidation.totalDebitKobo)}
                </div>
                <div className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                  Includes {formatKoboToNgn(INTERNAL_P2P_FEE_KOBO)} fee &middot; Instant Internal
                  Settlement
                </div>
              </div>

              {/* Complete Pre-Submission Summary */}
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

                <div className="py-3 flex items-start justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Recipient</dt>
                  <dd className="text-right min-w-0">
                    <div className="font-bold text-[#001B40] dark:text-white">
                      {selectedRecipient.accountName}
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {formatWalletAccountDisplay(selectedRecipient.accountNumber)} &middot;{' '}
                      {selectedRecipient.bankName}
                    </div>
                  </dd>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Transaction Type</dt>
                  <dd className="font-semibold text-[#001B40] dark:text-white">
                    Internal P2P Transfer
                  </dd>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Transfer Amount</dt>
                  <dd className="font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                    {formatKoboToNgn(amountValidation.amountKobo)}
                  </dd>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Service Fee</dt>
                  <dd className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatKoboToNgn(INTERNAL_P2P_FEE_KOBO)}
                  </dd>
                </div>

                <div className="py-3 flex items-start justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Narration</dt>
                  <dd className="font-medium text-[#001B40] dark:text-slate-200 text-right break-words max-w-[260px]">
                    {effectiveNarration}
                  </dd>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Beneficiary Directory</dt>
                  <dd className="font-semibold text-[#001B40] dark:text-white text-right">
                    {existingBeneficiaryMatch
                      ? `Already saved (${existingBeneficiaryMatch.nickname})`
                      : saveBeneficiary
                        ? `Save as "${beneficiaryNickname.trim() || selectedRecipient.accountName}"`
                        : 'Do not save'}
                  </dd>
                </div>
              </dl>

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={() => setStep('details')}
                  leftIcon={<ArrowLeft className="w-4 h-4" />}
                  className="w-full sm:w-auto"
                >
                  Edit Details
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  onClick={handleProceedToConfirm}
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                  className="w-full sm:w-auto"
                >
                  Continue to Confirm
                </Button>
              </div>
            </Card>
          )}

          {/* STEP 4: SECURE CONFIRMATION */}
          {step === 'confirm' && selectedRecipient && (
            <Card padding="lg" className="space-y-6">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#001B40] text-[#FBBF24] flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-[#001B40] dark:text-white">
                      Confirm &amp; Authorize Transfer
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                      Final authorization before immediate ledger settlement.
                    </p>
                  </div>
                </div>
                <Badge variant="blue" size="sm">
                  Step 4 of 4
                </Badge>
              </div>

              {/* High-Contrast Final Debit Recap */}
              <div className="rounded-2xl bg-[#001B40] text-white p-5 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs uppercase tracking-wider font-bold text-blue-200">
                    Total Debit
                  </span>
                  <span className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-[#FBBF24]">
                    {formatKoboToNgn(amountValidation.totalDebitKobo)}
                  </span>
                </div>
                <div className="pt-3 border-t border-white/15 flex items-center justify-between gap-4 text-xs">
                  <span className="text-blue-200">Recipient</span>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="text-right min-w-0">
                      <div className="font-bold text-white truncate">
                        {selectedRecipient.accountName}
                      </div>
                      <div className="font-mono text-blue-200">
                        {formatWalletAccountDisplay(selectedRecipient.accountNumber)} &middot; Beyond
                        Financials
                      </div>
                    </div>
                    <UserAvatar
                      avatarUrl={selectedRecipient.avatarUrl}
                      initials={getRecipientInitials(selectedRecipient.accountName)}
                      alt={selectedRecipient.accountName}
                      className="w-9 h-9 rounded-lg bg-white/15 text-white font-display font-bold text-xs ring-1 ring-white/25"
                    />
                  </div>
                </div>
              </div>

              {/* Explicit Customer Authorization Checkbox */}
              <label
                className={`flex items-start gap-3 p-4 rounded-xl border transition-colors cursor-pointer select-none ${
                  authorizationChecked
                    ? 'border-[#0046AD] bg-blue-50/70 dark:bg-blue-950/35'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081020]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={authorizationChecked}
                  onChange={(e) => setAuthorizationChecked(e.target.checked)}
                  disabled={isSubmitting}
                  className="mt-0.5 w-5 h-5 rounded border-slate-300 dark:border-slate-600 text-[#0046AD] focus:ring-[#0046AD] shrink-0"
                />
                <span className="text-sm text-[#001B40] dark:text-slate-100 leading-relaxed">
                  I confirm that{' '}
                  <strong>{selectedRecipient.accountName}</strong> ({selectedRecipient.accountNumber})
                  is the intended recipient and I authorize Beyond Financials to debit{' '}
                  <strong className="font-mono">
                    {formatKoboToNgn(amountValidation.totalDebitKobo)}
                  </strong>{' '}
                  immediately from my NGN wallet.
                </span>
              </label>

              {/* Honest Session & Idempotency Protection Notice */}
              <div className="rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-3.5 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
                <Lock className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="leading-relaxed">
                  Protected by your authenticated session and a single-use idempotency reference so
                  retrying this request will never double-debit your wallet. Internal transfers
                  settle immediately on the ACID ledger.
                </p>
              </div>

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  disabled={isSubmitting}
                  onClick={() => setStep('review')}
                  leftIcon={<ArrowLeft className="w-4 h-4" />}
                  className="w-full sm:w-auto"
                >
                  Back to Review
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  isLoading={isSubmitting}
                  disabled={!authorizationChecked || isSubmitting}
                  onClick={handleRequestTransferAuth}
                  leftIcon={<Send className="w-4 h-4" />}
                  className="w-full sm:w-auto"
                >
                  {isSubmitting
                    ? 'Settling Transfer...'
                    : `Authorize & Send ${formatKoboToNgn(amountValidation.totalDebitKobo)}`}
                </Button>
              </div>
            </Card>
          )}

          {/* Final Step Biometric / 6-Digit Passcode Authorization Modal */}
          {selectedRecipient && (
            <TransactionAuthModal
              isOpen={authModalOpen}
              onClose={() => {
                if (!isSubmitting) {
                  setAuthModalOpen(false);
                  setAuthModalError(null);
                }
              }}
              title="Authorize Internal Transfer"
              recipientName={selectedRecipient.accountName}
              recipientDetail={`${formatWalletAccountDisplay(selectedRecipient.accountNumber)} · Beyond Financials`}
              amountFormatted={formatKoboToNgn(amountValidation.totalDebitKobo)}
              isSubmitting={isSubmitting}
              serverError={authModalError}
              onClearServerError={() => setAuthModalError(null)}
              onAuthorized={handleExecuteTransfer}
            />
          )}

          {/* STEP 5: AUTHORITATIVE RESULT */}
          {step === 'result' && result && (
            <div ref={resultCardRef} className="scroll-mt-20">
            <Card padding="lg" className="space-y-6">
              {/* Result Hero */}
              <div className="text-center space-y-3 py-2">
                {result.status === 'SUCCESS' && (
                  <>
                    <ConfettiBurst key={result.reference || result.transactionId || 'p2p-success'} active />
                    <AnimatedSuccessCheckmark size="lg" className="mb-1" />
                    <Badge variant="emerald" size="md">
                      Transfer Settled
                    </Badge>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#001B40] dark:text-white">
                      {typeof result.amountKobo === 'number'
                        ? formatKoboToNgn(result.amountKobo)
                        : 'Transfer Successful'}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                      {result.message}
                    </p>
                  </>
                )}

                {result.status === 'FAILED' && (
                  <>
                    <div className="w-16 h-16 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                      <XCircle className="w-9 h-9" aria-hidden="true" />
                    </div>
                    <Badge variant="rose" size="md" dot>
                      Transfer Declined
                    </Badge>
                    <h2 className="font-display text-2xl font-bold text-[#001B40] dark:text-white">
                      Transfer Could Not Be Completed
                    </h2>
                    <p className="text-sm text-rose-700 dark:text-rose-300 max-w-md mx-auto">
                      {result.message}
                    </p>
                  </>
                )}

                {result.status === 'UNCERTAIN' && (
                  <>
                    <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                      <HelpCircle className="w-9 h-9" aria-hidden="true" />
                    </div>
                    <Badge variant="amber" size="md" dot>
                      Status Unconfirmed
                    </Badge>
                    <h2 className="font-display text-2xl font-bold text-[#001B40] dark:text-white">
                      Unable to Confirm Transfer Outcome
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
                      {result.message}
                    </p>
                  </>
                )}
              </div>

              {result.status === 'UNCERTAIN' && (
                <AlertBanner variant="warning" title="Verify before retrying">
                  Because the network connection was interrupted before we received a response,
                  please refresh your wallet statement first to confirm whether the ledger posted
                  this transfer.
                </AlertBanner>
              )}

              {result.idempotentReplay && (
                <AlertBanner variant="info" title="Duplicate submission prevented">
                  This request matched your earlier transfer reference and returned the original
                  settled transaction without debiting your account again.
                </AlertBanner>
              )}

              {/* Authoritative Summary Box */}
              <dl className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020] px-4 py-1 divide-y divide-slate-200/70 dark:divide-slate-800 text-xs sm:text-sm">
                {result.reference && (
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Reference</dt>
                    <dd className="font-mono font-bold text-[#001B40] dark:text-white">
                      {result.reference}
                    </dd>
                  </div>
                )}
                {result.recipientName && (
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Recipient</dt>
                    <dd className="text-right">
                      <div className="font-semibold text-[#001B40] dark:text-white">
                        {result.recipientName}
                      </div>
                      {result.recipientAccountNumber && (
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {formatWalletAccountDisplay(result.recipientAccountNumber)}
                        </div>
                      )}
                    </dd>
                  </div>
                )}
                {typeof result.amountKobo === 'number' && (
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Amount</dt>
                    <dd className="font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                      {formatKoboToNgn(result.amountKobo)}
                    </dd>
                  </div>
                )}
                {typeof result.feeKobo === 'number' && (
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Fee</dt>
                    <dd className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatKoboToNgn(result.feeKobo)}
                    </dd>
                  </div>
                )}
                {result.postedAt && (
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Settled At</dt>
                    <dd className="font-medium text-slate-700 dark:text-slate-300">
                      {new Date(result.postedAt).toLocaleString()}
                    </dd>
                  </div>
                )}
              </dl>

              {/* Instant Receipt Image Share & Download */}
              {result.status === 'SUCCESS' && result.receiptEntry && (
                <div className="pt-1">
                  <ReceiptImageActions
                    payload={buildWalletReceiptPayload({
                      entry: result.receiptEntry,
                      accountNumber: wallet.accountNumber,
                      accountHolderName,
                    })}
                    layout="grid"
                    shareLabel="Share Receipt Image"
                    downloadLabel="Download Image"
                  />
                </div>
              )}

              {/* Result Action Controls */}
              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-2.5 pt-2">
                {result.status === 'SUCCESS' && result.receiptEntry && (
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => onOpenReceipt(result.receiptEntry!)}
                    leftIcon={<ReceiptText className="w-4 h-4" />}
                  >
                    View Receipt
                  </Button>
                )}

                {result.status === 'FAILED' && (
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={() => setStep('details')}
                    leftIcon={<ArrowLeft className="w-4 h-4" />}
                  >
                    Edit Transfer Details
                  </Button>
                )}

                {result.status === 'UNCERTAIN' && (
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={async () => {
                      await onRefreshWallet();
                      onViewStatement();
                    }}
                    leftIcon={<RefreshCw className="w-4 h-4" />}
                  >
                    Refresh &amp; Check Statement
                  </Button>
                )}

                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={resetTransferIntent}
                  leftIcon={<Send className="w-4 h-4" />}
                >
                  Make Another Transfer
                </Button>

                <Button type="button" variant="ghost" size="md" onClick={onViewStatement}>
                  View Statement
                </Button>
              </div>
            </Card>
            </div>
          )}
        </div>

        {/* Desktop Right Context Sidebar: Source Wallet & Live Transfer Summary */}
        {step !== 'result' && (
          <aside className="hidden lg:block lg:col-span-5 space-y-4 sticky top-24">
            {/* Source Wallet Summary Card */}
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

            {/* Live Selected Recipient & Amount Summary Panel */}
            <Card padding="md" className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Transfer Summary
              </h3>

              {selectedRecipient ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800">
                    <div className="w-10 h-10 rounded-xl bg-[#001B40] dark:bg-[#0046AD] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                      {getRecipientInitials(selectedRecipient.accountName)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                        {selectedRecipient.accountName}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {formatWalletAccountDisplay(selectedRecipient.accountNumber)}
                      </div>
                      <div className="inline-flex items-center gap-1 text-[11px] text-[#0046AD] dark:text-blue-400 font-semibold mt-0.5">
                        <Building2 className="w-3 h-3" aria-hidden="true" />
                        <span>{selectedRecipient.bankName}</span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs pt-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Amount</span>
                      <span className="font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                        {amountValidation.amountKobo > 0
                          ? formatKoboToNgn(amountValidation.amountKobo)
                          : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Fee</span>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {formatKoboToNgn(INTERNAL_P2P_FEE_KOBO)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-sm">
                      <span className="font-bold text-[#001B40] dark:text-white">Total Debit</span>
                      <span className="font-mono font-black tabular-nums text-[#001B40] dark:text-white">
                        {amountValidation.totalDebitKobo > 0
                          ? formatKoboToNgn(amountValidation.totalDebitKobo)
                          : '₦0.00'}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Select a saved recipient or enter a verified 10-digit Beyond Financials wallet
                  account number to preview your transfer breakdown here.
                </div>
              )}

              {wallet.status !== 'ACTIVE' && (
                <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Wallet transfers are locked while wallet status is {wallet.status}.</span>
                </div>
              )}
            </Card>
          </aside>
        )}
      </div>
    </div>
  );
};
