/**
 * Beyond Financials - Dashboard Quick-Action Deposit Modal
 *
 * Directly accessible from the dashboard NGN Ledger Wallet overview card.
 * Connects strictly to live backend endpoints:
 * - GET  /api/payments/rail-status
 * - POST /api/payments/funding/initialize
 * - POST /api/wallet/provision
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { PrivacyAmount } from '../ui/PrivacyAmount';
import { Link } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { apiFetch } from '../../utils/apiSession';
import { KycDossier, formatNgnAmount, formatTierShort } from '../../types/kyc';
import { WalletOverview, formatKoboToNgn } from '../../types/ledger';
import { PaymentRailStatus } from '../../types/savingsPayments';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Info,
  Landmark,
  Loader2,
  ShieldCheck,
  Wallet,
} from 'lucide-react';

type DepositMethod = 'checkout' | 'p2p';

interface InitializedCheckoutSession {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
  amountNgn: number;
}

export interface QuickDepositModalProps {
  isOpen: boolean;
  onClose: () => void;
  walletOverview: WalletOverview | null;
  kycDossier: KycDossier | null;
  balancesHidden: boolean;
  onWalletUpdated: (overview: WalletOverview) => void;
}

const PRESET_AMOUNTS_NGN = [5000, 10000, 25000, 50000, 100000];

function parsePositiveNgnToKobo(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned || !/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const [nairaPart, koboPart = ''] = cleaned.split('.');
  const kobo = Number(nairaPart) * 100 + Number(koboPart.padEnd(2, '0'));
  if (!Number.isSafeInteger(kobo) || kobo <= 0) {
    return null;
  }
  return kobo;
}

export const QuickDepositModal: React.FC<QuickDepositModalProps> = ({
  isOpen,
  onClose,
  walletOverview,
  kycDossier,
  balancesHidden,
  onWalletUpdated,
}) => {
  const { user } = useAuth();
  const [method, setMethod] = useState<DepositMethod>('checkout');
  const [amountInput, setAmountInput] = useState<string>('');
  const [railStatus, setRailStatus] = useState<PaymentRailStatus | null>(null);
  const [railLoading, setRailLoading] = useState<boolean>(false);
  const [railError, setRailError] = useState<string | null>(null);

  const [isProvisioning, setIsProvisioning] = useState<boolean>(false);
  const [provisionError, setProvisionError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [checkoutSession, setCheckoutSession] = useState<InitializedCheckoutSession | null>(null);

  const [copiedField, setCopiedField] = useState<'account' | 'name' | 'link' | null>(null);

  // Reset transient feedback whenever modal opens or closes
  useEffect(() => {
    if (!isOpen) {
      setSubmitError(null);
      setProvisionError(null);
      setCheckoutSession(null);
      setCopiedField(null);
      return;
    }

    let active = true;
    const loadRailStatus = async () => {
      setRailLoading(true);
      setRailError(null);
      try {
        const res = await apiFetch('/api/payments/rail-status', { credentials: 'include' });
        const payload = await res.json().catch(() => ({}));
        if (!active) return;
        if (res.ok && payload.success && payload.data) {
          setRailStatus(payload.data as PaymentRailStatus);
        } else {
          setRailError(payload.error || 'Unable to verify external payment rail availability.');
        }
      } catch {
        if (active) {
          setRailError('Network error while checking payment rail status.');
        }
      } finally {
        if (active) {
          setRailLoading(false);
        }
      }
    };

    loadRailStatus();
    return () => {
      active = false;
    };
  }, [isOpen]);

  const handleCopy = useCallback(async (text: string, field: 'account' | 'name' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }, []);

  const handleActivateWallet = useCallback(async () => {
    setIsProvisioning(true);
    setProvisionError(null);
    try {
      const res = await apiFetch('/api/wallet/provision', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success || !payload.data?.overview) {
        setProvisionError(payload.error || 'Unable to activate your NGN wallet right now.');
        return;
      }
      onWalletUpdated(payload.data.overview as WalletOverview);
    } catch {
      setProvisionError('Connection issue while activating your NGN wallet. Please try again.');
    } finally {
      setIsProvisioning(false);
    }
  }, [onWalletUpdated]);

  const wallet = walletOverview?.wallet ?? null;
  const availableBalanceKobo = walletOverview?.availableBalanceKobo ?? 0;
  const maxBalanceNgn =
    walletOverview?.kycLimits?.maxWalletBalanceNgn ??
    kycDossier?.profile.limits.maxWalletBalanceNgn ??
    null;
  const maxBalanceKobo = maxBalanceNgn !== null ? Math.round(maxBalanceNgn * 100) : null;
  const remainingCapacityKobo =
    maxBalanceKobo !== null ? Math.max(0, maxBalanceKobo - availableBalanceKobo) : null;

  const parsedAmountKobo = useMemo(() => parsePositiveNgnToKobo(amountInput), [amountInput]);

  const amountValidationError = useMemo(() => {
    if (!amountInput.trim()) return undefined;
    if (parsedAmountKobo === null) {
      return 'Enter a valid NGN amount (up to 2 decimal places).';
    }
    if (parsedAmountKobo < 10000) {
      return 'Minimum external deposit checkout amount is ₦100.00.';
    }
    if (remainingCapacityKobo !== null && parsedAmountKobo > remainingCapacityKobo) {
      return `Exceeds your ${formatTierShort(walletOverview?.kycTier || 'TIER_1')} balance cap (${formatKoboToNgn(remainingCapacityKobo)} remaining headroom).`;
    }
    return undefined;
  }, [amountInput, parsedAmountKobo, remainingCapacityKobo, walletOverview?.kycTier]);

  const handleInitializeFunding = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!wallet || wallet.status !== 'ACTIVE') {
      setSubmitError('Your NGN wallet must be active before initiating a deposit.');
      return;
    }

    if (parsedAmountKobo === null || amountValidationError) {
      setSubmitError(amountValidationError || 'Enter a valid deposit amount in NGN.');
      return;
    }

    if (!railStatus?.externalFundingEnabled) {
      setSubmitError(
        'External card/bank checkout is currently in pre-launch configuration. Use Beyond P2P Transfer to receive funds into your 10-digit account.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const normalizedNgn = parsedAmountKobo / 100;
      const res = await apiFetch('/api/payments/funding/initialize', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amountNgn: normalizedNgn }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success || !payload.data?.authorizationUrl) {
        setSubmitError(
          payload.error || 'Could not initialize external funding checkout session.'
        );
        return;
      }

      setCheckoutSession({
        authorizationUrl: payload.data.authorizationUrl,
        accessCode: payload.data.accessCode || '',
        reference: payload.data.reference,
        amountNgn: normalizedNgn,
      });
    } catch {
      setSubmitError('Network error while initializing deposit checkout. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const fullName = user ? `${user.firstName} ${user.lastName}`.trim() : 'Account Holder';
  const isEligibleToProvision = Boolean(
    walletOverview?.eligibleForWallet ||
      (kycDossier && kycDossier.profile.currentTier !== 'TIER_0')
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Quick Deposit"
      subtitle="Fund your Beyond Financials NGN ledger account."
      maxWidth="md"
    >
      <div className="space-y-5">
        {/* State A: Wallet Not Provisioned Yet */}
        {!wallet ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#081020] p-5 space-y-3">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400 shrink-0">
                  {isEligibleToProvision ? (
                    <Wallet className="w-5 h-5" />
                  ) : (
                    <ShieldCheck className="w-5 h-5" />
                  )}
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-[#001B40] dark:text-white">
                    {isEligibleToProvision
                      ? 'Activate your 10-digit NGN Ledger Wallet'
                      : 'Complete Tier 1 KYC to unlock NGN Deposits'}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {isEligibleToProvision
                      ? 'Your identity tier is approved. Activate your dedicated 10-digit NGN wallet now to receive zero-fee internal transfers and initialize external funding.'
                      : 'Regulatory rules require at least Tier 1 identity verification before provisioning your dedicated 10-digit NGN account number and accepting deposits.'}
                  </p>
                </div>
              </div>

              {provisionError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{provisionError}</span>
                </div>
              )}

              <div className="pt-1 flex flex-wrap items-center gap-2.5">
                {isEligibleToProvision ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    isLoading={isProvisioning}
                    onClick={handleActivateWallet}
                    leftIcon={<Wallet className="w-4 h-4" />}
                  >
                    Activate NGN Wallet
                  </Button>
                ) : (
                  <Link
                    to="/app/kyc"
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0046AD] hover:bg-[#00388A] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Go to KYC Verification</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
                <Button type="button" variant="outline" size="sm" onClick={onClose}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        ) : (
          /* State B: Active (or Provisioned) NGN Wallet */
          <>
            {/* Wallet Balance & Account Context Strip */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#081020] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Current NGN Balance
                </span>
                <div className="mt-0.5 text-xl font-black text-[#001B40] dark:text-white font-mono tabular-nums">
                  <PrivacyAmount
                    value={formatKoboToNgn(availableBalanceKobo)}
                    hidden={balancesHidden}
                    ariaHiddenLabel="Hidden NGN wallet balance"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:items-end gap-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Account</span>
                  <span className="text-xs font-bold font-mono tabular-nums text-[#001B40] dark:text-slate-100">
                    {wallet.accountNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(wallet.accountNumber, 'account')}
                    aria-label="Copy 10-digit account number"
                    className="p-1 rounded-md text-slate-500 hover:text-[#0046AD] dark:text-slate-400 dark:hover:text-blue-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {copiedField === 'account' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {formatTierShort(walletOverview?.kycTier || 'TIER_1')} · Cap:{' '}
                  {formatNgnAmount(maxBalanceNgn)}
                </span>
              </div>
            </div>

            {wallet.status !== 'ACTIVE' && (
              <div
                role="alert"
                className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Your NGN wallet is currently <strong>{wallet.status}</strong>. New deposits
                  cannot be processed until the account status is restored to ACTIVE.
                </span>
              </div>
            )}

            {/* Deposit Method Switcher */}
            <div
              role="tablist"
              aria-label="Deposit method"
              className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={method === 'checkout'}
                onClick={() => {
                  setMethod('checkout');
                  setSubmitError(null);
                }}
                className={`px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  method === 'checkout'
                    ? 'bg-white dark:bg-[#0C172B] text-[#001B40] dark:text-white shadow-xs border border-slate-200/80 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400 shrink-0" />
                <span>Card / Bank Checkout</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={method === 'p2p'}
                onClick={() => {
                  setMethod('p2p');
                  setSubmitError(null);
                }}
                className={`px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  method === 'p2p'
                    ? 'bg-white dark:bg-[#0C172B] text-[#001B40] dark:text-white shadow-xs border border-slate-200/80 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                }`}
              >
                <Landmark className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Beyond P2P Transfer</span>
              </button>
            </div>

            {/* Method 1: External Card / Bank Checkout */}
            {method === 'checkout' ? (
              checkoutSession ? (
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-5 space-y-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-[#001B40] dark:text-white">
                        Checkout Session Ready
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        Complete payment on Paystack to credit{' '}
                        <span className="font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                          {formatKoboToNgn(Math.round(checkoutSession.amountNgn * 100))}
                        </span>{' '}
                        automatically upon signed webhook verification.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-white dark:bg-[#0C172B] border border-emerald-200/80 dark:border-emerald-900/70 p-3 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Reference</span>
                    <span className="font-mono font-bold text-[#001B40] dark:text-white">
                      {checkoutSession.reference}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <a
                      href={checkoutSession.authorizationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0046AD] hover:bg-[#00388A] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Continue to Paystack Checkout</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopy(checkoutSession.authorizationUrl, 'link')}
                      leftIcon={
                        copiedField === 'link' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )
                      }
                    >
                      {copiedField === 'link' ? 'Link Copied' : 'Copy Link'}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setCheckoutSession(null);
                        setAmountInput('');
                      }}
                    >
                      New Deposit
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleInitializeFunding} className="space-y-4">
                  {/* Quick Amount Presets */}
                  <div className="space-y-1.5">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Quick Amounts
                    </span>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {PRESET_AMOUNTS_NGN.map((preset) => {
                        const isSelected = parsedAmountKobo === preset * 100;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setAmountInput(String(preset));
                              setSubmitError(null);
                            }}
                            className={`py-2 px-2 rounded-lg text-xs font-bold font-mono tabular-nums border transition-colors cursor-pointer whitespace-nowrap ${
                              isSelected
                                ? 'bg-[#0046AD] text-white border-[#0046AD]'
                                : 'bg-white dark:bg-[#0C172B] text-[#001B40] dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#0046AD]/60 dark:hover:border-blue-500/60'
                            }`}
                          >
                            ₦{preset.toLocaleString('en-NG')}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Custom Amount Input */}
                  <Input
                    id="quick-deposit-amount"
                    label="Deposit Amount (NGN)"
                    type="text"
                    inputMode="decimal"
                    placeholder="e.g. 25000"
                    value={amountInput}
                    onChange={(e) => {
                      const next = e.target.value.replace(/[^0-9.,]/g, '');
                      setAmountInput(next);
                      setSubmitError(null);
                    }}
                    error={amountValidationError}
                    helperText={
                      remainingCapacityKobo !== null
                        ? `Available balance headroom: ${formatKoboToNgn(remainingCapacityKobo)}`
                        : 'No maximum wallet balance cap on your current KYC tier.'
                    }
                    className="font-mono tabular-nums dark:bg-[#081020] dark:text-white dark:border-slate-700"
                    required
                  />

                  {/* Live Settlement Preview */}
                  {parsedAmountKobo !== null && !amountValidationError && (
                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020] p-3.5 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Wallet Credit</span>
                        <span className="font-mono font-bold tabular-nums text-[#001B40] dark:text-white">
                          {formatKoboToNgn(parsedAmountKobo)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-slate-400">
                          Projected Balance After Settlement
                        </span>
                        <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                          <PrivacyAmount
                            value={formatKoboToNgn(availableBalanceKobo + parsedAmountKobo)}
                            hidden={balancesHidden}
                            ariaHiddenLabel="Hidden projected balance"
                          />
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Honest External Payment Rail Status */}
                  {railLoading ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#081020] px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0046AD] dark:text-blue-400 shrink-0" />
                      <span>Checking live NGN payment rail status...</span>
                    </div>
                  ) : railError ? (
                    <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{railError}</span>
                    </div>
                  ) : railStatus?.externalFundingEnabled ? (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{railStatus.notice}</span>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/80 dark:bg-amber-950/30 px-3.5 py-3 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                      <div className="flex items-start gap-2">
                        <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <p className="leading-relaxed">
                          {railStatus?.notice ||
                            'External card and bank checkout is currently in pre-launch configuration. You can receive instant zero-fee deposits via Beyond P2P Transfer using your 10-digit account number.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setMethod('p2p')}
                        className="text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer pl-6"
                      >
                        <span>View my 10-digit Beyond P2P account details</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {submitError && (
                    <div
                      role="alert"
                      className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    fullWidth
                    isLoading={isSubmitting}
                    disabled={
                      wallet.status !== 'ACTIVE' ||
                      railLoading ||
                      !railStatus?.externalFundingEnabled ||
                      parsedAmountKobo === null ||
                      Boolean(amountValidationError)
                    }
                    leftIcon={<ArrowDownLeft className="w-4 h-4" />}
                  >
                    {railStatus?.externalFundingEnabled
                      ? 'Initialize Paystack Deposit'
                      : 'External Checkout Unavailable (Pre-Launch)'}
                  </Button>
                </form>
              )
            ) : (
              /* Method 2: Receive via Beyond P2P Internal Ledger Transfer */
              <div className="space-y-4">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C172B] divide-y divide-slate-100 dark:divide-slate-800">
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        10-Digit NGN Account Number
                      </span>
                      <div className="mt-0.5 text-lg font-black font-mono tabular-nums tracking-wider text-[#001B40] dark:text-white">
                        {wallet.accountNumber}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopy(wallet.accountNumber, 'account')}
                      leftIcon={
                        copiedField === 'account' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )
                      }
                    >
                      {copiedField === 'account' ? 'Copied' : 'Copy'}
                    </Button>
                  </div>

                  <div className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Account Name
                      </span>
                      <div className="mt-0.5 text-sm font-bold text-[#001B40] dark:text-white">
                        {fullName}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleCopy(fullName, 'name')}
                      leftIcon={
                        copiedField === 'name' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )
                      }
                    >
                      {copiedField === 'name' ? 'Copied' : 'Copy'}
                    </Button>
                  </div>

                  <div className="p-4 grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Ledger Institution
                      </span>
                      <span className="font-semibold text-[#001B40] dark:text-slate-100 mt-0.5 block">
                        Beyond Financials
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Transfer Fee & Speed
                      </span>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 block">
                        ₦0.00 · Instant Credit
                      </span>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Share your 10-digit account number with any verified Beyond Financials customer to
                  receive instant, zero-fee NGN transfers recorded directly on the double-entry
                  ledger.
                </p>
              </div>
            )}
          </>
        )}

        {/* Modal Footer Links */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <Link
            to="/app/wallet"
            onClick={onClose}
            className="text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
          >
            <span>Open Full Wallet & Transfers</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
};
