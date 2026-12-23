/**
 * Beyond Financials - Guided Credit Application Flow (Phase 6)
 *
 * 4-step transparent lending journey backed strictly by authoritative server contracts:
 *   1. Product Selection (3 real catalog products + deterministic KYC tier unlock status)
 *   2. Terms & Affordability (debounced server POST /api/loans/quote + live 60% DTI cap)
 *   3. Review & Submit (full cost disclosure, underwriting notice, explicit borrower consent, single-use Idempotency-Key)
 *   4. Status Outcome (distinct SUCCESS / FAILED / UNCERTAIN states; network ambiguity never retries automatically)
 *
 * Financial Safety Guarantees:
 * - Exact integer kobo submitted (`principalKobo`, `monthlyIncomeKobo`) — zero float drift.
 * - Clearly labels quote outputs as "Server Quote Estimate (Pending Underwriting)".
 * - Never fabricates instant approval, guaranteed disbursement, or credit bureau scores.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '../../../router/Router';
import { apiFetch } from '../../../utils/apiSession';
import { formatKoboToNgn } from '../../../types/ledger';
import { formatTierShort } from '../../../types/kyc';
import {
  LoanEligibilitySummary,
  LoanFacility,
  LoanProductCode,
  LoanProductDefinition,
  LoanQuote,
  formatBpsPercent,
  formatEmploymentLabel,
  formatLoanStatusLabel,
} from '../../../types/loans';
import {
  EMPLOYMENT_STATUS_OPTIONS,
  LOAN_LENDING_DISCLOSURES,
  LOAN_PURPOSE_MAX_LENGTH,
  LOAN_PURPOSE_MIN_LENGTH,
  LoanApplicationStep,
  LoanMutationOutcomeStatus,
  MAX_DEBT_TO_INCOME_BPS,
  buildLoanIdempotencyKey,
  computeDebtToIncomeBps,
  formatLoanDate,
  isProductEligible,
  koboToCleanNairaString,
  normalizeLoanMutationOutcome,
  validateLoanApplicationInput,
} from '../../../utils/loansViewModel';
import {
  parseNairaInputToKobo,
  sanitizeNairaInput,
} from '../../../utils/walletTransferViewModel';
import { AlertBanner } from '../../ui/AlertBanner';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Input } from '../../ui/Input';
import { Select } from '../../ui/Select';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  FileCheck2,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Wallet,
} from 'lucide-react';

export interface LoanApplicationPrefillRequest {
  nonce: number;
  productCode?: LoanProductCode;
  principalNgn: number;
  tenorMonths: number;
}

export interface LoanApplicationFlowProps {
  eligibility: LoanEligibilitySummary;
  products: LoanProductDefinition[];
  prefillRequest?: LoanApplicationPrefillRequest | null;
  onApplicationSubmitted: (loan: LoanFacility) => void;
  onInspectLoan: (loan: LoanFacility) => void;
  onRefreshPortfolio: () => void;
}

const STEPS: ReadonlyArray<{ id: LoanApplicationStep; num: number; label: string }> = [
  { id: 'product', num: 1, label: 'Product' },
  { id: 'terms', num: 2, label: 'Terms' },
  { id: 'review', num: 3, label: 'Review' },
  { id: 'outcome', num: 4, label: 'Status' },
];

export const LoanApplicationFlow: React.FC<LoanApplicationFlowProps> = ({
  eligibility,
  products,
  prefillRequest,
  onApplicationSubmitted,
  onInspectLoan,
  onRefreshPortfolio,
}) => {
  const defaultProductCode: LoanProductCode = useMemo(() => {
    if (eligibility.eligibleProductCodes.length > 0) {
      return eligibility.eligibleProductCodes[0];
    }
    return products[0]?.code ?? 'PERSONAL_FLEX';
  }, [eligibility.eligibleProductCodes, products]);

  const [step, setStep] = useState<LoanApplicationStep>('product');
  const [selectedProductCode, setSelectedProductCode] = useState<LoanProductCode>(defaultProductCode);
  const [principalRaw, setPrincipalRaw] = useState<string>('50000');
  const [tenorMonths, setTenorMonths] = useState<number>(3);
  const [monthlyIncomeRaw, setMonthlyIncomeRaw] = useState<string>('250000');
  const [employmentStatus, setEmploymentStatus] = useState<string>('EMPLOYED');
  const [purpose, setPurpose] = useState<string>('');
  const [showSchedulePreview, setShowSchedulePreview] = useState<boolean>(false);

  // Authoritative server quote state
  const [quote, setQuote] = useState<LoanQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [isQuoting, setIsQuoting] = useState<boolean>(false);

  // Review & submission state
  const [consentChecked, setConsentChecked] = useState<boolean>(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    buildLoanIdempotencyKey('loan_apply')
  );
  const [outcomeStatus, setOutcomeStatus] = useState<LoanMutationOutcomeStatus>('IDLE');
  const [outcomeMessage, setOutcomeMessage] = useState<string | null>(null);
  const [submittedLoan, setSubmittedLoan] = useState<LoanFacility | null>(null);
  const [wasIdempotentReplay, setWasIdempotentReplay] = useState<boolean>(false);

  const lastPrefillNonceRef = useRef<number | null>(null);

  const selectedProduct = useMemo(
    () => products.find((p) => p.code === selectedProductCode) ?? null,
    [products, selectedProductCode]
  );

  // Apply external prefill from illustrative scenario planner
  useEffect(() => {
    if (!prefillRequest || prefillRequest.nonce === lastPrefillNonceRef.current) return;
    lastPrefillNonceRef.current = prefillRequest.nonce;

    const targetCode = prefillRequest.productCode ?? selectedProductCode;
    const targetProduct = products.find((p) => p.code === targetCode) ?? selectedProduct;

    if (targetProduct) {
      setSelectedProductCode(targetProduct.code);
      const minNgn = targetProduct.minPrincipalKobo / 100;
      const maxNgn = targetProduct.maxPrincipalKobo / 100;
      const clampedPrincipal = Math.min(maxNgn, Math.max(minNgn, Math.round(prefillRequest.principalNgn)));
      const clampedTenor = Math.min(
        targetProduct.maxTenorMonths,
        Math.max(targetProduct.minTenorMonths, Math.round(prefillRequest.tenorMonths))
      );
      setPrincipalRaw(String(clampedPrincipal));
      setTenorMonths(clampedTenor);
      if (isProductEligible(targetProduct.code, eligibility) && eligibility.hasActiveWallet && !eligibility.hasOpenLoan) {
        setStep('terms');
      } else {
        setStep('product');
      }
      setConsentChecked(false);
      setOutcomeStatus('IDLE');
      setOutcomeMessage(null);
      setIdempotencyKey(buildLoanIdempotencyKey('loan_apply'));
    }
  }, [prefillRequest, products, selectedProduct, selectedProductCode, eligibility]);

  // Clamp tenor and keep default principal inside selected product range
  useEffect(() => {
    if (!selectedProduct) return;
    setTenorMonths((prev) => {
      if (prev < selectedProduct.minTenorMonths) return selectedProduct.minTenorMonths;
      if (prev > selectedProduct.maxTenorMonths) return selectedProduct.maxTenorMonths;
      return prev;
    });
  }, [selectedProduct]);

  const parsedPrincipalKobo = useMemo(() => parseNairaInputToKobo(principalRaw), [principalRaw]);
  const parsedIncomeKobo = useMemo(() => parseNairaInputToKobo(monthlyIncomeRaw), [monthlyIncomeRaw]);

  // Fetch authoritative server quote whenever product, principalKobo, or tenorMonths changes
  useEffect(() => {
    if (!selectedProduct) {
      setQuote(null);
      setQuoteError(null);
      return;
    }

    if (parsedPrincipalKobo === null || parsedPrincipalKobo <= 0) {
      setQuote(null);
      setQuoteError('Enter a valid loan amount in Naira.');
      return;
    }

    if (
      parsedPrincipalKobo < selectedProduct.minPrincipalKobo ||
      parsedPrincipalKobo > selectedProduct.maxPrincipalKobo
    ) {
      setQuote(null);
      setQuoteError(
        `Amount must be between ${formatKoboToNgn(selectedProduct.minPrincipalKobo)} and ${formatKoboToNgn(
          selectedProduct.maxPrincipalKobo
        )} for ${selectedProduct.name}.`
      );
      return;
    }

    if (tenorMonths < selectedProduct.minTenorMonths || tenorMonths > selectedProduct.maxTenorMonths) {
      setQuote(null);
      setQuoteError(
        `Tenor must be between ${selectedProduct.minTenorMonths} and ${selectedProduct.maxTenorMonths} months.`
      );
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsQuoting(true);
      setQuoteError(null);
      try {
        const res = await apiFetch('/api/loans/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productCode: selectedProduct.code,
            principalKobo: parsedPrincipalKobo,
            tenorMonths,
          }),
        });
        const payload = await res.json();
        if (cancelled) return;
        if (!res.ok || !payload.success) {
          setQuote(null);
          setQuoteError(payload.message || 'Unable to retrieve authoritative server quote.');
        } else {
          setQuote(payload.data as LoanQuote);
          setQuoteError(null);
        }
      } catch {
        if (!cancelled) {
          setQuote(null);
          setQuoteError('Unable to reach quote service. Check your connection and try again.');
        }
      } finally {
        if (!cancelled) setIsQuoting(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectedProduct, parsedPrincipalKobo, tenorMonths]);

  const validation = useMemo(
    () =>
      validateLoanApplicationInput({
        product: selectedProduct,
        principalRaw,
        tenorMonths,
        monthlyIncomeRaw,
        employmentStatus,
        purpose,
        eligibility,
        quote,
      }),
    [
      selectedProduct,
      principalRaw,
      tenorMonths,
      monthlyIncomeRaw,
      employmentStatus,
      purpose,
      eligibility,
      quote,
    ]
  );

  const liveDtiBps = useMemo(() => {
    if (!quote || !parsedIncomeKobo) return null;
    return computeDebtToIncomeBps(quote.monthlyInstallmentKobo, parsedIncomeKobo);
  }, [quote, parsedIncomeKobo]);

  const tenorOptions = useMemo(() => {
    if (!selectedProduct) return [];
    const list: { value: string; label: string }[] = [];
    for (let m = selectedProduct.minTenorMonths; m <= selectedProduct.maxTenorMonths; m += 1) {
      list.push({
        value: String(m),
        label: `${m} ${m === 1 ? 'Month' : 'Months'}`,
      });
    }
    return list;
  }, [selectedProduct]);

  const selectedProductUnlocked = selectedProduct
    ? isProductEligible(selectedProduct.code, eligibility)
    : false;

  const handleSelectProduct = (product: LoanProductDefinition) => {
    setSelectedProductCode(product.code);
    const currentKobo = parseNairaInputToKobo(principalRaw);
    if (
      currentKobo === null ||
      currentKobo < product.minPrincipalKobo ||
      currentKobo > product.maxPrincipalKobo
    ) {
      const suggestedKobo = Math.min(
        product.maxPrincipalKobo,
        Math.max(product.minPrincipalKobo, 5_000_000)
      );
      setPrincipalRaw(koboToCleanNairaString(suggestedKobo));
    }
    setTenorMonths((prev) =>
      Math.min(product.maxTenorMonths, Math.max(product.minTenorMonths, prev))
    );
    setConsentChecked(false);
    setIdempotencyKey(buildLoanIdempotencyKey('loan_apply'));
  };

  const handleProceedToReview = () => {
    if (!validation.isValid) return;
    setConsentChecked(false);
    setIdempotencyKey(buildLoanIdempotencyKey('loan_apply'));
    setStep('review');
  };

  const handleSubmitApplication = async () => {
    if (!validation.isValid || !selectedProduct || !consentChecked || outcomeStatus === 'PROCESSING') {
      return;
    }

    setOutcomeStatus('PROCESSING');
    setOutcomeMessage(null);
    setWasIdempotentReplay(false);

    try {
      const res = await apiFetch('/api/loans/apply', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          productCode: selectedProduct.code,
          principalKobo: validation.principalKobo,
          tenorMonths,
          monthlyIncomeKobo: validation.monthlyIncomeKobo,
          employmentStatus,
          purpose: purpose.trim(),
        }),
      });

      let payload: any = null;
      try {
        payload = await res.json();
      } catch {
        setOutcomeStatus('UNCERTAIN');
        setOutcomeMessage(
          'Your application response could not be read cleanly. Refresh your Credit Facilities list before trying again to avoid duplicate submissions.'
        );
        setStep('outcome');
        return;
      }

      const normalized = normalizeLoanMutationOutcome({
        httpOk: res.ok,
        payloadSuccess: Boolean(payload?.success && payload?.data?.loan),
      });

      if (normalized === 'SUCCESS') {
        const createdLoan = payload.data.loan as LoanFacility;
        setSubmittedLoan(createdLoan);
        setWasIdempotentReplay(Boolean(payload.data.idempotentReplay));
        setOutcomeStatus('SUCCESS');
        setOutcomeMessage(
          payload.message ||
            `Application ${createdLoan.reference} has been queued for Credit Underwriting review.`
        );
        setStep('outcome');
        onApplicationSubmitted(createdLoan);
      } else {
        setOutcomeStatus('FAILED');
        setOutcomeMessage(
          payload?.message || 'Unable to submit your credit application. Please review your entries.'
        );
        setStep('outcome');
      }
    } catch {
      // Network interruption or timeout -> UNCERTAIN, never auto-retry
      setOutcomeStatus('UNCERTAIN');
      setOutcomeMessage(
        'The connection dropped before confirmation was received. Refresh your facilities list to verify whether your application was recorded before submitting again.'
      );
      setStep('outcome');
    }
  };

  const handleEditAndRetry = () => {
    setOutcomeStatus('IDLE');
    setOutcomeMessage(null);
    setConsentChecked(false);
    setIdempotencyKey(buildLoanIdempotencyKey('loan_apply'));
    setStep('terms');
  };

  const currentStepIdx = STEPS.findIndex((s) => s.id === step);

  return (
    <Card id="loan-application-section" padding="lg" className="space-y-6">
      {/* Header + Compact Step Progress */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white tracking-tight">
            Apply for a Credit Facility
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Review fixed rates, upfront origination fees, and server-verified installments before submitting to underwriting.
          </p>
        </div>

        <nav aria-label="Application steps" className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {STEPS.map((item, idx) => {
            const isComplete = idx < currentStepIdx || (step === 'outcome' && outcomeStatus === 'SUCCESS');
            const isCurrent = item.id === step;
            return (
              <div key={item.id} className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                    isCurrent
                      ? 'bg-[#0046AD] text-white'
                      : isComplete
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isComplete && !isCurrent ? (
                    <Check className="w-3 h-3" aria-hidden="true" />
                  ) : (
                    <span className="font-mono tabular-nums">{item.num}</span>
                  )}
                  <span>{item.label}</span>
                </span>
              </div>
            );
          })}
        </nav>
      </div>

      {/* STEP 1: PRODUCT SELECTION */}
      {step === 'product' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {products.map((product) => {
              const unlocked = isProductEligible(product.code, eligibility);
              const isSelected = selectedProductCode === product.code;
              const annualizedBps = product.monthlyRateBps * 12;

              return (
                <button
                  key={product.code}
                  type="button"
                  onClick={() => handleSelectProduct(product)}
                  aria-pressed={isSelected}
                  className={`text-left rounded-2xl border p-4 transition-all cursor-pointer flex flex-col justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
                    isSelected
                      ? 'border-[#0046AD] bg-blue-50/50 dark:bg-blue-950/30 ring-1 ring-[#0046AD]/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#081020] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-display text-sm font-bold text-[#001B40] dark:text-white leading-snug">
                        {product.name}
                      </span>
                      {unlocked ? (
                        <Badge variant="emerald" size="sm">
                          {formatTierShort(product.minKycTier)}+
                        </Badge>
                      ) : (
                        <Badge variant="amber" size="sm">
                          <Lock className="w-3 h-3 mr-1" aria-hidden="true" />
                          {formatTierShort(product.minKycTier)}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {product.description}
                    </p>
                  </div>

                  <dl className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Flat Rate</dt>
                      <dd className="font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                        {formatBpsPercent(product.monthlyRateBps)}/mo
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Annualized</dt>
                      <dd className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatBpsPercent(annualizedBps)}/yr
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Origination Fee</dt>
                      <dd className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatBpsPercent(product.originationFeeBps)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Principal</dt>
                      <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-200 font-semibold">
                        {formatKoboToNgn(product.minPrincipalKobo)} –{' '}
                        {formatKoboToNgn(product.maxPrincipalKobo)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Tenor</dt>
                      <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {product.minTenorMonths}–{product.maxTenorMonths} months
                      </dd>
                    </div>
                  </dl>
                </button>
              );
            })}
          </div>

          {selectedProduct && !selectedProductUnlocked && (
            <AlertBanner
              variant="warning"
              title={`${selectedProduct.name} requires ${formatTierShort(selectedProduct.minKycTier)} KYC verification`}
              action={
                <Link
                  to="/app/kyc"
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg bg-[#0046AD] text-white text-xs font-semibold hover:bg-[#00388A] transition-colors whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Upgrade KYC</span>
                </Link>
              }
            >
              Your current verified level is {formatTierShort(eligibility.kycTier)}. Complete{' '}
              {formatTierShort(selectedProduct.minKycTier)} verification to unlock this credit product, or select an unlocked product above.
            </AlertBanner>
          )}

          {!eligibility.hasActiveWallet && (
            <AlertBanner
              variant="warning"
              title="Active NGN wallet required"
              action={
                <Link
                  to="/app/wallet"
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg bg-[#001B40] text-white text-xs font-semibold hover:bg-[#06285A] transition-colors whitespace-nowrap"
                >
                  <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open Wallet</span>
                </Link>
              }
            >
              Approved loans are disbursed directly into your active NGN wallet and repaid from that wallet.
            </AlertBanner>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {selectedProduct
                ? `Selected: ${selectedProduct.name} · ${formatBpsPercent(
                    selectedProduct.monthlyRateBps
                  )}/mo flat · ${formatBpsPercent(selectedProduct.originationFeeBps)} origination fee`
                : 'Select a credit product to continue.'}
            </p>
            <Button
              type="button"
              variant="primary"
              className="min-h-[44px]"
              disabled={!selectedProduct || !selectedProductUnlocked || !eligibility.hasActiveWallet}
              onClick={() => setStep('terms')}
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              Configure Terms &amp; Affordability
            </Button>
          </div>
        </div>
      )}

      {/* STEP 2: TERMS & AFFORDABILITY + LIVE SERVER QUOTE */}
      {step === 'terms' && selectedProduct && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 px-4 py-3">
            <div className="text-xs">
              <span className="text-slate-500 dark:text-slate-400">Selected product: </span>
              <span className="font-bold text-[#001B40] dark:text-white">{selectedProduct.name}</span>
              <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {' '}
                · {formatBpsPercent(selectedProduct.monthlyRateBps)}/mo flat ·{' '}
                {formatBpsPercent(selectedProduct.originationFeeBps)} fee
              </span>
            </div>
            <button
              type="button"
              onClick={() => setStep('product')}
              className="text-xs font-semibold text-[#0046AD] dark:text-blue-400 hover:underline cursor-pointer min-h-[36px] px-1"
            >
              Change product
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              id="loan-principal"
              label="Requested Principal (NGN)"
              type="text"
              inputMode="decimal"
              required
              leftAdornment={<span className="font-mono font-bold text-slate-500">₦</span>}
              value={principalRaw}
              onChange={(e) => setPrincipalRaw(sanitizeNairaInput(e.target.value))}
              helperText={`Range: ${formatKoboToNgn(selectedProduct.minPrincipalKobo)} – ${formatKoboToNgn(
                selectedProduct.maxPrincipalKobo
              )}`}
              error={
                validation.errorCode === 'PRINCIPAL_INVALID' ||
                validation.errorCode === 'PRINCIPAL_OUT_OF_RANGE'
                  ? validation.errorMessage ?? undefined
                  : undefined
              }
            />

            <Select
              id="loan-tenor"
              label="Repayment Tenor"
              value={String(tenorMonths)}
              onChange={(e) => setTenorMonths(Number(e.target.value))}
              options={tenorOptions}
              helperText="Equal monthly installments calculated from disbursement date."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              id="loan-income"
              label="Verified Monthly Income (NGN)"
              type="text"
              inputMode="decimal"
              required
              leftAdornment={<span className="font-mono font-bold text-slate-500">₦</span>}
              value={monthlyIncomeRaw}
              onChange={(e) => setMonthlyIncomeRaw(sanitizeNairaInput(e.target.value))}
              helperText="Used to enforce the 60% responsible monthly affordability cap."
              error={
                validation.errorCode === 'INCOME_INVALID' ||
                validation.errorCode === 'AFFORDABILITY_CAP_EXCEEDED'
                  ? validation.errorMessage ?? undefined
                  : undefined
              }
            />

            <Select
              id="loan-employment"
              label="Employment / Income Profile"
              value={employmentStatus}
              onChange={(e) => setEmploymentStatus(e.target.value)}
              options={[...EMPLOYMENT_STATUS_OPTIONS]}
              helperText="Reviewed by underwriting alongside your declared monthly income."
            />
          </div>

          <Input
            id="loan-purpose"
            label="Purpose of Credit Facility"
            type="text"
            required
            maxLength={LOAN_PURPOSE_MAX_LENGTH}
            placeholder="e.g. Inventory restock for Q2 store operations or tuition balance"
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            helperText={`${purpose.trim().length}/${LOAN_PURPOSE_MAX_LENGTH} characters (minimum ${LOAN_PURPOSE_MIN_LENGTH})`}
            error={
              purpose.length > 0 && validation.errorCode === 'INVALID_PURPOSE'
                ? validation.errorMessage ?? undefined
                : undefined
            }
          />

          {/* Live Server-Authoritative Upfront Cost Disclosure */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#081020] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#001B40] dark:text-white">
                  Upfront Cost Disclosure
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Server Quote Estimate (Pending Underwriting) · Exact integer-kobo schedule
                </p>
              </div>
              <Badge variant={isQuoting ? 'slate' : quote ? 'blue' : 'amber'} size="sm">
                {isQuoting ? 'Quoting…' : quote ? 'Server Quote' : 'Quote Pending'}
              </Badge>
            </div>

            {quoteError ? (
              <AlertBanner variant="error">{quoteError}</AlertBanner>
            ) : quote ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Est. Monthly Installment
                    </p>
                    <p className="mt-1 text-lg font-extrabold font-mono tabular-nums text-[#001B40] dark:text-white">
                      {formatKoboToNgn(quote.monthlyInstallmentKobo)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Net Credited to Wallet
                    </p>
                    <p className="mt-1 text-lg font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatKoboToNgn(quote.netDisbursedKobo)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Total Repayable
                    </p>
                    <p className="mt-1 text-lg font-extrabold font-mono tabular-nums text-[#0046AD] dark:text-blue-400">
                      {formatKoboToNgn(quote.totalRepayableKobo)}
                    </p>
                  </div>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs pt-2 border-t border-slate-200/80 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500 dark:text-slate-400">Requested Principal</dt>
                    <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatKoboToNgn(quote.principalKobo)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500 dark:text-slate-400">
                      Origination Fee ({formatBpsPercent(quote.originationFeeBps)})
                    </dt>
                    <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      -{formatKoboToNgn(quote.originationFeeKobo)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500 dark:text-slate-400">
                      Total Interest ({quote.tenorMonths} mo @ {formatBpsPercent(quote.monthlyRateBps)}/mo)
                    </dt>
                    <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatKoboToNgn(quote.totalInterestKobo)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500 dark:text-slate-400">Installment-to-Income (DTI)</dt>
                    <dd
                      className={`font-mono tabular-nums font-bold ${
                        liveDtiBps === null
                          ? 'text-slate-500'
                          : liveDtiBps > MAX_DEBT_TO_INCOME_BPS
                            ? 'text-rose-700 dark:text-rose-400'
                            : liveDtiBps > 4000
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {liveDtiBps !== null
                        ? `${formatBpsPercent(liveDtiBps)} ${
                            liveDtiBps > MAX_DEBT_TO_INCOME_BPS ? '(Exceeds 60% cap)' : '(Within 60% cap)'
                          }`
                        : 'Enter monthly income'}
                    </dd>
                  </div>
                </dl>

                {/* Expandable Server Schedule Preview */}
                <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowSchedulePreview((prev) => !prev)}
                    className="w-full min-h-[40px] flex items-center justify-between text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    <span>
                      {showSchedulePreview ? 'Hide' : 'Preview'} {quote.schedulePreview.length}-Month
                      Estimated Repayment Schedule
                    </span>
                    {showSchedulePreview ? (
                      <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                  </button>

                  {showSchedulePreview && (
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                            <th className="py-2 text-left font-semibold">#</th>
                            <th className="py-2 text-left font-semibold">Est. Due Date</th>
                            <th className="py-2 text-right font-semibold">Principal</th>
                            <th className="py-2 text-right font-semibold">Interest</th>
                            <th className="py-2 text-right font-semibold">Total Due</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                          {quote.schedulePreview.map((row) => (
                            <tr key={row.installmentNumber}>
                              <td className="py-2 text-slate-600 dark:text-slate-400">
                                {row.installmentNumber}
                              </td>
                              <td className="py-2 text-slate-700 dark:text-slate-300 font-sans">
                                {formatLoanDate(row.dueDate)}
                              </td>
                              <td className="py-2 text-right text-slate-700 dark:text-slate-300">
                                {formatKoboToNgn(row.principalDueKobo)}
                              </td>
                              <td className="py-2 text-right text-slate-700 dark:text-slate-300">
                                {formatKoboToNgn(row.interestDueKobo)}
                              </td>
                              <td className="py-2 text-right font-semibold text-[#001B40] dark:text-white">
                                {formatKoboToNgn(row.totalDueKobo)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              onClick={() => setStep('product')}
              leftIcon={<ArrowLeft className="w-4 h-4" />}
            >
              Back to Products
            </Button>
            <Button
              type="button"
              variant="primary"
              className="min-h-[44px]"
              disabled={!validation.isValid || isQuoting}
              onClick={handleProceedToReview}
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              Review Application
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3: REVIEW & EXPLICIT SUBMISSION CONFIRMATION */}
      {step === 'review' && selectedProduct && quote && (
        <div className="space-y-5">
          <AlertBanner variant="warning" title="Underwriting & Non-Cancellation Disclosure">
            {LOAN_LENDING_DISCLOSURES.underwritingNotice}{' '}
            {LOAN_LENDING_DISCLOSURES.cancellationPolicyNotice}
          </AlertBanner>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#081020] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-slate-800">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Application Summary
                </p>
                <h3 className="font-display text-base font-bold text-[#001B40] dark:text-white mt-0.5">
                  {selectedProduct.name}
                </h3>
              </div>
              <Badge variant="blue" size="sm">
                Server Quote Verified
              </Badge>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Requested Principal</dt>
                <dd className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                  {formatKoboToNgn(quote.principalKobo)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Repayment Tenor</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {quote.tenorMonths} {quote.tenorMonths === 1 ? 'Month' : 'Months'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">
                  Origination Fee ({formatBpsPercent(quote.originationFeeBps)})
                </dt>
                <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  -{formatKoboToNgn(quote.originationFeeKobo)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Net Credited if Approved</dt>
                <dd className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                  {formatKoboToNgn(quote.netDisbursedKobo)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">
                  Total Interest ({formatBpsPercent(quote.monthlyRateBps)}/mo flat)
                </dt>
                <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {formatKoboToNgn(quote.totalInterestKobo)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Total Repayable</dt>
                <dd className="font-mono tabular-nums font-bold text-[#0046AD] dark:text-blue-400">
                  {formatKoboToNgn(quote.totalRepayableKobo)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Est. Monthly Installment</dt>
                <dd className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                  {formatKoboToNgn(quote.monthlyInstallmentKobo)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Declared Monthly Income</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {formatKoboToNgn(validation.monthlyIncomeKobo)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Employment Profile</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100">
                  {formatEmploymentLabel(employmentStatus)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Debt-to-Income Ratio</dt>
                <dd className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                  {validation.debtToIncomeBps !== null
                    ? formatBpsPercent(validation.debtToIncomeBps)
                    : '—'}
                </dd>
              </div>
            </dl>

            <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 text-xs">
              <span className="font-semibold text-slate-500 dark:text-slate-400 block">
                Purpose of Facility
              </span>
              <p className="mt-1 text-slate-800 dark:text-slate-200 leading-relaxed">
                {purpose.trim()}
              </p>
            </div>
          </div>

          {/* Explicit Borrower Confirmation Checkbox */}
          <label
            htmlFor="loan-apply-consent"
            className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C172B] p-4 cursor-pointer"
          >
            <input
              id="loan-apply-consent"
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0046AD] focus:ring-[#0046AD] cursor-pointer shrink-0"
            />
            <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              I confirm that my declared income and facility purpose are accurate. I understand this application enters manual Credit Underwriting review (approval is not automatic), origination fees are deducted upon disbursement, and repayments are initiated manually from my NGN wallet.
            </span>
          </label>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              disabled={outcomeStatus === 'PROCESSING'}
              onClick={() => setStep('terms')}
              leftIcon={<ArrowLeft className="w-4 h-4" />}
            >
              Edit Terms
            </Button>
            <Button
              type="button"
              variant="primary"
              className="min-h-[44px]"
              disabled={!consentChecked || outcomeStatus === 'PROCESSING'}
              isLoading={outcomeStatus === 'PROCESSING'}
              onClick={handleSubmitApplication}
              leftIcon={<FileCheck2 className="w-4 h-4" />}
            >
              Submit for Underwriting Review
            </Button>
          </div>
        </div>
      )}

      {/* STEP 4: OUTCOME STATUS (SUCCESS / FAILED / UNCERTAIN) */}
      {step === 'outcome' && (
        <div className="space-y-5">
          {outcomeStatus === 'SUCCESS' && submittedLoan && (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-base font-bold text-[#001B40] dark:text-white">
                      Application Submitted for Underwriting
                    </h3>
                    <Badge variant="amber" size="sm">
                      {formatLoanStatusLabel(submittedLoan.status)}
                    </Badge>
                    {wasIdempotentReplay && (
                      <Badge variant="slate" size="sm">
                        Duplicate-Safe Replay
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {outcomeMessage}
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-emerald-200/70 dark:border-emerald-900/50 text-xs">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Reference</dt>
                  <dd className="mt-0.5 font-mono font-bold text-[#001B40] dark:text-white">
                    {submittedLoan.reference}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Requested Principal</dt>
                  <dd className="mt-0.5 font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                    {formatKoboToNgn(submittedLoan.principalKobo)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Estimated Total Repayable</dt>
                  <dd className="mt-0.5 font-mono font-bold tabular-nums text-[#0046AD] dark:text-blue-400">
                    {formatKoboToNgn(submittedLoan.totalRepayableKobo)}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="primary"
                  className="min-h-[44px]"
                  onClick={() => onInspectLoan(submittedLoan)}
                  leftIcon={<Eye className="w-4 h-4" />}
                >
                  View Facility Details
                </Button>
              </div>
            </div>
          )}

          {outcomeStatus === 'FAILED' && (
            <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/20 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-base font-bold text-rose-950 dark:text-rose-100">
                    Application Not Submitted
                  </h3>
                  <p className="text-xs text-rose-900 dark:text-rose-200 leading-relaxed">
                    {outcomeMessage}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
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
            <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-base font-bold text-amber-950 dark:text-amber-100">
                    Submission Status Unconfirmed
                  </h3>
                  <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                    {outcomeMessage}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant="primary"
                  className="min-h-[44px]"
                  onClick={onRefreshPortfolio}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Refresh Credit Facilities
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={handleEditAndRetry}
                >
                  Return to Form
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
};
