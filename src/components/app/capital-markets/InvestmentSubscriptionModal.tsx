/**
 * Beyond Financials - Guided Investment Subscription Modal (Phase 7)
 *
 * 4-step workflow backed strictly by authoritative server contracts:
 *   1. Product (review instrument terms, fees, tenor, risk rating, KYC tier)
 *   2. Amount  (exact integer-kobo input, wallet balance & daily KYC limit checks, projected balance)
 *   3. Review  (full debit summary, mandatory risk disclosure & internal-ledger execution notice, explicit authorization, single-use Idempotency-Key)
 *   4. Status  (distinct SUCCESS / FAILED / UNCERTAIN states; zero automatic retries on UNCERTAIN)
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from '../../../router/Router';
import { apiFetch } from '../../../utils/apiSession';
import { formatTierShort, KycTier } from '../../../types/kyc';
import { formatKoboToNgn } from '../../../types/ledger';
import {
  InvestmentInstrument,
  InvestmentPosition,
  formatAssetClassLabel,
  formatBpsPercent,
  formatRiskRatingLabel,
} from '../../../types/investments';
import {
  CAPITAL_MARKETS_DISCLOSURES,
  CapitalMarketsMutationOutcome,
  SubscriptionStep,
  buildCapitalMarketsIdempotencyKey,
  formatCapitalMarketsDate,
  formatCreditRatingLabel,
  formatRateBasisSubLabel,
  formatRateEffectiveDateLabel,
  formatRateSourceLabel,
  formatTenorLabel,
  formatVerificationBadgeLabel,
  isInstrumentKycEligible,
  normalizeCapitalMarketsOutcome,
  validateInvestmentSubscriptionInput,
} from '../../../utils/capitalMarketsViewModel';
import { koboToCleanNairaString } from '../../../utils/loansViewModel';
import { sanitizeNairaInput } from '../../../utils/walletTransferViewModel';
import { AlertBanner } from '../../ui/AlertBanner';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { Modal } from '../../ui/Modal';
import { Select } from '../../ui/Select';
import { ReceiptImageActions } from '../ReceiptImageActions';
import { buildInvestmentReceiptPayload } from '../../../utils/receiptImageGenerator';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';

export interface InvestmentSubscriptionModalProps {
  isOpen: boolean;
  subscriptionsEnabled?: boolean;
  executionStatusNotice?: string;
  catalog: InvestmentInstrument[];
  initialInstrument: InvestmentInstrument | null;
  hasActiveWallet: boolean;
  kycTier: KycTier;
  walletBalanceKobo: number;
  dailyOutgoingRemainingKobo: number;
  onClose: () => void;
  onSubscribed: (position: InvestmentPosition) => void;
  onInspectPosition: (position: InvestmentPosition) => void;
  onRefreshPortfolio: () => void;
}

const STEPS: ReadonlyArray<{ id: SubscriptionStep; num: number; label: string }> = [
  { id: 'product', num: 1, label: 'Product' },
  { id: 'amount', num: 2, label: 'Amount' },
  { id: 'review', num: 3, label: 'Review' },
  { id: 'outcome', num: 4, label: 'Status' },
];

export const InvestmentSubscriptionModal: React.FC<InvestmentSubscriptionModalProps> = ({
  isOpen,
  subscriptionsEnabled = false,
  executionStatusNotice,
  catalog,
  initialInstrument,
  hasActiveWallet,
  kycTier,
  walletBalanceKobo,
  dailyOutgoingRemainingKobo,
  onClose,
  onSubscribed,
  onInspectPosition,
  onRefreshPortfolio,
}) => {
  const [step, setStep] = useState<SubscriptionStep>('product');
  const [selectedCode, setSelectedCode] = useState<string>(
    initialInstrument?.code ?? catalog[0]?.code ?? ''
  );
  const [rawAmount, setRawAmount] = useState<string>('');
  const [riskAccepted, setRiskAccepted] = useState<boolean>(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    buildCapitalMarketsIdempotencyKey('inv_sub')
  );
  const [outcomeStatus, setOutcomeStatus] = useState<CapitalMarketsMutationOutcome>('IDLE');
  const [outcomeMessage, setOutcomeMessage] = useState<string | null>(null);
  const [isExecutionBlockedOutcome, setIsExecutionBlockedOutcome] = useState<boolean>(false);
  const [createdPosition, setCreatedPosition] = useState<InvestmentPosition | null>(null);
  const [wasIdempotentReplay, setWasIdempotentReplay] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    const target = initialInstrument ?? catalog[0] ?? null;
    setSelectedCode(target?.code ?? '');
    setRawAmount(target ? koboToCleanNairaString(target.minInvestmentKobo) : '');
    setStep('product');
    setRiskAccepted(false);
    setOutcomeStatus('IDLE');
    setOutcomeMessage(null);
    setIsExecutionBlockedOutcome(false);
    setCreatedPosition(null);
    setWasIdempotentReplay(false);
    setIdempotencyKey(buildCapitalMarketsIdempotencyKey('inv_sub'));
  }, [isOpen, initialInstrument, catalog]);

  const selectedInstrument = useMemo(
    () => catalog.find((item) => item.code === selectedCode) ?? null,
    [catalog, selectedCode]
  );

  const instrumentOptions = useMemo(
    () =>
      catalog.map((item) => ({
        value: item.code,
        label: `${item.name} (${formatBpsPercent(item.indicativeApyBps)} ${formatRateBasisSubLabel(item)})`,
      })),
    [catalog]
  );

  const kycEligible = selectedInstrument
    ? isInstrumentKycEligible(kycTier, selectedInstrument.minKycTier)
    : false;

  const validation = useMemo(
    () =>
      validateInvestmentSubscriptionInput({
        instrument: selectedInstrument,
        rawAmountNgn: rawAmount,
        hasActiveWallet,
        kycTier,
        walletBalanceKobo,
        dailyOutgoingRemainingKobo,
      }),
    [
      selectedInstrument,
      rawAmount,
      hasActiveWallet,
      kycTier,
      walletBalanceKobo,
      dailyOutgoingRemainingKobo,
    ]
  );

  const quickPresetsKobo = useMemo(() => {
    if (!selectedInstrument) return [];
    const candidates = [
      selectedInstrument.minInvestmentKobo,
      selectedInstrument.minInvestmentKobo * 2,
      5_000_000, // ₦50,000
      10_000_000, // ₦100,000
    ];
    const unique = Array.from(new Set(candidates)).filter(
      (kobo) =>
        kobo >= selectedInstrument.minInvestmentKobo &&
        kobo <= selectedInstrument.maxInvestmentKobo
    );
    return unique.slice(0, 3);
  }, [selectedInstrument]);

  const handleInstrumentChange = (nextCode: string) => {
    setSelectedCode(nextCode);
    const nextInst = catalog.find((item) => item.code === nextCode);
    if (nextInst) {
      setRawAmount(koboToCleanNairaString(nextInst.minInvestmentKobo));
    }
    setRiskAccepted(false);
    setIdempotencyKey(buildCapitalMarketsIdempotencyKey('inv_sub'));
  };

  const handleProceedToReview = () => {
    if (!validation.isValid) return;
    setRiskAccepted(false);
    setIdempotencyKey(buildCapitalMarketsIdempotencyKey('inv_sub'));
    setStep('review');
  };

  const handleConfirmSubscription = async () => {
    if (
      !subscriptionsEnabled ||
      !selectedInstrument ||
      !validation.isValid ||
      !riskAccepted ||
      outcomeStatus === 'PROCESSING'
    ) {
      return;
    }

    setOutcomeStatus('PROCESSING');
    setOutcomeMessage(null);
    setIsExecutionBlockedOutcome(false);
    setWasIdempotentReplay(false);

    try {
      const res = await apiFetch('/api/investments/subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          instrumentCode: selectedInstrument.code,
          amountKobo: validation.principalKobo,
          riskDisclosureAccepted: true,
        }),
      });

      let payload: any = null;
      try {
        payload = await res.json();
      } catch {
        setOutcomeStatus('UNCERTAIN');
        setOutcomeMessage(
          'Your subscription response could not be read cleanly. Refresh your Capital Markets portfolio and NGN wallet balance before attempting another subscription.'
        );
        setStep('outcome');
        return;
      }

      const normalized = normalizeCapitalMarketsOutcome({
        httpOk: res.ok,
        payloadSuccess: Boolean(payload?.success && payload?.data?.position),
      });

      if (normalized === 'SUCCESS') {
        const position = payload.data.position as InvestmentPosition;
        setCreatedPosition(position);
        setWasIdempotentReplay(Boolean(payload.data.idempotentReplay));
        setOutcomeStatus('SUCCESS');
        setOutcomeMessage(
          payload.message ||
            `Subscribed ${formatKoboToNgn(position.principalKobo)} to ${position.instrumentName}.`
        );
        setStep('outcome');
        onSubscribed(position);
      } else {
        setOutcomeStatus('FAILED');
        setIsExecutionBlockedOutcome(
          res.status === 503 || payload?.error?.code === 'INVESTMENT_EXECUTION_UNAVAILABLE'
        );
        setOutcomeMessage(
          payload?.message || 'Unable to complete subscription. Please review your details.'
        );
        setStep('outcome');
      }
    } catch {
      // Network interruption -> UNCERTAIN, never auto-retry
      setOutcomeStatus('UNCERTAIN');
      setOutcomeMessage(
        'The connection dropped before confirmation was received. Refresh your positions and wallet history to verify whether the subscription posted before retrying.'
      );
      setStep('outcome');
    }
  };

  const handleEditAndRetry = () => {
    setOutcomeStatus('IDLE');
    setOutcomeMessage(null);
    setRiskAccepted(false);
    setIdempotencyKey(buildCapitalMarketsIdempotencyKey('inv_sub'));
    setStep('amount');
  };

  const currentStepIdx = STEPS.findIndex((s) => s.id === step);

  return (
    <Modal
      isOpen={isOpen}
      onClose={outcomeStatus === 'PROCESSING' ? () => {} : onClose}
      title={
        !subscriptionsEnabled
          ? selectedInstrument
            ? `Product Specification · ${selectedInstrument.name}`
            : 'Illustrative Product Specification'
          : selectedInstrument
            ? `Subscribe · ${selectedInstrument.name}`
            : 'New Subscription'
      }
      subtitle={
        !subscriptionsEnabled
          ? 'Read-only illustrative reference specification · Subscriptions not available yet'
          : 'Internal ledger allocation (external execution not connected) · ₦0.00 platform fee'
      }
      maxWidth="lg"
    >
      <div className="space-y-5">
        {/* Compact Step Indicator (only shown when subscriptions are explicitly enabled) */}
        {subscriptionsEnabled && (
          <nav
            aria-label="Subscription steps"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-100 dark:border-slate-800"
          >
            {STEPS.map((item, idx) => {
              const isComplete =
                idx < currentStepIdx || (step === 'outcome' && outcomeStatus === 'SUCCESS');
              const isCurrent = item.id === step;
              return (
                <span
                  key={item.id}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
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
              );
            })}
          </nav>
        )}

        {/* STEP 1 / READ-ONLY SPECIFICATION: PRODUCT */}
        {(step === 'product' || !subscriptionsEnabled) && selectedInstrument && (
          <div className="space-y-4">
            {!subscriptionsEnabled && (
              <AlertBanner variant="warning" title="Subscriptions Not Available Yet">
                {executionStatusNotice || CAPITAL_MARKETS_DISCLOSURES.executionModelNotice}
              </AlertBanner>
            )}

            <Select
              id="sub-instrument-select"
              label="Reference Instrument Specification"
              value={selectedCode}
              onChange={(e) => handleInstrumentChange(e.target.value)}
              options={instrumentOptions}
              helperText="Product specifications below distinguish unverified illustrative assumptions from verified fields."
            />

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#081020] p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="amber" size="sm">
                      {formatVerificationBadgeLabel(selectedInstrument.verificationStatus)}
                    </Badge>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {formatAssetClassLabel(selectedInstrument.assetClass)}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-[#001B40] dark:text-white">
                    {selectedInstrument.name}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Issuer / Manager: {selectedInstrument.issuer}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono tabular-nums text-lg font-extrabold text-[#001B40] dark:text-white">
                    {formatBpsPercent(selectedInstrument.indicativeApyBps)}
                  </p>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                    {formatRateBasisSubLabel(selectedInstrument)}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Not a live quote or guarantee
                  </p>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedInstrument.summary}
              </p>

              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-200/80 dark:border-slate-800 text-xs">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Rate Source</dt>
                  <dd className="mt-0.5 font-semibold text-slate-800 dark:text-slate-200">
                    {formatRateSourceLabel(selectedInstrument)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Effective Date</dt>
                  <dd className="mt-0.5 font-semibold text-slate-800 dark:text-slate-200">
                    {formatRateEffectiveDateLabel(selectedInstrument)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Credit Rating</dt>
                  <dd className="mt-0.5 font-semibold text-slate-800 dark:text-slate-200">
                    {formatCreditRatingLabel(selectedInstrument)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Tenor</dt>
                  <dd className="mt-0.5 font-semibold text-[#001B40] dark:text-white">
                    {formatTenorLabel(selectedInstrument.tenorDays)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Min – Max</dt>
                  <dd className="mt-0.5 font-mono tabular-nums font-semibold text-[#001B40] dark:text-white">
                    {formatKoboToNgn(selectedInstrument.minInvestmentKobo)} –{' '}
                    {formatKoboToNgn(selectedInstrument.maxInvestmentKobo)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Fees &amp; Early Exit</dt>
                  <dd className="mt-0.5 font-mono tabular-nums font-semibold text-[#001B40] dark:text-white">
                    ₦0.00 sub ·{' '}
                    {selectedInstrument.earlyExitFeeBps === 0
                      ? '0.00% exit'
                      : formatBpsPercent(selectedInstrument.earlyExitFeeBps)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Risk Category</dt>
                  <dd className="mt-0.5 font-semibold text-[#001B40] dark:text-white">
                    {formatRiskRatingLabel(selectedInstrument.riskRating)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">KYC Requirement</dt>
                  <dd className="mt-0.5 font-semibold text-[#001B40] dark:text-white inline-flex items-center gap-1">
                    {!kycEligible && <Lock className="w-3 h-3 text-amber-600" aria-hidden="true" />}
                    <span>Requires {formatTierShort(selectedInstrument.minKycTier)}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">External Custody</dt>
                  <dd className="mt-0.5 font-semibold text-amber-700 dark:text-amber-300">
                    Not connected
                  </dd>
                </div>
              </dl>

              {selectedInstrument.liquidityTerms && (
                <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 text-xs">
                  <p className="font-semibold text-[#001B40] dark:text-white">Liquidity Terms</p>
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                    {selectedInstrument.liquidityTerms}
                  </p>
                </div>
              )}

              <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 text-xs space-y-1">
                <p className="font-semibold text-[#001B40] dark:text-white">Material Risks</p>
                {selectedInstrument.materialRisks && selectedInstrument.materialRisks.length > 0 ? (
                  <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                    {selectedInstrument.materialRisks.map((risk) => (
                      <li key={risk}>• {risk}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-slate-600 dark:text-slate-300">
                    {selectedInstrument.riskDisclosure}
                  </p>
                )}
              </div>
            </div>

            {subscriptionsEnabled && !kycEligible && (
              <AlertBanner
                variant="warning"
                title={`Requires ${formatTierShort(selectedInstrument.minKycTier)} Verification`}
                action={
                  <Link
                    to="/app/kyc"
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0046AD] text-white text-xs font-semibold hover:bg-[#00388A] whitespace-nowrap"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Upgrade KYC</span>
                  </Link>
                }
              >
                Your verified level is {formatTierShort(kycTier)}. Select a{' '}
                {formatTierShort(kycTier)}-eligible instrument or upgrade your KYC tier.
              </AlertBanner>
            )}

            {subscriptionsEnabled && !hasActiveWallet && (
              <AlertBanner variant="warning" title="Active NGN Wallet Required">
                Activate your NGN wallet before allocating capital to fixed-income instruments.
              </AlertBanner>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
                {subscriptionsEnabled ? 'Cancel' : 'Close'}
              </Button>
              {subscriptionsEnabled ? (
                <Button
                  type="button"
                  variant="primary"
                  className="min-h-[44px]"
                  disabled={!kycEligible || !hasActiveWallet}
                  onClick={() => setStep('amount')}
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                >
                  Enter Investment Amount
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  disabled
                  leftIcon={<Lock className="w-4 h-4" />}
                >
                  Not Available Yet
                </Button>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: AMOUNT */}
        {subscriptionsEnabled && step === 'amount' && selectedInstrument && (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Available NGN Wallet</span>
                <span className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                  {formatKoboToNgn(walletBalanceKobo)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  Daily KYC Outgoing Remaining
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                  {formatKoboToNgn(dailyOutgoingRemainingKobo)}
                </span>
              </div>
            </div>

            {quickPresetsKobo.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {quickPresetsKobo.map((presetKobo) => (
                  <button
                    key={presetKobo}
                    type="button"
                    onClick={() => setRawAmount(koboToCleanNairaString(presetKobo))}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C172B] hover:border-[#0046AD] text-xs font-mono tabular-nums font-semibold text-[#001B40] dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    {formatKoboToNgn(presetKobo)}
                    {presetKobo === selectedInstrument.minInvestmentKobo ? ' (Min)' : ''}
                  </button>
                ))}
              </div>
            )}

            <Input
              id="invest-amount-ngn"
              label="Investment Principal (NGN)"
              type="text"
              inputMode="decimal"
              required
              leftAdornment={<span className="font-mono font-bold text-slate-500">₦</span>}
              value={rawAmount}
              onChange={(e) => setRawAmount(sanitizeNairaInput(e.target.value))}
              helperText={`Range: ${formatKoboToNgn(
                selectedInstrument.minInvestmentKobo
              )} – ${formatKoboToNgn(selectedInstrument.maxInvestmentKobo)} · ₦0.00 subscription fee`}
              error={
                rawAmount.length > 0 && !validation.isValid
                  ? validation.errorMessage ?? undefined
                  : undefined
              }
            />

            {validation.principalKobo > 0 && (
              <dl className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C172B] p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Principal Allocation</dt>
                  <dd className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                    {formatKoboToNgn(validation.principalKobo)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Subscription Fee</dt>
                  <dd className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                    ₦0.00
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Total Wallet Debit</dt>
                  <dd className="font-mono tabular-nums font-extrabold text-[#001B40] dark:text-white">
                    {formatKoboToNgn(validation.totalDebitKobo)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">
                    Projected Wallet Balance After
                  </dt>
                  <dd
                    className={`font-mono tabular-nums font-semibold ${
                      validation.projectedWalletBalanceAfterKobo < 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {formatKoboToNgn(Math.max(0, validation.projectedWalletBalanceAfterKobo))}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <dt className="text-slate-500 dark:text-slate-400">
                    Indicative Yield ({validation.effectiveDays}-day est., not guaranteed)
                  </dt>
                  <dd className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                    +{formatKoboToNgn(validation.indicativeYieldKobo)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Projected Maturity</dt>
                  <dd className="font-semibold text-slate-800 dark:text-slate-200">
                    {formatCapitalMarketsDate(validation.projectedMaturityDateIso)}
                  </dd>
                </div>
              </dl>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={() => setStep('product')}
                leftIcon={<ArrowLeft className="w-4 h-4" />}
              >
                Back to Product
              </Button>
              <Button
                type="button"
                variant="primary"
                className="min-h-[44px]"
                disabled={!validation.isValid}
                onClick={handleProceedToReview}
                rightIcon={<ArrowRight className="w-4 h-4" />}
              >
                Review Subscription
              </Button>
            </div>
          </div>
        )}

        {/* STEP 3: REVIEW & AUTHORIZATION */}
        {subscriptionsEnabled && step === 'review' && selectedInstrument && (
          <div className="space-y-4">
            <dl className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#081020] p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Instrument</dt>
                <dd className="font-bold text-[#001B40] dark:text-white text-right">
                  {selectedInstrument.name}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Indicative Rate</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                  {formatBpsPercent(selectedInstrument.indicativeApyBps)} p.a. (non-guaranteed)
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Principal / Total Debit</dt>
                <dd className="font-mono tabular-nums text-base font-extrabold text-[#001B40] dark:text-white">
                  {formatKoboToNgn(validation.totalDebitKobo)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Subscription Fee</dt>
                <dd className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                  ₦0.00
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Early Exit Fee</dt>
                <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {selectedInstrument.earlyExitFeeBps === 0
                    ? '0.00% (Penalty-free)'
                    : formatBpsPercent(selectedInstrument.earlyExitFeeBps)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                <dt className="text-slate-500 dark:text-slate-400">
                  Projected Wallet Balance After
                </dt>
                <dd className="font-mono tabular-nums font-bold text-[#0046AD] dark:text-blue-400">
                  {formatKoboToNgn(validation.projectedWalletBalanceAfterKobo)}
                </dd>
              </div>
            </dl>

            <AlertBanner variant="warning" title="Mandatory Risk & Custody Disclosure">
              <div className="space-y-1.5">
                <p>{selectedInstrument.riskDisclosure}</p>
                <p>{CAPITAL_MARKETS_DISCLOSURES.executionModelNotice}</p>
              </div>
            </AlertBanner>

            <label
              htmlFor="sub-risk-consent"
              className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C172B] p-3.5 cursor-pointer"
            >
              <input
                id="sub-risk-consent"
                type="checkbox"
                checked={riskAccepted}
                onChange={(e) => setRiskAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0046AD] focus:ring-[#0046AD] cursor-pointer shrink-0"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                I acknowledge the risk disclosure, non-guaranteed indicative yield, early-exit fee
                rules, and internal custody ledger model, and I authorize an immediate{' '}
                <strong className="font-mono tabular-nums">
                  {formatKoboToNgn(validation.totalDebitKobo)}
                </strong>{' '}
                debit from my NGN wallet.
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
                Edit Amount
              </Button>
              <Button
                type="button"
                variant="primary"
                className="min-h-[44px]"
                disabled={!riskAccepted || outcomeStatus === 'PROCESSING'}
                isLoading={outcomeStatus === 'PROCESSING'}
                onClick={handleConfirmSubscription}
                leftIcon={<TrendingUp className="w-4 h-4" />}
              >
                Authorize Subscription
              </Button>
            </div>
          </div>
        )}

        {/* STEP 4: OUTCOME */}
        {subscriptionsEnabled && step === 'outcome' && (
          <div className="space-y-4">
            {outcomeStatus === 'SUCCESS' && createdPosition && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-100">
                        Subscription Confirmed
                      </h3>
                      <Badge variant="emerald" size="sm">
                        Active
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
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-600 dark:text-slate-400">Position Reference</dt>
                    <dd className="font-mono font-bold text-[#001B40] dark:text-white">
                      {createdPosition.reference}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-600 dark:text-slate-400">Principal Allocated</dt>
                    <dd className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                      {formatKoboToNgn(createdPosition.principalKobo)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-600 dark:text-slate-400">Ledger Reference</dt>
                    <dd className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate max-w-[200px]">
                      {createdPosition.subscriptionTransactionId}
                    </dd>
                  </div>
                </dl>

                <div className="pt-2">
                  <ReceiptImageActions
                    payload={buildInvestmentReceiptPayload({
                      mode: 'subscription',
                      instrumentName: createdPosition.instrumentName,
                      positionReference: createdPosition.reference,
                      amountKobo: createdPosition.principalKobo,
                      feeKobo: 0,
                      ledgerTransactionId: createdPosition.subscriptionTransactionId,
                      timestampIso: createdPosition.subscribedAt,
                    })}
                    layout="grid"
                    shareLabel="Share Receipt Image"
                    downloadLabel="Download Image"
                  />
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px]"
                    onClick={() => {
                      onClose();
                      onInspectPosition(createdPosition);
                    }}
                    leftIcon={<Eye className="w-4 h-4" />}
                  >
                    View Position Details
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    className="min-h-[44px]"
                    onClick={onClose}
                  >
                    Done
                  </Button>
                </div>
              </div>
            )}

            {outcomeStatus === 'FAILED' && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/20 p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <AlertTriangle
                    className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-rose-950 dark:text-rose-100">
                      Subscription Not Completed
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
                  {!isExecutionBlockedOutcome && (
                    <Button
                      type="button"
                      variant="primary"
                      className="min-h-[44px]"
                      onClick={handleEditAndRetry}
                      leftIcon={<RotateCcw className="w-4 h-4" />}
                    >
                      Edit &amp; Retry
                    </Button>
                  )}
                </div>
              </div>
            )}

            {outcomeStatus === 'UNCERTAIN' && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <Clock
                    className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-amber-950 dark:text-amber-100">
                      Subscription Status Unconfirmed
                    </h3>
                    <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                      {outcomeMessage}
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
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
      </div>
    </Modal>
  );
};
