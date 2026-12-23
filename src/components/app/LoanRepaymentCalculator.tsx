/**
 * Beyond Financials - Interactive Loan Repayment Calculator
 *
 * Client-side scenario planner for the Customer Loans Portal (/app/loans).
 * Supports customizable loan amount, repayment tenure, and monthly interest rate
 * sliders, live product presets synced from the live credit catalog, Flat vs.
 * Reducing-Balance amortization modes, Recharts visual breakdown, and a full
 * month-by-month repayment schedule.
 */

import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatKoboToNgn } from '../../types/ledger';
import {
  LoanProductCode,
  LoanProductDefinition,
  formatBpsPercent,
} from '../../types/loans';
import { Button } from '../ui/Button';
import {
  ArrowDownRight,
  Calculator,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';

export type AmortizationMethod = 'FLAT' | 'REDUCING';

interface CalculatedInstallment {
  month: number;
  label: string;
  principalKobo: number;
  interestKobo: number;
  installmentKobo: number;
  remainingBalanceKobo: number;
  principalNgn: number;
  interestNgn: number;
  remainingBalanceNgn: number;
}

interface LoanCalculationResult {
  principalKobo: number;
  originationFeeKobo: number;
  netDisbursedKobo: number;
  totalInterestKobo: number;
  totalRepayableKobo: number;
  monthlyInstallmentKobo: number;
  principalSharePct: number;
  interestSharePct: number;
  annualizedRatePct: number;
  schedule: CalculatedInstallment[];
}

export interface LoanRepaymentCalculatorProps {
  products: LoanProductDefinition[];
  selectedProductCode: LoanProductCode;
  monthlyIncomeNgn?: number;
  onApplyToForm?: (params: {
    productCode?: LoanProductCode;
    principalNgn: number;
    tenorMonths: number;
  }) => void;
}

const MIN_PRINCIPAL_NGN = 10_000;
const MAX_PRINCIPAL_NGN = 5_000_000;
const PRINCIPAL_STEP_NGN = 5_000;

const MIN_TENURE_MONTHS = 1;
const MAX_TENURE_MONTHS = 36;

const MIN_MONTHLY_RATE_PCT = 0.5;
const MAX_MONTHLY_RATE_PCT = 8.0;
const RATE_STEP_PCT = 0.1;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatCompactNgn(value: number): string {
  if (value >= 1_000_000) return `₦${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `₦${Math.round(value / 1_000)}k`;
  return `₦${Math.round(value)}`;
}

function calculateRepaymentPlan(params: {
  principalNgn: number;
  tenureMonths: number;
  monthlyRatePct: number;
  originationFeePct: number;
  method: AmortizationMethod;
}): LoanCalculationResult {
  const principalKobo = Math.max(100, Math.round(params.principalNgn * 100));
  const n = Math.max(1, Math.round(params.tenureMonths));
  const rateDecimal = Math.max(0, params.monthlyRatePct) / 100;
  const originationFeeKobo = Math.round((principalKobo * Math.max(0, params.originationFeePct)) / 100);
  const netDisbursedKobo = Math.max(0, principalKobo - originationFeeKobo);
  const schedule: CalculatedInstallment[] = [];

  let totalInterestKobo = 0;

  if (params.method === 'FLAT') {
    const monthlyRateBps = Math.round(params.monthlyRatePct * 100);
    totalInterestKobo = Math.round((principalKobo * monthlyRateBps * n) / 10_000);
    const basePrincipal = Math.floor(principalKobo / n);
    const principalRemainder = principalKobo - basePrincipal * n;
    const baseInterest = Math.floor(totalInterestKobo / n);
    const interestRemainder = totalInterestKobo - baseInterest * n;

    let remaining = principalKobo;
    for (let i = 1; i <= n; i += 1) {
      const pDue = basePrincipal + (i === n ? principalRemainder : 0);
      const iDue = baseInterest + (i === n ? interestRemainder : 0);
      remaining = Math.max(0, remaining - pDue);
      schedule.push({
        month: i,
        label: `M${i}`,
        principalKobo: pDue,
        interestKobo: iDue,
        installmentKobo: pDue + iDue,
        remainingBalanceKobo: remaining,
        principalNgn: Math.round(pDue / 100),
        interestNgn: Math.round(iDue / 100),
        remainingBalanceNgn: Math.round(remaining / 100),
      });
    }
  } else {
    // Standard reducing-balance EMI amortization in integer kobo
    const rawEmiKobo =
      rateDecimal === 0
        ? principalKobo / n
        : (principalKobo * rateDecimal * Math.pow(1 + rateDecimal, n)) /
          (Math.pow(1 + rateDecimal, n) - 1);
    const emiKobo = Math.round(rawEmiKobo);

    let remaining = principalKobo;
    for (let i = 1; i <= n; i += 1) {
      const iDue = Math.round(remaining * rateDecimal);
      const pDue = i === n ? remaining : Math.min(remaining, Math.max(0, emiKobo - iDue));
      remaining = Math.max(0, remaining - pDue);
      totalInterestKobo += iDue;
      schedule.push({
        month: i,
        label: `M${i}`,
        principalKobo: pDue,
        interestKobo: iDue,
        installmentKobo: pDue + iDue,
        remainingBalanceKobo: remaining,
        principalNgn: Math.round(pDue / 100),
        interestNgn: Math.round(iDue / 100),
        remainingBalanceNgn: Math.round(remaining / 100),
      });
    }
  }

  const totalRepayableKobo = principalKobo + totalInterestKobo;
  const monthlyInstallmentKobo =
    schedule.length > 0 ? schedule[0].installmentKobo : totalRepayableKobo;
  const principalSharePct =
    totalRepayableKobo > 0 ? Math.round((principalKobo / totalRepayableKobo) * 1000) / 10 : 100;
  const interestSharePct = Math.max(0, Math.round((100 - principalSharePct) * 10) / 10);

  return {
    principalKobo,
    originationFeeKobo,
    netDisbursedKobo,
    totalInterestKobo,
    totalRepayableKobo,
    monthlyInstallmentKobo,
    principalSharePct,
    interestSharePct,
    annualizedRatePct: params.monthlyRatePct * 12,
    schedule,
  };
}

export const LoanRepaymentCalculator: React.FC<LoanRepaymentCalculatorProps> = ({
  products,
  selectedProductCode,
  monthlyIncomeNgn,
  onApplyToForm,
}) => {
  const initialProduct = useMemo(
    () => products.find((p) => p.code === selectedProductCode) || products[0] || null,
    [products, selectedProductCode]
  );

  const [presetCode, setPresetCode] = useState<LoanProductCode | null>(
    initialProduct?.code ?? null
  );
  const [principalNgn, setPrincipalNgn] = useState<number>(250_000);
  const [tenureMonths, setTenureMonths] = useState<number>(
    initialProduct ? Math.min(Math.max(6, initialProduct.minTenorMonths), initialProduct.maxTenorMonths) : 6
  );
  const [monthlyRatePct, setMonthlyRatePct] = useState<number>(
    initialProduct ? Number((initialProduct.monthlyRateBps / 100).toFixed(2)) : 3.5
  );
  const [originationFeePct, setOriginationFeePct] = useState<number>(
    initialProduct ? Number((initialProduct.originationFeeBps / 100).toFixed(2)) : 1.0
  );
  const [method, setMethod] = useState<AmortizationMethod>('FLAT');
  const [showSchedule, setShowSchedule] = useState<boolean>(false);

  const activePreset = useMemo(
    () => (presetCode ? products.find((p) => p.code === presetCode) || null : null),
    [products, presetCode]
  );

  const isCustomScenario = useMemo(() => {
    if (!activePreset) return true;
    const presetRate = Number((activePreset.monthlyRateBps / 100).toFixed(2));
    const presetFee = Number((activePreset.originationFeeBps / 100).toFixed(2));
    const minP = activePreset.minPrincipalKobo / 100;
    const maxP = activePreset.maxPrincipalKobo / 100;
    return (
      method !== 'FLAT' ||
      Math.abs(monthlyRatePct - presetRate) > 0.001 ||
      Math.abs(originationFeePct - presetFee) > 0.001 ||
      tenureMonths < activePreset.minTenorMonths ||
      tenureMonths > activePreset.maxTenorMonths ||
      principalNgn < minP ||
      principalNgn > maxP
    );
  }, [activePreset, method, monthlyRatePct, originationFeePct, tenureMonths, principalNgn]);

  const applyProductPreset = (product: LoanProductDefinition) => {
    setPresetCode(product.code);
    const minP = product.minPrincipalKobo / 100;
    const maxP = product.maxPrincipalKobo / 100;
    setPrincipalNgn((prev) => clamp(prev, minP, maxP));
    setTenureMonths((prev) => clamp(prev, product.minTenorMonths, product.maxTenorMonths));
    setMonthlyRatePct(Number((product.monthlyRateBps / 100).toFixed(2)));
    setOriginationFeePct(Number((product.originationFeeBps / 100).toFixed(2)));
    setMethod('FLAT');
  };

  const handleReset = () => {
    const fallback = activePreset || initialProduct;
    if (fallback) {
      setPresetCode(fallback.code);
      setPrincipalNgn(clamp(250_000, fallback.minPrincipalKobo / 100, fallback.maxPrincipalKobo / 100));
      setTenureMonths(clamp(6, fallback.minTenorMonths, fallback.maxTenorMonths));
      setMonthlyRatePct(Number((fallback.monthlyRateBps / 100).toFixed(2)));
      setOriginationFeePct(Number((fallback.originationFeeBps / 100).toFixed(2)));
      setMethod('FLAT');
    } else {
      setPrincipalNgn(250_000);
      setTenureMonths(6);
      setMonthlyRatePct(3.5);
      setOriginationFeePct(1.0);
      setMethod('FLAT');
    }
  };

  const result = useMemo(
    () =>
      calculateRepaymentPlan({
        principalNgn,
        tenureMonths,
        monthlyRatePct,
        originationFeePct,
        method,
      }),
    [principalNgn, tenureMonths, monthlyRatePct, originationFeePct, method]
  );

  const estimatedDtiPct = useMemo(() => {
    if (!monthlyIncomeNgn || !Number.isFinite(monthlyIncomeNgn) || monthlyIncomeNgn <= 0) {
      return null;
    }
    return (result.monthlyInstallmentKobo / (monthlyIncomeNgn * 100)) * 100;
  }, [monthlyIncomeNgn, result.monthlyInstallmentKobo]);

  const handleUseInApplication = () => {
    if (!onApplyToForm) return;
    const targetProduct = activePreset || initialProduct;
    const clampedPrincipal = targetProduct
      ? clamp(
          principalNgn,
          targetProduct.minPrincipalKobo / 100,
          targetProduct.maxPrincipalKobo / 100
        )
      : principalNgn;
    const clampedTenor = targetProduct
      ? clamp(tenureMonths, targetProduct.minTenorMonths, targetProduct.maxTenorMonths)
      : tenureMonths;

    onApplyToForm({
      productCode: targetProduct?.code,
      principalNgn: clampedPrincipal,
      tenorMonths: clampedTenor,
    });
  };

  return (
    <section
      aria-labelledby="loan-calculator-heading"
      className="bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6"
    >
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0" />
            <h2
              id="loan-calculator-heading"
              className="text-base font-extrabold text-[#001B40] dark:text-white tracking-tight"
            >
              Interactive Loan Repayment Calculator
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Adjust loan amount, tenure, and monthly interest rate to model installments and total borrowing cost before applying.
            {isCustomScenario ? ' · Custom scenario active' : activePreset ? ` · Matched to ${activePreset.name}` : ''}
          </p>
        </div>

        {/* Amortization Method Segmented Control */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Interest calculation method"
            className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
          >
            <button
              type="button"
              onClick={() => setMethod('FLAT')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                method === 'FLAT'
                  ? 'bg-white dark:bg-[#0C172B] text-[#001B40] dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
              }`}
            >
              Flat Monthly Rate
            </button>
            <button
              type="button"
              onClick={() => setMethod('REDUCING')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                method === 'REDUCING'
                  ? 'bg-white dark:bg-[#0C172B] text-[#001B40] dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
              }`}
            >
              Reducing Balance
            </button>
          </div>

          <button
            type="button"
            onClick={handleReset}
            title="Reset calculator to default product terms"
            className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0046AD] dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Product Preset Quick Bar */}
      {products.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
            Load product preset:
          </span>
          {products.map((product) => {
            const isActivePreset = presetCode === product.code && !isCustomScenario;
            return (
              <button
                key={product.code}
                type="button"
                onClick={() => applyProductPreset(product)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isActivePreset
                    ? 'border-[#0046AD] bg-blue-50/70 dark:bg-blue-950/50 text-[#0046AD] dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                {product.name}{' '}
                <span className="font-mono tabular-nums opacity-80">
                  ({formatBpsPercent(product.monthlyRateBps)}/mo)
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main 2-Column Calculator Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Sliders & Numeric Controls */}
        <div className="lg:col-span-6 space-y-6">
          {/* 1. Loan Amount Slider */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="calc-principal-range"
                className="text-sm font-semibold text-slate-800 dark:text-slate-200"
              >
                Loan Amount (NGN)
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">₦</span>
                <input
                  id="calc-principal-input"
                  aria-label="Loan amount in Naira"
                  type="number"
                  min={MIN_PRINCIPAL_NGN}
                  max={MAX_PRINCIPAL_NGN}
                  step={PRINCIPAL_STEP_NGN}
                  value={principalNgn}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    if (Number.isFinite(parsed)) {
                      setPrincipalNgn(clamp(parsed, MIN_PRINCIPAL_NGN, MAX_PRINCIPAL_NGN));
                    }
                  }}
                  className="w-32 px-2.5 py-1 text-right text-sm font-mono font-bold tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081020] text-[#001B40] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                />
              </div>
            </div>
            <input
              id="calc-principal-range"
              type="range"
              min={MIN_PRINCIPAL_NGN}
              max={MAX_PRINCIPAL_NGN}
              step={PRINCIPAL_STEP_NGN}
              value={principalNgn}
              onChange={(e) => setPrincipalNgn(Number(e.target.value))}
              className="w-full h-2 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-800 accent-[#0046AD] dark:accent-blue-400"
            />
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span>₦10,000</span>
              <span>₦1,000,000</span>
              <span>₦2,500,000</span>
              <span>₦5,000,000</span>
            </div>
          </div>

          {/* 2. Repayment Tenure Slider */}
          <div className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="calc-tenure-range"
                className="text-sm font-semibold text-slate-800 dark:text-slate-200"
              >
                Repayment Tenure
              </label>
              <span className="text-sm font-mono font-extrabold tabular-nums text-[#0046AD] dark:text-blue-400">
                {tenureMonths} {tenureMonths === 1 ? 'Month' : 'Months'}
              </span>
            </div>
            <input
              id="calc-tenure-range"
              type="range"
              min={MIN_TENURE_MONTHS}
              max={MAX_TENURE_MONTHS}
              step={1}
              value={tenureMonths}
              onChange={(e) => setTenureMonths(Number(e.target.value))}
              className="w-full h-2 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-800 accent-[#0046AD] dark:accent-blue-400"
            />
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span>1 mo</span>
              <span>6 mo</span>
              <span>12 mo</span>
              <span>24 mo</span>
              <span>36 mo</span>
            </div>
          </div>

          {/* 3. Monthly Interest Rate Slider */}
          <div className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="calc-rate-range"
                className="text-sm font-semibold text-slate-800 dark:text-slate-200"
              >
                Monthly Interest Rate
              </label>
              <div className="text-right font-mono tabular-nums">
                <span className="text-sm font-extrabold text-[#001B40] dark:text-white">
                  {monthlyRatePct.toFixed(2)}% / mo
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 ml-1.5">
                  ({result.annualizedRatePct.toFixed(1)}% / yr)
                </span>
              </div>
            </div>
            <input
              id="calc-rate-range"
              type="range"
              min={MIN_MONTHLY_RATE_PCT}
              max={MAX_MONTHLY_RATE_PCT}
              step={RATE_STEP_PCT}
              value={monthlyRatePct}
              onChange={(e) => setMonthlyRatePct(Number(e.target.value))}
              className="w-full h-2 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-800 accent-[#0046AD] dark:accent-blue-400"
            />
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span>0.5%</span>
              <span>2.5%</span>
              <span>4.0%</span>
              <span>6.0%</span>
              <span>8.0%</span>
            </div>
          </div>

          {/* 4. Origination Fee Slider (Compact) */}
          <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="calc-fee-range"
                className="text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Upfront Origination Fee
              </label>
              <span className="text-xs font-mono font-bold tabular-nums text-slate-700 dark:text-slate-200">
                {originationFeePct.toFixed(2)}% ({formatKoboToNgn(result.originationFeeKobo)})
              </span>
            </div>
            <input
              id="calc-fee-range"
              type="range"
              min={0}
              max={5}
              step={0.25}
              value={originationFeePct}
              onChange={(e) => setOriginationFeePct(Number(e.target.value))}
              className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-800 accent-slate-700 dark:accent-slate-400"
            />
          </div>

          {/* Action to Copy Parameters to Live Application Form */}
          {onApplyToForm && (
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {isCustomScenario
                  ? 'Official applications use fixed product rates. Applying copies your amount and tenure within product limits.'
                  : 'Terms match official product parameters and are ready for quoting.'}
              </p>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleUseInApplication}
                rightIcon={<ArrowDownRight className="w-3.5 h-3.5" />}
                className="shrink-0"
              >
                Use in Application
              </Button>
            </div>
          )}
        </div>

        {/* Right Column: Live Output Breakdown & Amortization Chart */}
        <div className="lg:col-span-6 space-y-5 lg:border-l lg:border-slate-100 dark:lg:border-slate-800 lg:pl-8">
          {/* Primary Monthly Installment Anchor */}
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Estimated Monthly Installment
            </p>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-3xl font-black text-[#001B40] dark:text-white font-mono tabular-nums tracking-tight">
                {formatKoboToNgn(result.monthlyInstallmentKobo)}
              </p>
              {estimatedDtiPct !== null && (
                <span
                  className={`text-xs font-mono font-bold tabular-nums ${
                    estimatedDtiPct > 60
                      ? 'text-rose-700 dark:text-rose-400'
                      : estimatedDtiPct > 40
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {estimatedDtiPct.toFixed(1)}% of income{' '}
                  {estimatedDtiPct > 60 ? '(Over 60% cap)' : '(Affordable)'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {tenureMonths} {tenureMonths === 1 ? 'installment' : 'installments'} ·{' '}
              {method === 'FLAT' ? 'Flat monthly rate' : 'Reducing balance EMI'} ·{' '}
              {monthlyRatePct.toFixed(2)}%/mo
            </p>
          </div>

          {/* 4-Part Financial Summary Grid */}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3.5 py-4 border-y border-slate-100 dark:border-slate-800 text-xs">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Net Credited to Wallet</dt>
              <dd className="mt-0.5 text-sm font-mono font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatKoboToNgn(result.netDisbursedKobo)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Total Repayable</dt>
              <dd className="mt-0.5 text-sm font-mono font-extrabold tabular-nums text-[#001B40] dark:text-white">
                {formatKoboToNgn(result.totalRepayableKobo)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Total Interest Cost</dt>
              <dd className="mt-0.5 text-sm font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400">
                {formatKoboToNgn(result.totalInterestKobo)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">
                Origination Fee ({originationFeePct.toFixed(2)}%)
              </dt>
              <dd className="mt-0.5 text-sm font-mono font-bold tabular-nums text-slate-700 dark:text-slate-300">
                {formatKoboToNgn(result.originationFeeKobo)}
              </dd>
            </div>
          </dl>

          {/* Principal vs Interest Share Composition Bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="font-semibold text-[#0046AD] dark:text-blue-400">
                Principal {result.principalSharePct.toFixed(1)}%
              </span>
              <span className="font-semibold text-amber-700 dark:text-amber-400">
                Interest {result.interestSharePct.toFixed(1)}%
              </span>
            </div>
            <div
              className="w-full h-2.5 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex"
              role="img"
              aria-label={`Repayment split: ${result.principalSharePct.toFixed(1)}% principal and ${result.interestSharePct.toFixed(1)}% interest`}
            >
              <div
                className="h-full bg-[#0046AD] dark:bg-blue-500"
                style={{ width: `${result.principalSharePct}%` }}
              />
              <div
                className="h-full bg-amber-500 dark:bg-amber-400"
                style={{ width: `${result.interestSharePct}%` }}
              />
            </div>
          </div>

          {/* Month-by-Month Stacked Bar Chart (Principal vs Interest) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Monthly Payment Composition
              </span>
              <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {tenureMonths} mo horizon
              </span>
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={result.schedule}
                  margin={{ top: 4, right: 4, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.2)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    interval={tenureMonths > 12 ? Math.ceil(tenureMonths / 8) - 1 : 0}
                  />
                  <YAxis
                    tickFormatter={formatCompactNgn}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <Tooltip
                    formatter={(value: number | string, name: string) => [
                      `₦${Number(value).toLocaleString('en-NG')}`,
                      name === 'principalNgn' ? 'Principal' : 'Interest',
                    ]}
                    labelFormatter={(label) => `Month ${String(label).replace(/^M/, '')}`}
                    contentStyle={{
                      borderRadius: '0.75rem',
                      border: '1px solid rgba(148, 163, 184, 0.3)',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="principalNgn"
                    stackId="payment"
                    fill="#0046AD"
                    radius={[0, 0, 2, 2]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="interestNgn"
                    stackId="payment"
                    fill="#F59E0B"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Expandable Full Amortization Table */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowSchedule((prev) => !prev)}
              className="w-full flex items-center justify-between text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline cursor-pointer"
            >
              <span>
                {showSchedule ? 'Hide' : 'View'} {result.schedule.length}-Month Amortization Schedule
              </span>
              {showSchedule ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>

            {showSchedule && (
              <div className="mt-3 max-h-64 overflow-y-auto overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-white dark:bg-[#0C172B]">
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 text-left font-semibold">Mo</th>
                      <th className="py-2 text-right font-semibold">Principal</th>
                      <th className="py-2 text-right font-semibold">Interest</th>
                      <th className="py-2 text-right font-semibold">Installment</th>
                      <th className="py-2 text-right font-semibold">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                    {result.schedule.map((row) => (
                      <tr key={row.month} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 text-slate-600 dark:text-slate-400">{row.month}</td>
                        <td className="py-2 text-right text-slate-700 dark:text-slate-300">
                          {formatKoboToNgn(row.principalKobo)}
                        </td>
                        <td className="py-2 text-right text-amber-700 dark:text-amber-400">
                          {formatKoboToNgn(row.interestKobo)}
                        </td>
                        <td className="py-2 text-right font-semibold text-[#001B40] dark:text-white">
                          {formatKoboToNgn(row.installmentKobo)}
                        </td>
                        <td className="py-2 text-right text-slate-500 dark:text-slate-400">
                          {formatKoboToNgn(row.remainingBalanceKobo)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
