/**
 * Beyond Financials - Guided Utility Bill Payment Wizard (Phase 5)
 *
 * 4-Step Guided Flow:
 *   1. Service & Provider  — Choose supported category + provider (filtered cleanly)
 *   2. Details & Amount    — Customer-provided identifier + fixed plan or integer-kobo amount
 *   3. Review & Authorize  — Upfront principal + fee + balance-after-debit + explicit simulation
 *                            disclosure + customer authorization checkbox
 *   4. Outcome             — Distinct SUCCESS | FAILED | UNCERTAIN states (no auto-retry)
 *
 * Financial & Security Controls:
 * - Preserves form inputs when stepping back/forward.
 * - Uses exact integer kobo (`amountKobo`) in POST /api/bills/pay (no float multiplication).
 * - Attaches a single-use `Idempotency-Key` per payment intent, disabled during submission.
 * - Never claims customer identifiers are live-verified against external utility directories.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  HelpCircle,
  Lock,
  ReceiptText,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tv,
  Wifi,
  Zap,
} from 'lucide-react';
import { Card } from '../../ui/Card';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { AlertBanner } from '../../ui/AlertBanner';
import { ReceiptImageActions } from '../ReceiptImageActions';
import { AnimatedSuccessCheckmark, ConfettiBurst } from '../SuccessCelebration';
import { buildBillReceiptPayload } from '../../../utils/receiptImageGenerator';
import { apiFetch } from '../../../utils/apiSession';
import { formatKoboToNgn } from '../../../types/ledger';
import {
  BillCategory,
  BillPaymentRecord,
  BillerDefinition,
  BillerPlanDefinition,
  CustomerBillsOverview,
  SavedBillerRecord,
  formatBillCategoryLabel,
} from '../../../types/bills';
import { sanitizeNairaInput } from '../../../utils/walletTransferViewModel';
import {
  BILL_FULFILLMENT_DISCLOSURE,
  BillPaymentOutcomeStatus,
  BillPaymentStep,
  QUICK_AMOUNT_PRESETS_NGN,
  SUPPORTED_BILL_CATEGORIES,
  buildBillIdempotencyKey,
  filterCatalogBillers,
  maskCustomerIdentifier,
  normalizeBillPaymentOutcome,
  validateBillPaymentAmount,
  validateCustomerIdentifier,
  validateSavedBillerNickname,
} from '../../../utils/billsViewModel';

export interface BillPrefillRequest {
  nonce: number;
  saved: SavedBillerRecord;
}

export interface BillPaymentFlowProps {
  overview: CustomerBillsOverview;
  prefillRequest: BillPrefillRequest | null;
  onPaymentCompleted: (bill: BillPaymentRecord) => Promise<void> | void;
  onOpenReceipt: (bill: BillPaymentRecord) => void;
  onRefreshOverview: () => Promise<void> | void;
  onSelectionSnapshotChange?: (snapshot: BillSelectionSnapshot) => void;
}

export interface BillSelectionSnapshot {
  category: BillCategory;
  biller: BillerDefinition | null;
  plan: BillerPlanDefinition | null;
  customerIdentifier: string;
  amountKobo: number;
  feeKobo: number;
  totalDebitKobo: number;
  balanceAfterDebitKobo: number;
  estimatedKwh: string | null;
  step: BillPaymentStep;
}

const STEPS: ReadonlyArray<{ id: BillPaymentStep; number: number; label: string }> = [
  { id: 'service', number: 1, label: 'Service' },
  { id: 'details', number: 2, label: 'Details' },
  { id: 'review', number: 3, label: 'Review' },
  { id: 'outcome', number: 4, label: 'Status' },
];

function getCategoryIcon(category: BillCategory): React.ReactNode {
  switch (category) {
    case 'AIRTIME':
      return <Smartphone className="w-4 h-4" />;
    case 'DATA':
      return <Wifi className="w-4 h-4" />;
    case 'ELECTRICITY':
      return <Zap className="w-4 h-4" />;
    case 'CABLE_TV':
      return <Tv className="w-4 h-4" />;
  }
}

export const BillPaymentFlow: React.FC<BillPaymentFlowProps> = ({
  overview,
  prefillRequest,
  onPaymentCompleted,
  onOpenReceipt,
  onRefreshOverview,
  onSelectionSnapshotChange,
}) => {
  const [step, setStep] = useState<BillPaymentStep>('service');
  const [activeCategory, setActiveCategory] = useState<BillCategory>('AIRTIME');
  const [providerSearch, setProviderSearch] = useState('');
  const [selectedBillerCode, setSelectedBillerCode] = useState<string>('');
  const [selectedPlanCode, setSelectedPlanCode] = useState<string>('');
  const [customerIdentifier, setCustomerIdentifier] = useState('');
  const [rawAmountNgn, setRawAmountNgn] = useState('');
  const [saveBillerChecked, setSaveBillerChecked] = useState(false);
  const [saveNickname, setSaveNickname] = useState('');
  const [authorizedDebit, setAuthorizedDebit] = useState(false);

  // Submission & Idempotency State
  const [outcomeStatus, setOutcomeStatus] = useState<BillPaymentOutcomeStatus>('IDLE');
  const [outcomeBill, setOutcomeBill] = useState<BillPaymentRecord | null>(null);
  const [outcomeIsReplay, setOutcomeIsReplay] = useState(false);
  const [outcomeError, setOutcomeError] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);

  const idempotencyKeyRef = useRef<string>(buildBillIdempotencyKey());
  const inFlightRef = useRef(false);

  // Filtered providers in the active category
  const providersInCategory = useMemo(
    () => filterCatalogBillers(overview.catalog, activeCategory, providerSearch),
    [overview.catalog, activeCategory, providerSearch]
  );

  const allProvidersInCategory = useMemo(
    () => overview.catalog.filter((b) => b.category === activeCategory),
    [overview.catalog, activeCategory]
  );

  const selectedBiller: BillerDefinition | null = useMemo(() => {
    const exact = overview.catalog.find(
      (b) => b.code === selectedBillerCode && b.category === activeCategory
    );
    return exact ?? allProvidersInCategory[0] ?? null;
  }, [overview.catalog, selectedBillerCode, activeCategory, allProvidersInCategory]);

  // Ensure a valid default biller & plan whenever category/catalog updates
  useEffect(() => {
    if (!selectedBiller) return;
    if (selectedBillerCode !== selectedBiller.code) {
      setSelectedBillerCode(selectedBiller.code);
    }
    if (selectedBiller.hasFixedPlans) {
      const hasCurrent = selectedBiller.plans?.some((p) => p.code === selectedPlanCode);
      if (!hasCurrent) {
        setSelectedPlanCode(selectedBiller.plans?.[0]?.code ?? '');
      }
    } else if (selectedPlanCode) {
      setSelectedPlanCode('');
    }
  }, [selectedBiller, selectedBillerCode, selectedPlanCode]);

  // Apply external prefill from Saved Billers panel
  useEffect(() => {
    if (!prefillRequest) return;
    const { saved } = prefillRequest;
    setActiveCategory(saved.category);
    setSelectedBillerCode(saved.billerCode);
    const matchingBiller = overview.catalog.find((b) => b.code === saved.billerCode);
    setSelectedPlanCode(matchingBiller?.plans?.[0]?.code ?? '');
    setCustomerIdentifier(saved.customerIdentifier);
    setSaveBillerChecked(false);
    setSaveNickname('');
    setAuthorizedDebit(false);
    setStepError(null);
    setOutcomeStatus('IDLE');
    setOutcomeBill(null);
    setOutcomeError(null);
    idempotencyKeyRef.current = buildBillIdempotencyKey();
    setStep('details');
  }, [prefillRequest, overview.catalog]);

  const selectedPlan: BillerPlanDefinition | null = useMemo(() => {
    if (!selectedBiller?.hasFixedPlans) return null;
    return (
      selectedBiller.plans?.find((p) => p.code === selectedPlanCode) ??
      selectedBiller.plans?.[0] ??
      null
    );
  }, [selectedBiller, selectedPlanCode]);

  const identifierValidation = useMemo(() => {
    if (!selectedBiller) {
      return { isValid: false, normalized: '', errorMessage: 'Select a provider.' };
    }
    return validateCustomerIdentifier(selectedBiller, customerIdentifier);
  }, [selectedBiller, customerIdentifier]);

  const amountValidation = useMemo(
    () =>
      validateBillPaymentAmount({
        biller: selectedBiller,
        selectedPlan,
        rawAmountNgn,
        hasActiveWallet: overview.hasActiveWallet,
        walletBalanceKobo: overview.walletBalanceKobo,
        dailyOutgoingRemainingKobo: overview.dailyOutgoingRemainingKobo,
      }),
    [
      selectedBiller,
      selectedPlan,
      rawAmountNgn,
      overview.hasActiveWallet,
      overview.walletBalanceKobo,
      overview.dailyOutgoingRemainingKobo,
    ]
  );

  const savedBillersForCategory = useMemo(
    () => overview.savedBillers.filter((s) => s.category === activeCategory),
    [overview.savedBillers, activeCategory]
  );

  // Publish live settlement summary snapshot to parent sidebar card
  useEffect(() => {
    if (!onSelectionSnapshotChange) return;
    onSelectionSnapshotChange({
      category: activeCategory,
      biller: selectedBiller,
      plan: selectedPlan,
      customerIdentifier: identifierValidation.normalized || customerIdentifier.trim(),
      amountKobo: amountValidation.amountKobo,
      feeKobo: amountValidation.feeKobo,
      totalDebitKobo: amountValidation.totalDebitKobo,
      balanceAfterDebitKobo: amountValidation.balanceAfterDebitKobo,
      estimatedKwh: amountValidation.estimatedKwh,
      step,
    });
  }, [
    onSelectionSnapshotChange,
    activeCategory,
    selectedBiller,
    selectedPlan,
    identifierValidation.normalized,
    customerIdentifier,
    amountValidation.amountKobo,
    amountValidation.feeKobo,
    amountValidation.totalDebitKobo,
    amountValidation.balanceAfterDebitKobo,
    amountValidation.estimatedKwh,
    step,
  ]);

  const handleSelectCategory = (cat: BillCategory) => {
    if (cat === activeCategory) return;
    setActiveCategory(cat);
    setProviderSearch('');
    const first = overview.catalog.find((b) => b.category === cat);
    setSelectedBillerCode(first?.code ?? '');
    setSelectedPlanCode(first?.plans?.[0]?.code ?? '');
    setStepError(null);
  };

  const handleSelectProvider = (biller: BillerDefinition) => {
    setSelectedBillerCode(biller.code);
    setSelectedPlanCode(biller.plans?.[0]?.code ?? '');
    setStepError(null);
  };

  const handleProceedToDetails = () => {
    if (!selectedBiller) {
      setStepError('Select a utility provider before continuing.');
      return;
    }
    setStepError(null);
    setStep('details');
  };

  const handleProceedToReview = (e: React.FormEvent) => {
    e.preventDefault();
    setStepError(null);

    if (!identifierValidation.isValid) {
      setStepError(identifierValidation.errorMessage);
      return;
    }
    if (!amountValidation.isValid) {
      setStepError(amountValidation.errorMessage);
      return;
    }
    if (saveBillerChecked) {
      const nickCheck = validateSavedBillerNickname(saveNickname);
      if (!nickCheck.isValid) {
        setStepError(nickCheck.errorMessage);
        return;
      }
    }

    // Bind a fresh idempotency key for this reviewed payment intent
    idempotencyKeyRef.current = buildBillIdempotencyKey();
    setAuthorizedDebit(false);
    setStep('review');
  };

  const handleAuthorizeAndSubmit = async () => {
    if (inFlightRef.current || !selectedBiller || !authorizedDebit) return;
    if (!identifierValidation.isValid || !amountValidation.isValid) {
      setStepError(identifierValidation.errorMessage || amountValidation.errorMessage);
      return;
    }

    inFlightRef.current = true;
    setOutcomeStatus('PROCESSING');
    setOutcomeError(null);
    setStepError(null);

    const requestBody: Record<string, unknown> = {
      billerCode: selectedBiller.code,
      customerIdentifier: identifierValidation.normalized,
    };

    if (selectedBiller.hasFixedPlans && selectedPlan) {
      requestBody.planCode = selectedPlan.code;
    } else {
      // Exact integer kobo — zero floating-point conversion
      requestBody.amountKobo = amountValidation.amountKobo;
    }

    if (saveBillerChecked && saveNickname.trim().length >= 2) {
      requestBody.saveAsNickname = saveNickname.trim();
    }

    try {
      const res = await apiFetch('/api/bills/pay', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKeyRef.current,
        },
        body: JSON.stringify(requestBody),
      });

      let payload: any = null;
      try {
        payload = await res.json();
      } catch {
        // Unparseable JSON after HTTP response → treat as UNCERTAIN so user verifies history
        setOutcomeStatus('UNCERTAIN');
        setOutcomeError(
          'Received an unreadable response from the payment server. Check your Recent Utility Payments before attempting again.'
        );
        setStep('outcome');
        return;
      }

      const normalized = normalizeBillPaymentOutcome({
        httpOk: res.ok,
        payloadSuccess: Boolean(payload?.success && payload?.data?.bill),
      });

      if (normalized === 'SUCCESS') {
        const bill: BillPaymentRecord = payload.data.bill;
        setOutcomeBill(bill);
        setOutcomeIsReplay(Boolean(payload.data.idempotentReplay));
        setOutcomeStatus('SUCCESS');
        setStep('outcome');
        await onPaymentCompleted(bill);
      } else {
        setOutcomeStatus('FAILED');
        setOutcomeError(
          payload?.message ||
            'Utility payment could not be completed. No wallet debit was confirmed.'
        );
        setStep('outcome');
      }
    } catch {
      // Network error / timeout / aborted request → NEVER convert to SUCCESS; DO NOT auto-retry
      setOutcomeStatus('UNCERTAIN');
      setOutcomeError(
        'Connection interrupted before receiving final server confirmation. Do not pay again until you refresh your payment history to verify whether the debit posted.'
      );
      setStep('outcome');
    } finally {
      inFlightRef.current = false;
    }
  };

  const handleEditAndRetry = () => {
    idempotencyKeyRef.current = buildBillIdempotencyKey();
    setAuthorizedDebit(false);
    setOutcomeStatus('IDLE');
    setOutcomeError(null);
    setStep('details');
  };

  const handleStartNewPayment = () => {
    idempotencyKeyRef.current = buildBillIdempotencyKey();
    setCustomerIdentifier('');
    setRawAmountNgn('');
    setSaveBillerChecked(false);
    setSaveNickname('');
    setAuthorizedDebit(false);
    setStepError(null);
    setOutcomeStatus('IDLE');
    setOutcomeBill(null);
    setOutcomeError(null);
    setOutcomeIsReplay(false);
    setStep('service');
  };

  const handleCopyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopiedToken(true);
      window.setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      // Ignore clipboard error in restricted frame
    }
  };

  const activeStepIndex = STEPS.findIndex((s) => s.id === step);

  return (
    <Card padding="lg" className="min-w-0">
      {/* Guided Step Indicator */}
      <div className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-lg font-display font-bold text-[#001B40] dark:text-white tracking-tight">
              Pay a Utility Bill
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Review all customer-provided details and total debit before authorizing settlement.
            </p>
          </div>
          <Badge variant="info" size="sm">
            Step {activeStepIndex + 1} of {STEPS.length}
          </Badge>
        </div>

        <nav aria-label="Bill payment steps" className="grid grid-cols-4 gap-2">
          {STEPS.map((item, idx) => {
            const isCurrent = idx === activeStepIndex;
            const isComplete = idx < activeStepIndex;
            const canJumpBack =
              isComplete && step !== 'outcome' && outcomeStatus !== 'PROCESSING';
            return (
              <button
                key={item.id}
                type="button"
                disabled={!canJumpBack}
                onClick={() => canJumpBack && setStep(item.id)}
                className={`min-h-[40px] rounded-xl px-2.5 py-2 border text-left transition-colors flex items-center gap-2 min-w-0 ${
                  isCurrent
                    ? 'border-[#0046AD] bg-[#0046AD]/10 dark:bg-blue-500/15 text-[#001B40] dark:text-white'
                    : isComplete
                    ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 cursor-pointer hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40'
                    : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#081020]/50 text-slate-400 dark:text-slate-500 cursor-default'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                    isCurrent
                      ? 'bg-[#0046AD] text-white'
                      : isComplete
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isComplete ? <Check className="w-3 h-3" /> : item.number}
                </span>
                <span className="text-xs font-semibold truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {stepError && (
        <div className="mb-4">
          <AlertBanner variant="error">{stepError}</AlertBanner>
        </div>
      )}

      {/* STEP 1: SERVICE CATEGORY & PROVIDER */}
      {step === 'service' && (
        <div className="space-y-5">
          {/* Category Selection Grid */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
              1. Choose Utility Category
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {SUPPORTED_BILL_CATEGORIES.map((cat) => {
                const isSelected = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleSelectCategory(cat.id)}
                    aria-pressed={isSelected}
                    className={`min-h-[84px] p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
                      isSelected
                        ? 'border-[#0046AD] bg-[#0046AD] text-white shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#081020] hover:border-[#0046AD]/50 text-[#001B40] dark:text-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-white/15 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-[#0046AD] dark:text-blue-400'
                        }`}
                      >
                        {getCategoryIcon(cat.id)}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                          isSelected
                            ? 'bg-white/15 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {cat.feeNote}
                      </span>
                    </div>
                    <div className="text-sm font-bold leading-tight">{cat.label}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick-Fill from Saved Billers in Active Category */}
          {savedBillersForCategory.length > 0 && (
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020]/60 p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                Quick-Fill Saved {formatBillCategoryLabel(activeCategory)} Billers
              </div>
              <div className="flex flex-wrap gap-2">
                {savedBillersForCategory.map((saved) => (
                  <button
                    key={saved.id}
                    type="button"
                    onClick={() => {
                      setSelectedBillerCode(saved.billerCode);
                      const matching = overview.catalog.find((b) => b.code === saved.billerCode);
                      setSelectedPlanCode(matching?.plans?.[0]?.code ?? '');
                      setCustomerIdentifier(saved.customerIdentifier);
                      setStepError(null);
                      setStep('details');
                    }}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C172B] hover:border-[#0046AD] text-xs font-semibold text-[#001B40] dark:text-slate-100 inline-flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <span>{saved.nickname}</span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {maskCustomerIdentifier(saved.customerIdentifier, saved.category)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Provider Selection */}
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                2. Select {formatBillCategoryLabel(activeCategory)} Provider
              </div>
              {allProvidersInCategory.length > 3 && (
                <div className="w-full sm:w-56">
                  <Input
                    aria-label="Filter providers"
                    placeholder="Filter provider…"
                    value={providerSearch}
                    onChange={(e) => setProviderSearch(e.target.value)}
                    leftAdornment={<Search className="w-3.5 h-3.5" />}
                  />
                </div>
              )}
            </div>

            {providersInCategory.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No {formatBillCategoryLabel(activeCategory).toLowerCase()} provider matches "
                {providerSearch}".
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {providersInCategory.map((biller) => {
                  const isSelected = selectedBiller?.code === biller.code;
                  return (
                    <button
                      key={biller.code}
                      type="button"
                      onClick={() => handleSelectProvider(biller)}
                      aria-pressed={isSelected}
                      className={`min-h-[72px] p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-start justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
                        isSelected
                          ? 'border-[#0046AD] bg-[#0046AD]/5 dark:bg-blue-500/10 ring-1 ring-[#0046AD]'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#081020] hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#001B40] dark:text-white leading-snug">
                          {biller.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {biller.hasFixedPlans
                            ? `${biller.plans?.length ?? 0} catalog plans`
                            : `${formatKoboToNgn(biller.minAmountKobo)} – ${formatKoboToNgn(
                                biller.maxAmountKobo
                              )}`}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <Badge variant={biller.feeKobo === 0 ? 'success' : 'slate'} size="sm">
                          {biller.feeKobo === 0 ? '₦0 Fee' : `${formatKoboToNgn(biller.feeKobo)} Fee`}
                        </Badge>
                        {isSelected && (
                          <CheckCircle2 className="w-4 h-4 text-[#0046AD] dark:text-blue-400" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-2 flex justify-end">
            <Button
              type="button"
              variant="primary"
              onClick={handleProceedToDetails}
              disabled={!selectedBiller}
              rightIcon={<ArrowRight className="w-4 h-4" />}
              className="w-full sm:w-auto min-h-[44px]"
            >
              Continue to Details
            </Button>
          </div>
        </div>
      )}

      {/* STEP 2: DETAILS & AMOUNT */}
      {step === 'details' && selectedBiller && (
        <form onSubmit={handleProceedToReview} className="space-y-5">
          {/* Selected Provider Summary Strip */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-[#081020]/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[#0046AD]/10 dark:bg-blue-500/15 text-[#0046AD] dark:text-blue-400 flex items-center justify-center shrink-0">
                {getCategoryIcon(selectedBiller.category)}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                  {selectedBiller.name}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {formatBillCategoryLabel(selectedBiller.category)} &middot; Convenience Fee:{' '}
                  <span className="font-mono font-semibold">
                    {formatKoboToNgn(selectedBiller.feeKobo)}
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setStepError(null);
                setStep('service');
              }}
              className="min-h-[40px] px-3 rounded-lg text-xs font-semibold text-[#0046AD] dark:text-blue-400 hover:bg-[#0046AD]/10 dark:hover:bg-blue-500/15 transition-colors cursor-pointer"
            >
              Change Provider
            </button>
          </div>

          {/* Customer Identifier Input */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="bf-bill-customer-identifier"
                className="text-xs font-semibold text-[#001B40] dark:text-slate-200"
              >
                {selectedBiller.identifierLabel}
              </label>
              <Badge variant="slate" size="sm">
                Customer-Provided · Format Checked
              </Badge>
            </div>
            <Input
              id="bf-bill-customer-identifier"
              inputMode="tel"
              placeholder={selectedBiller.identifierPlaceholder}
              value={customerIdentifier}
              onChange={(e) => {
                setCustomerIdentifier(e.target.value);
                if (stepError) setStepError(null);
              }}
              error={
                customerIdentifier.trim().length > 0 && !identifierValidation.isValid
                  ? identifierValidation.errorMessage ?? undefined
                  : undefined
              }
              helperText="No live external meter, smartcard, or subscriber name lookup is active. Verify every digit carefully."
              required
            />
          </div>

          {/* Fixed Plans OR Variable Amount */}
          {selectedBiller.hasFixedPlans ? (
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-[#001B40] dark:text-slate-200">
                  Select {selectedBiller.category === 'DATA' ? 'Data Bundle' : 'TV Bouquet'}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Server-authoritative catalog pricing
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {selectedBiller.plans?.map((plan) => {
                  const isSelected = selectedPlan?.code === plan.code;
                  return (
                    <button
                      key={plan.code}
                      type="button"
                      onClick={() => {
                        setSelectedPlanCode(plan.code);
                        if (stepError) setStepError(null);
                      }}
                      aria-pressed={isSelected}
                      className={`min-h-[72px] p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
                        isSelected
                          ? 'border-[#0046AD] bg-[#0046AD]/5 dark:bg-blue-500/10 ring-1 ring-[#0046AD]'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#081020] hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#001B40] dark:text-white">
                          {plan.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {plan.description}
                        </div>
                      </div>
                      <div className="font-mono font-extrabold text-sm text-[#0046AD] dark:text-blue-400 tabular-nums shrink-0">
                        {formatKoboToNgn(plan.amountKobo)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <Input
                label="Payment Amount (NGN)"
                inputMode="decimal"
                placeholder={`Min ${formatKoboToNgn(selectedBiller.minAmountKobo)}`}
                value={rawAmountNgn}
                onChange={(e) => {
                  setRawAmountNgn(sanitizeNairaInput(e.target.value));
                  if (stepError) setStepError(null);
                }}
                leftAdornment={<span className="font-mono font-bold text-sm">₦</span>}
                error={
                  rawAmountNgn.trim().length > 0 && !amountValidation.isValid
                    ? amountValidation.errorMessage ?? undefined
                    : undefined
                }
                helperText={`Allowed range: ${formatKoboToNgn(
                  selectedBiller.minAmountKobo
                )} to ${formatKoboToNgn(selectedBiller.maxAmountKobo)}${
                  amountValidation.estimatedKwh
                    ? ` · Est. units: ${amountValidation.estimatedKwh}`
                    : ''
                }`}
                required
              />

              {/* Quick Amount Presets */}
              <div className="flex flex-wrap gap-2">
                {(selectedBiller.category === 'ELECTRICITY'
                  ? QUICK_AMOUNT_PRESETS_NGN.ELECTRICITY
                  : QUICK_AMOUNT_PRESETS_NGN.AIRTIME
                ).map((presetNgn) => (
                  <button
                    key={presetNgn}
                    type="button"
                    onClick={() => {
                      setRawAmountNgn(String(presetNgn));
                      if (stepError) setStepError(null);
                    }}
                    className={`min-h-[40px] px-3.5 rounded-lg border text-xs font-mono font-bold transition-colors cursor-pointer ${
                      rawAmountNgn === String(presetNgn)
                        ? 'border-[#0046AD] bg-[#0046AD] text-white'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081020] hover:border-[#0046AD]/60 text-[#001B40] dark:text-slate-200'
                    }`}
                  >
                    ₦{presetNgn.toLocaleString('en-NG')}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Live Balance / Limit Guard Notice */}
          {amountValidation.totalDebitKobo > 0 &&
            (amountValidation.errorCode === 'INSUFFICIENT_BALANCE' ||
              amountValidation.errorCode === 'EXCEEDS_DAILY_LIMIT' ||
              amountValidation.errorCode === 'WALLET_INACTIVE') && (
              <AlertBanner variant="warning">
                {amountValidation.errorMessage ?? ''}
              </AlertBanner>
            )}

          {/* Optional Save Biller for Repeat Payments */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020]/60 p-3.5 space-y-3">
            <label className="flex items-center gap-2.5 cursor-pointer min-h-[32px]">
              <input
                type="checkbox"
                checked={saveBillerChecked}
                onChange={(e) => setSaveBillerChecked(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#0046AD] focus:ring-[#0046AD]"
              />
              <span className="text-xs font-semibold text-[#001B40] dark:text-slate-200">
                Save this biller to my account for quick repeat payments
              </span>
            </label>
            {saveBillerChecked && (
              <Input
                label="Biller Nickname"
                placeholder="e.g. Home Prepaid Meter, Mom's MTN Line"
                value={saveNickname}
                onChange={(e) => setSaveNickname(e.target.value)}
                maxLength={60}
                helperText="Saved automatically after payment settles (2–60 characters)."
                required
              />
            )}
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setStepError(null);
                setStep('service');
              }}
              leftIcon={<ArrowLeft className="w-4 h-4" />}
              className="min-h-[44px]"
            >
              Back to Service
            </Button>

            <Button
              type="submit"
              variant="primary"
              disabled={!identifierValidation.isValid || !amountValidation.isValid}
              rightIcon={<ArrowRight className="w-4 h-4" />}
              className="min-h-[44px]"
            >
              Review Payment
            </Button>
          </div>
        </form>
      )}

      {/* STEP 3: REVIEW & AUTHORIZE */}
      {step === 'review' && selectedBiller && (
        <div className="space-y-5">
          {/* Simulation & Customer-Provided Identifier Disclosure BEFORE Authorization */}
          <AlertBanner
            variant="warning"
            title={BILL_FULFILLMENT_DISCLOSURE.shortBannerTitle}
          >
            {BILL_FULFILLMENT_DISCLOSURE.reviewNotice}
          </AlertBanner>

          {/* Structured Pre-Debit Breakdown */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020]/70 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Settlement Breakdown
              </span>
              <Badge variant="slate" size="sm">
                {formatBillCategoryLabel(selectedBiller.category)}
              </Badge>
            </div>

            <dl className="px-4 py-1 divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Provider</dt>
                <dd className="font-bold text-[#001B40] dark:text-white text-right">
                  {selectedBiller.name}
                </dd>
              </div>

              {selectedPlan && (
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Selected Plan</dt>
                  <dd className="font-semibold text-[#001B40] dark:text-white text-right">
                    {selectedPlan.name}
                  </dd>
                </div>
              )}

              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">
                  {selectedBiller.identifierLabel}
                  <span className="block text-[10px] text-amber-700 dark:text-amber-400 font-medium">
                    Customer-provided (not live-verified)
                  </span>
                </dt>
                <dd className="font-mono font-bold text-[#001B40] dark:text-white text-right">
                  {identifierValidation.normalized}
                </dd>
              </div>

              {amountValidation.estimatedKwh && (
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Indicative Estimate</dt>
                  <dd className="font-medium text-slate-700 dark:text-slate-300 text-right">
                    {amountValidation.estimatedKwh}
                  </dd>
                </div>
              )}

              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Bill Principal</dt>
                <dd className="font-mono font-semibold text-[#001B40] dark:text-white tabular-nums">
                  {formatKoboToNgn(amountValidation.amountKobo)}
                </dd>
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Convenience Fee</dt>
                <dd className="font-mono font-semibold text-[#001B40] dark:text-white tabular-nums">
                  {formatKoboToNgn(amountValidation.feeKobo)}
                </dd>
              </div>

              <div className="py-3.5 flex items-center justify-between gap-4">
                <dt className="text-sm font-extrabold text-[#001B40] dark:text-white">
                  Total Wallet Debit
                </dt>
                <dd className="text-base font-mono font-black text-[#0046AD] dark:text-blue-400 tabular-nums">
                  {formatKoboToNgn(amountValidation.totalDebitKobo)}
                </dd>
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Projected Wallet Balance After</dt>
                <dd className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {formatKoboToNgn(Math.max(0, amountValidation.balanceAfterDebitKobo))}
                </dd>
              </div>

              {saveBillerChecked && saveNickname.trim() && (
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Save Shortcut As</dt>
                  <dd className="font-semibold text-[#001B40] dark:text-white">
                    {saveNickname.trim()}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {/* Explicit Customer Debit Authorization */}
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081020] p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={authorizedDebit}
              onChange={(e) => setAuthorizedDebit(e.target.checked)}
              disabled={outcomeStatus === 'PROCESSING'}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#0046AD] focus:ring-[#0046AD] shrink-0"
            />
            <span className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              I confirm that the customer-provided identifier (
              <strong className="font-mono">{identifierValidation.normalized}</strong>) is correct,
              understand that external utility fulfillment runs in internal ledger simulation mode,
              and authorize an immediate wallet debit of{' '}
              <strong className="font-mono">
                {formatKoboToNgn(amountValidation.totalDebitKobo)}
              </strong>
              .
            </span>
          </label>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-1">
            <Button
              type="button"
              variant="ghost"
              disabled={outcomeStatus === 'PROCESSING'}
              onClick={() => setStep('details')}
              leftIcon={<ArrowLeft className="w-4 h-4" />}
              className="min-h-[44px]"
            >
              Edit Details
            </Button>

            <Button
              type="button"
              variant="primary"
              disabled={!authorizedDebit || outcomeStatus === 'PROCESSING'}
              isLoading={outcomeStatus === 'PROCESSING'}
              onClick={handleAuthorizeAndSubmit}
              leftIcon={<Lock className="w-4 h-4" />}
              className="min-h-[44px]"
            >
              Authorize &amp; Pay {formatKoboToNgn(amountValidation.totalDebitKobo)}
            </Button>
          </div>
        </div>
      )}

      {/* STEP 4: OUTCOME (SUCCESS | FAILED | UNCERTAIN) */}
      {step === 'outcome' && (
        <div className="space-y-5">
          {outcomeStatus === 'SUCCESS' && outcomeBill && (
            <>
              <ConfettiBurst key={outcomeBill.reference || 'bill-success'} active />
              <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/25 p-5 text-center">
                <AnimatedSuccessCheckmark size="md" className="mb-3" />
                <div className="inline-flex flex-wrap items-center justify-center gap-2 mb-1.5">
                  <Badge variant="success" dot>
                    Ledger Settlement Completed
                  </Badge>
                  <Badge variant="slate" size="sm">
                    {BILL_FULFILLMENT_DISCLOSURE.badgeLabel}
                  </Badge>
                  {outcomeIsReplay && (
                    <Badge variant="info" size="sm">
                      Idempotent Replay Protected
                    </Badge>
                  )}
                </div>
                <h3 className="text-lg font-display font-extrabold text-[#001B40] dark:text-white mt-1">
                  {outcomeBill.billerName}
                </h3>
                <div className="text-2xl font-mono font-black text-[#001B40] dark:text-white tabular-nums mt-1">
                  -{formatKoboToNgn(outcomeBill.totalDebitKobo)}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5">
                  Reference: <span className="font-mono font-bold">{outcomeBill.reference}</span>{' '}
                  &middot; Identifier:{' '}
                  <span className="font-mono">
                    {maskCustomerIdentifier(outcomeBill.customerIdentifier, outcomeBill.category)}
                  </span>
                </p>
              </div>

              {outcomeBill.fulfillmentToken && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5" />
                        <span>{BILL_FULFILLMENT_DISCLOSURE.electricityTokenLabel}</span>
                      </div>
                      <div className="mt-1 font-mono text-lg font-black tracking-widest text-[#001B40] dark:text-white break-all">
                        {outcomeBill.fulfillmentToken}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => handleCopyToken(outcomeBill.fulfillmentToken!)}
                      leftIcon={
                        copiedToken ? (
                          <Check className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )
                      }
                      className="min-h-[44px]"
                    >
                      {copiedToken ? 'Copied' : 'Copy Token'}
                    </Button>
                  </div>
                  <p className="mt-2 text-[11px] text-amber-900/80 dark:text-amber-200/75 leading-relaxed">
                    {BILL_FULFILLMENT_DISCLOSURE.electricityTokenFootnote}
                  </p>
                </div>
              )}

              <ReceiptImageActions
                payload={buildBillReceiptPayload({
                  bill: outcomeBill,
                  showFullIdentifier: false,
                })}
                layout="grid"
                shareLabel="Share Receipt Image"
                downloadLabel="Download Image"
              />

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenReceipt(outcomeBill)}
                  leftIcon={<ReceiptText className="w-4 h-4" />}
                  className="min-h-[44px]"
                >
                  View Official Receipt
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleStartNewPayment}
                  className="min-h-[44px]"
                >
                  Make Another Payment
                </Button>
              </div>
            </>
          )}

          {outcomeStatus === 'FAILED' && (
            <>
              <div className="rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/25 p-5 text-center">
                <div className="w-12 h-12 rounded-2xl bg-rose-600 text-white flex items-center justify-center mx-auto mb-3">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <Badge variant="danger" dot>
                  Payment Declined
                </Badge>
                <h3 className="text-lg font-display font-extrabold text-[#001B40] dark:text-white mt-2">
                  Unable to Settle Bill Payment
                </h3>
                <p className="text-xs text-rose-800 dark:text-rose-200 mt-1.5 max-w-md mx-auto leading-relaxed">
                  {outcomeError || 'The payment request was rejected by the server.'}
                </p>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleStartNewPayment}
                  className="min-h-[44px]"
                >
                  Start Over
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleEditAndRetry}
                  leftIcon={<ArrowLeft className="w-4 h-4" />}
                  className="min-h-[44px]"
                >
                  Edit Details &amp; Try Again
                </Button>
              </div>
            </>
          )}

          {outcomeStatus === 'UNCERTAIN' && (
            <>
              <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 p-5 text-center">
                <div className="w-12 h-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center mx-auto mb-3">
                  <HelpCircle className="w-6 h-6" />
                </div>
                <Badge variant="warning" dot>
                  Status Unconfirmed
                </Badge>
                <h3 className="text-lg font-display font-extrabold text-[#001B40] dark:text-white mt-2">
                  Verify History Before Retrying
                </h3>
                <p className="text-xs text-amber-900 dark:text-amber-200 mt-1.5 max-w-md mx-auto leading-relaxed">
                  {outcomeError}
                </p>
                <div className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-mono text-amber-800 dark:text-amber-300 bg-white/70 dark:bg-[#0C172B]/70 px-3 py-1.5 rounded-lg border border-amber-200/80 dark:border-amber-800/60">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>No automatic retry was issued</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <Button
                  type="button"
                  variant="primary"
                  onClick={async () => {
                    await onRefreshOverview();
                    handleStartNewPayment();
                  }}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                  className="min-h-[44px]"
                >
                  Refresh Payment History
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleStartNewPayment}
                  className="min-h-[44px]"
                >
                  Return to Services
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Subtle Bottom Ledger Integrity Note */}
      <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span>
          Protected by single-use Idempotency-Key deduplication, server-authoritative pricing, and
          double-entry NGN ledger settlement.
        </span>
      </div>
    </Card>
  );
};
