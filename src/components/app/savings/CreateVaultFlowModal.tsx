/**
 * Beyond Financials - Guided Create Savings Vault Wizard Modal (Phase 4)
 *
 * 4-stage creation journey backed strictly by `POST /api/savings/vaults`:
 *   1. Select Product Type (Flexible Goal vs Time-Locked; honest disclosure for unsupported Recurring)
 *   2. Configure Vault Details (name, category, optional target, maturity date for locked)
 *   3. Review Terms & Schedule (explicit 0.00% custody disclosure & early-break terms)
 *   4. Authoritative Creation Result (SUCCESS / FAILED / UNCERTAIN)
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  HelpCircle,
  Lock,
  RefreshCw,
  ShieldCheck,
  Target,
  Unlock,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../../utils/apiSession';
import { formatKoboToNgn } from '../../../types/ledger';
import { SavingsOverview, SavingsVault, SavingsVaultType } from '../../../types/savingsPayments';
import { Modal } from '../../ui/Modal';
import { Button } from '../../ui/Button';
import { Badge } from '../../ui/Badge';
import { Input } from '../../ui/Input';
import { Select } from '../../ui/Select';
import { AlertBanner } from '../../ui/AlertBanner';
import {
  LOCKED_VAULT_DEFAULT_EARLY_BREAK_BPS,
  MAX_ACTIVE_SAVINGS_VAULTS,
  SAVINGS_VAULT_CATEGORIES,
  SavingsOperationOutcome,
  getDateOffsetIso,
  normalizeSavingsOperationOutcome,
  validateCreateVaultInput,
} from '../../../utils/savingsViewModel';
import { sanitizeNairaInput } from '../../../utils/walletTransferViewModel';

export interface CreateVaultFlowModalProps {
  isOpen: boolean;
  initialVaultType?: SavingsVaultType;
  activeVaultCount: number;
  hasActiveWallet: boolean;
  onClose: () => void;
  onCreated: (vault: SavingsVault, updatedOverview: SavingsOverview) => void;
  onFundNewVault: (vault: SavingsVault) => void;
  onInspectNewVault: (vault: SavingsVault) => void;
  onRefreshOverview: () => Promise<void> | void;
}

type CreateStep = 'product' | 'configure' | 'review' | 'result';

interface CreateResultState {
  outcome: SavingsOperationOutcome;
  message: string;
  vault?: SavingsVault | null;
}

const STEP_LABELS: Array<{ id: Exclude<CreateStep, 'result'>; label: string }> = [
  { id: 'product', label: '1. Product' },
  { id: 'configure', label: '2. Configure' },
  { id: 'review', label: '3. Review' },
];

const QUICK_HORIZONS = [
  { label: '30 Days', days: 30 },
  { label: '90 Days', days: 90 },
  { label: '6 Months', days: 180 },
  { label: '1 Year', days: 365 },
];

export const CreateVaultFlowModal: React.FC<CreateVaultFlowModalProps> = ({
  isOpen,
  initialVaultType = 'FLEXIBLE',
  activeVaultCount,
  hasActiveWallet,
  onClose,
  onCreated,
  onFundNewVault,
  onInspectNewVault,
  onRefreshOverview,
}) => {
  const [step, setStep] = useState<CreateStep>('product');
  const [vaultType, setVaultType] = useState<SavingsVaultType>(initialVaultType);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(SAVINGS_VAULT_CATEGORIES[0]);
  const [targetNgn, setTargetNgn] = useState('');
  const [lockUntilDate, setLockUntilDate] = useState(() => getDateOffsetIso(30));
  const [touched, setTouched] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<CreateResultState | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStep('product');
      setVaultType(initialVaultType);
      setName('');
      setCategory(SAVINGS_VAULT_CATEGORIES[0]);
      setTargetNgn('');
      setLockUntilDate(getDateOffsetIso(30));
      setTouched(false);
      setIsSubmitting(false);
      setResult(null);
    }
  }, [isOpen, initialVaultType]);

  const validation = useMemo(
    () =>
      validateCreateVaultInput({
        name,
        category,
        vaultType,
        targetNgn,
        lockUntilDate,
        activeVaultCount,
      }),
    [name, category, vaultType, targetNgn, lockUntilDate, activeVaultCount]
  );

  const categoryOptions = useMemo(
    () => SAVINGS_VAULT_CATEGORIES.map((cat) => ({ value: cat, label: cat })),
    []
  );

  const minDateInput = useMemo(() => getDateOffsetIso(8), []);
  const earlyBreakPct = (LOCKED_VAULT_DEFAULT_EARLY_BREAK_BPS / 100).toFixed(2);
  const currentIdx = step === 'result' ? STEP_LABELS.length : STEP_LABELS.findIndex((s) => s.id === step);

  const handleSubmitCreate = async () => {
    if (!validation.isValid || !hasActiveWallet || isSubmitting) return;
    setIsSubmitting(true);

    try {
      const res = await apiFetch('/api/savings/vaults', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: validation.cleanName,
          category: validation.cleanCategory,
          vaultType,
          targetNgn: targetNgn.replace(/,/g, '').trim() || undefined,
          lockUntil: vaultType === 'LOCKED' ? validation.lockUntilIso : undefined,
        }),
      });

      const payload = await res.json().catch(() => null);
      const outcome = normalizeSavingsOperationOutcome({
        networkError: false,
        httpOk: res.ok,
        payloadSuccess: Boolean(payload?.success),
      });

      if (outcome === 'SUCCESS' && payload?.data?.vault && payload?.data?.overview) {
        const createdVault: SavingsVault = payload.data.vault;
        onCreated(createdVault, payload.data.overview);
        setResult({
          outcome: 'SUCCESS',
          message: payload.message || `Savings vault "${createdVault.name}" created.`,
          vault: createdVault,
        });
        setStep('result');
        return;
      }

      setResult({
        outcome: 'FAILED',
        message: payload?.message || `Could not create savings vault (HTTP ${res.status}).`,
        vault: null,
      });
      setStep('result');
    } catch {
      setResult({
        outcome: 'UNCERTAIN',
        message:
          'Connection was interrupted before the server confirmed vault creation. Please refresh your Savings Vaults overview to check if the vault was created before trying again.',
        vault: null,
      });
      setStep('result');
    } finally {
      setIsSubmitting(false);
    }
  };

  const modalTitle =
    step === 'result'
      ? result?.outcome === 'SUCCESS'
        ? 'Savings Vault Ready'
        : result?.outcome === 'UNCERTAIN'
          ? 'Creation Status Unconfirmed'
          : 'Unable to Create Vault'
      : 'Create Savings Vault';

  const modalSubtitle =
    step === 'result'
      ? undefined
      : `Step ${Math.min(currentIdx + 1, 3)} of 3 · Backed 1:1 on the NGN Savings Custody ledger`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSubmitting ? () => undefined : onClose}
      title={modalTitle}
      subtitle={modalSubtitle}
      maxWidth="md"
    >
      <div className="space-y-5">
        {/* Stepper Bar */}
        {step !== 'result' && (
          <ol className="grid grid-cols-3 gap-2" aria-label="Create vault progress">
            {STEP_LABELS.map((item, idx) => {
              const completed = idx < currentIdx;
              const current = idx === currentIdx;
              return (
                <li
                  key={item.id}
                  aria-current={current ? 'step' : undefined}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold transition-colors ${
                    current
                      ? 'bg-[#0046AD] text-white border-[#0046AD]'
                      : completed
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                        : 'bg-slate-50 dark:bg-[#081020] text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {completed && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                  <span className="truncate">{item.label}</span>
                </li>
              );
            })}
          </ol>
        )}

        {validation.limitError && step !== 'result' && (
          <AlertBanner variant="warning" title="Active Vault Capacity Reached">
            {validation.limitError}
          </AlertBanner>
        )}

        {/* STEP 1: PRODUCT TYPE SELECTION */}
        {step === 'product' && (
          <div className="space-y-4">
            <div className="space-y-2.5">
              {/* Product 1: Flexible Goal */}
              <button
                type="button"
                onClick={() => setVaultType('FLEXIBLE')}
                aria-pressed={vaultType === 'FLEXIBLE'}
                className={`w-full text-left rounded-2xl border p-4 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
                  vaultType === 'FLEXIBLE'
                    ? 'border-[#0046AD] bg-blue-50/70 dark:bg-blue-950/35 ring-1 ring-[#0046AD]/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#081020]/70 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Unlock className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-display font-bold text-[#001B40] dark:text-white">
                          Flexible Goal Vault
                        </span>
                        <Badge variant="emerald" size="sm">
                          ₦0 Withdrawal Fee
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Ring-fence everyday reserves with an optional target amount. Withdraw back
                        to your NGN wallet anytime with zero penalty.
                      </p>
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 pt-0.5">
                        Published Rate: 0.00% (Disciplined Custody) &middot; Optional Target Goal
                      </div>
                    </div>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border mt-1 ${
                      vaultType === 'FLEXIBLE'
                        ? 'bg-[#0046AD] border-[#0046AD] text-white'
                        : 'border-slate-300 dark:border-slate-700 text-transparent'
                    }`}
                  >
                    <Check className="w-3 h-3" aria-hidden="true" />
                  </div>
                </div>
              </button>

              {/* Product 2: Time-Locked Vault */}
              <button
                type="button"
                onClick={() => setVaultType('LOCKED')}
                aria-pressed={vaultType === 'LOCKED'}
                className={`w-full text-left rounded-2xl border p-4 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
                  vaultType === 'LOCKED'
                    ? 'border-[#0046AD] bg-blue-50/70 dark:bg-blue-950/35 ring-1 ring-[#0046AD]/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#081020]/70 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Lock className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-display font-bold text-[#001B40] dark:text-white">
                          Time-Locked Vault
                        </span>
                        <Badge variant="amber" size="sm">
                          {earlyBreakPct}% Early-Break Fee
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Protect disciplined capital until a fixed maturity date (7 days to 5 years).
                        Withdraw penalty-free on or after maturity; early break incurs a disclosed{' '}
                        {earlyBreakPct}% fee.
                      </p>
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 pt-0.5">
                        Published Rate: 0.00% (Disciplined Custody) &middot; Optional Target Goal
                      </div>
                    </div>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border mt-1 ${
                      vaultType === 'LOCKED'
                        ? 'bg-[#0046AD] border-[#0046AD] text-white'
                        : 'border-slate-300 dark:border-slate-700 text-transparent'
                    }`}
                  >
                    <Check className="w-3 h-3" aria-hidden="true" />
                  </div>
                </div>
              </button>

              {/* Honest Unavailable Notice for Automated Recurring Auto-Save */}
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020]/50 p-3.5 flex items-start gap-3 text-xs text-slate-500 dark:text-slate-400">
                <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="leading-relaxed">
                  <strong className="text-slate-700 dark:text-slate-300">
                    Target Goals &amp; Recurring Schedules:
                  </strong>{' '}
                  Set an optional target amount on either Flexible or Time-Locked vaults on the next
                  step. Automated recurring debit schedules are not yet enabled on the ledger API.
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <Button type="button" variant="outline" size="md" onClick={onClose} className="w-full sm:w-auto">
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={Boolean(validation.limitError) || !hasActiveWallet}
                onClick={() => setStep('configure')}
                rightIcon={<ArrowRight className="w-4 h-4" />}
                className="w-full sm:w-auto"
              >
                Configure {vaultType === 'LOCKED' ? 'Time-Locked Vault' : 'Flexible Vault'}
              </Button>
            </div>
          </div>
        )}

        {/* STEP 2: CONFIGURE VAULT DETAILS */}
        {step === 'configure' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setTouched(true);
              if (!validation.isValid) return;
              setStep('review');
            }}
            className="space-y-4"
          >
            <Input
              id="bf-create-vault-name"
              label="Vault Name"
              type="text"
              maxLength={80}
              required
              placeholder={
                vaultType === 'LOCKED'
                  ? 'e.g. Lagos Annual Rent Lock'
                  : 'e.g. Emergency Liquidity Reserve'
              }
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setTouched(true)}
              error={touched ? validation.nameError || undefined : undefined}
              helperText="2–80 characters. Displayed on your savings dashboard and ledger narrations."
            />

            <Select
              id="bf-create-vault-category"
              label="Goal Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              options={categoryOptions}
            />

            <Input
              id="bf-create-vault-target"
              label="Optional Target Amount (NGN)"
              type="text"
              inputMode="decimal"
              placeholder="e.g. 500000.00"
              value={targetNgn}
              onChange={(e) => setTargetNgn(sanitizeNairaInput(e.target.value))}
              onBlur={() => setTouched(true)}
              error={touched ? validation.targetError || undefined : undefined}
              helperText="Leave blank if you prefer an open-ended savings balance."
            />

            {vaultType === 'LOCKED' && (
              <div className="space-y-2.5 rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20 p-3.5">
                <Input
                  id="bf-create-vault-lock-date"
                  label="Lock Maturity Date (7 Days – 5 Years)"
                  type="date"
                  required
                  min={minDateInput}
                  value={lockUntilDate}
                  onChange={(e) => setLockUntilDate(e.target.value)}
                  onBlur={() => setTouched(true)}
                  error={touched ? validation.lockDateError || undefined : undefined}
                />

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                    Quick horizon:
                  </span>
                  {QUICK_HORIZONS.map((h) => (
                    <button
                      key={h.days}
                      type="button"
                      onClick={() => setLockUntilDate(getDateOffsetIso(h.days))}
                      className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C172B] hover:border-[#0046AD] text-[11px] font-bold text-[#001B40] dark:text-slate-200 transition-colors cursor-pointer"
                    >
                      {h.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:justify-between gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => setStep('product')}
                leftIcon={<ArrowLeft className="w-4 h-4" />}
                className="w-full sm:w-auto"
              >
                Back
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={!validation.isValid}
                rightIcon={<ArrowRight className="w-4 h-4" />}
                className="w-full sm:w-auto"
              >
                Review Terms
              </Button>
            </div>
          </form>
        )}

        {/* STEP 3: REVIEW TERMS & SCHEDULE */}
        {step === 'review' && (
          <div className="space-y-5">
            <AlertBanner variant="info" title="Zero-Rate Disciplined Custody Disclosure">
              This vault operates as a 1:1 NGN ledger-backed custody goal with a{' '}
              <strong>0.00% published interest rate</strong> during pre-launch. No interest or APY
              return is accrued or promised.
            </AlertBanner>

            <dl className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020] px-4 py-1 divide-y divide-slate-200/70 dark:divide-slate-800 text-xs sm:text-sm">
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Vault Name</dt>
                <dd className="font-bold text-[#001B40] dark:text-white text-right">
                  {validation.cleanName}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Product Type</dt>
                <dd className="flex items-center gap-1.5 font-semibold text-[#001B40] dark:text-white">
                  {vaultType === 'LOCKED' ? (
                    <>
                      <Lock className="w-3.5 h-3.5 text-amber-600" />
                      <span>Time-Locked Vault</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Flexible Goal Vault</span>
                    </>
                  )}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Category</dt>
                <dd className="font-semibold text-[#001B40] dark:text-white">
                  {validation.cleanCategory}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Target Goal</dt>
                <dd className="font-mono font-bold text-[#001B40] dark:text-white">
                  {validation.targetKobo !== null
                    ? formatKoboToNgn(validation.targetKobo)
                    : 'No target ceiling'}
                </dd>
              </div>
              {vaultType === 'LOCKED' && validation.lockUntilIso && (
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Maturity Date</dt>
                  <dd className="font-semibold text-[#001B40] dark:text-white inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-600" />
                    <span>
                      {new Date(validation.lockUntilIso).toLocaleDateString('en-NG', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                  </dd>
                </div>
              )}
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Published Interest Rate</dt>
                <dd className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                  0.00% (Custody Only)
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Withdrawal Policy</dt>
                <dd className="font-semibold text-right text-[#001B40] dark:text-white">
                  {vaultType === 'LOCKED'
                    ? `Penalty-free at maturity · ${earlyBreakPct}% early-break fee`
                    : 'Withdraw anytime (₦0.00 fee)'}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Vault Quota</dt>
                <dd className="font-mono text-slate-600 dark:text-slate-300">
                  {activeVaultCount + 1} of {MAX_ACTIVE_SAVINGS_VAULTS} active vaults
                </dd>
              </div>
            </dl>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:justify-between gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="md"
                disabled={isSubmitting}
                onClick={() => setStep('configure')}
                leftIcon={<ArrowLeft className="w-4 h-4" />}
                className="w-full sm:w-auto"
              >
                Edit Details
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                isLoading={isSubmitting}
                onClick={handleSubmitCreate}
                leftIcon={<ShieldCheck className="w-4 h-4" />}
                className="w-full sm:w-auto"
              >
                {isSubmitting ? 'Creating Vault...' : 'Create Savings Vault'}
              </Button>
            </div>
          </div>
        )}

        {/* STEP 4: CREATION RESULT */}
        {step === 'result' && result && (
          <div className="space-y-5 text-center py-2">
            {result.outcome === 'SUCCESS' && result.vault && (
              <>
                <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <Badge variant="emerald" size="sm" dot>
                    Vault Active
                  </Badge>
                  <h3 className="font-display text-xl font-bold text-[#001B40] dark:text-white">
                    {result.vault.name}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                    {result.message}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={() => {
                      const created = result.vault!;
                      onClose();
                      onFundNewVault(created);
                    }}
                    leftIcon={<ArrowDownToLine className="w-4 h-4" />}
                  >
                    Add First Contribution
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => {
                      const created = result.vault!;
                      onClose();
                      onInspectNewVault(created);
                    }}
                    leftIcon={<Target className="w-4 h-4" />}
                  >
                    View Vault Details
                  </Button>
                </div>
              </>
            )}

            {result.outcome === 'FAILED' && (
              <>
                <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                  <XCircle className="w-8 h-8" aria-hidden="true" />
                </div>
                <p className="text-sm text-rose-700 dark:text-rose-300">{result.message}</p>
                <div className="flex flex-col sm:flex-row justify-center gap-2.5 pt-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={() => setStep('configure')}
                    leftIcon={<ArrowLeft className="w-4 h-4" />}
                  >
                    Edit Configuration
                  </Button>
                  <Button type="button" variant="outline" size="md" onClick={onClose}>
                    Close
                  </Button>
                </div>
              </>
            )}

            {result.outcome === 'UNCERTAIN' && (
              <>
                <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                  <HelpCircle className="w-8 h-8" aria-hidden="true" />
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {result.message}
                </p>
                <div className="flex flex-col sm:flex-row justify-center gap-2.5 pt-2">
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
                    Refresh Savings Vaults
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
