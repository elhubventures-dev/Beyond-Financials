/**
 * Beyond Financials - Customer Credit & Loans Workspace (Phase 6)
 * Route: /app/loans
 *
 * Upgraded customer lending portal backed strictly by authoritative server routes:
 * - GET  /api/loans/overview       (eligibility, 3 fixed-rate products, hydrated facilities)
 * - POST /api/loans/quote          (exact integer-kobo server quote & schedule preview)
 * - POST /api/loans/apply          (idempotent submission into Credit Underwriting Queue)
 * - GET  /api/loans/:loanId        (authoritative facility refresh for detail/schedule modal)
 * - POST /api/loans/:loanId/repay  (idempotent manual NGN wallet repayment, interest-first)
 *
 * Zero fabricated credit scores, instant approvals, or unsupported auto-debit controls.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from '../../components/app/AppShell';
import { LoanRepaymentCalculator } from '../../components/app/LoanRepaymentCalculator';
import {
  LoanApplicationFlow,
  LoanApplicationPrefillRequest,
} from '../../components/app/loans/LoanApplicationFlow';
import {
  LoanFacilityDetailModal,
  getLoanStatusBadgeVariant,
} from '../../components/app/loans/LoanFacilityDetailModal';
import { LoanRepaymentModal } from '../../components/app/loans/LoanRepaymentModal';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { CircularProgress } from '../../components/ui/CircularProgress';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { LoadingState } from '../../components/ui/LoadingState';
import { PageHeader } from '../../components/ui/PageHeader';
import { Select } from '../../components/ui/Select';
import { KpiGrid, StatCard } from '../../components/ui/StatCard';
import { Link } from '../../router/Router';
import { formatTierShort } from '../../types/kyc';
import { formatKoboToNgn } from '../../types/ledger';
import {
  CustomerLoansOverview,
  LoanFacility,
  LoanProductCode,
  formatBpsPercent,
  formatLoanStatusLabel,
} from '../../types/loans';
import { apiFetch } from '../../utils/apiSession';
import {
  LOAN_LENDING_DISCLOSURES,
  LoanFacilityStatusFilter,
  LoansPortfolioSummary,
  collectLoanRepaymentHistory,
  filterLoanFacilities,
  formatLoanDate,
  formatLoanDateTime,
  getLoanRepaymentProgressPercent,
  summarizeLoansPortfolio,
} from '../../utils/loansViewModel';
import {
  Calculator,
  Calendar,
  ChevronDown,
  ChevronUp,
  Eye,
  FileText,
  HandCoins,
  Landmark,
  PiggyBank,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
} from 'lucide-react';

const STATUS_FILTER_OPTIONS: ReadonlyArray<{ value: LoanFacilityStatusFilter; label: string }> = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'ACTIVE', label: 'Active Facility' },
  { value: 'PENDING_REVIEW', label: 'Pending Underwriting' },
  { value: 'REPAID', label: 'Fully Repaid' },
  { value: 'REJECTED', label: 'Declined' },
];

export interface LoansPortfolioKpiGridProps {
  summary: LoansPortfolioSummary;
}

export const LoansPortfolioKpiGrid: React.FC<LoansPortfolioKpiGridProps> = ({ summary }) => {
  const hasActiveBalance = summary.totalOutstandingKobo > 0;
  return (
    <KpiGrid columns={4} label="Credit portfolio summary">
      <StatCard
        label="Outstanding Balance"
        value={formatKoboToNgn(summary.totalOutstandingKobo)}
        tone="brand"
        icon={<HandCoins />}
        subtext={
          hasActiveBalance
            ? `Principal ${formatKoboToNgn(
                summary.totalPrincipalOutstandingKobo
              )} · Interest ${formatKoboToNgn(summary.totalInterestOutstandingKobo)}`
            : summary.pendingCount > 0
              ? `${summary.pendingCount} application pending underwriting`
              : 'No active credit balance'
        }
      />

      <StatCard
        label="Max Eligible Principal"
        value={formatKoboToNgn(summary.maxEligiblePrincipalKobo)}
        tone="default"
        icon={<Landmark />}
        badge={
          <Badge variant="blue" size="sm">
            {formatTierShort(summary.kycTier)}
          </Badge>
        }
        subtext={`${summary.eligibleProductsCount} of ${summary.totalProductsCount} products unlocked · 60% DTI cap`}
      />

      <StatCard
        label="Available NGN Wallet"
        value={
          summary.hasActiveWallet ? formatKoboToNgn(summary.walletBalanceKobo) : 'Not Active'
        }
        tone={summary.hasActiveWallet ? 'default' : 'warning'}
        icon={<Wallet />}
        subtext={
          summary.walletAccountNumber
            ? `Account ${summary.walletAccountNumber} · Used for disbursement & repayment`
            : 'Activate your NGN wallet to apply or repay'
        }
      />

      <StatCard
        label="Savings Cushion"
        value={formatKoboToNgn(summary.savingsBalanceKobo)}
        tone="success"
        icon={<PiggyBank />}
        subtext="Reviewed by underwriting alongside verified income"
      />
    </KpiGrid>
  );
};

export const LoansPortalPage: React.FC = () => {
  const [overview, setOverview] = useState<CustomerLoansOverview | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    variant: 'success' | 'info' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // History / Facilities Tab & Filter State
  const [activeLedgerTab, setActiveLedgerTab] = useState<'facilities' | 'repayments'>('facilities');
  const [statusFilter, setStatusFilter] = useState<LoanFacilityStatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Optional Illustrative Scenario Planner Toggle & Prefill Bridge
  const [showScenarioPlanner, setShowScenarioPlanner] = useState<boolean>(false);
  const [prefillRequest, setPrefillRequest] = useState<LoanApplicationPrefillRequest | null>(null);

  // Detail & Repayment Modals
  const [detailLoan, setDetailLoan] = useState<LoanFacility | null>(null);
  const [isRefreshingDetail, setIsRefreshingDetail] = useState<boolean>(false);
  const [repayLoan, setRepayLoan] = useState<LoanFacility | null>(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch('/api/loans/overview', {
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to load your credit overview.');
      }
      setOverview(payload.data as CustomerLoansOverview);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load your credit overview.';
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const summary = useMemo(
    () => (overview ? summarizeLoansPortfolio(overview) : null),
    [overview]
  );

  const filteredLoans = useMemo(
    () => (overview ? filterLoanFacilities(overview.loans, statusFilter, searchQuery) : []),
    [overview, statusFilter, searchQuery]
  );

  const repaymentHistory = useMemo(
    () => (overview ? collectLoanRepaymentHistory(overview.loans) : []),
    [overview]
  );

  const openFacilityDetail = useCallback(async (loan: LoanFacility) => {
    setDetailLoan(loan);
    setIsRefreshingDetail(true);
    try {
      const res = await apiFetch(`/api/loans/${loan.id}`, {
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = await res.json();
      if (res.ok && payload?.success && payload?.data) {
        setDetailLoan(payload.data as LoanFacility);
      }
    } catch {
      // Retain hydrated loan data already shown in modal
    } finally {
      setIsRefreshingDetail(false);
    }
  }, []);

  const handleOpenRepayModal = useCallback((loan: LoanFacility) => {
    setDetailLoan(null);
    setRepayLoan(loan);
  }, []);

  const handleApplicationSubmitted = useCallback(
    (createdLoan: LoanFacility) => {
      setNotice({
        variant: 'success',
        text: `Application ${createdLoan.reference} has been submitted for Credit Underwriting review.`,
      });
      loadOverview();
    },
    [loadOverview]
  );

  const handleRepaymentPosted = useCallback(
    (updatedLoan: LoanFacility) => {
      setNotice({
        variant: 'success',
        text:
          updatedLoan.status === 'REPAID'
            ? `Facility ${updatedLoan.reference} has been repaid in full.`
            : `Repayment posted to ${updatedLoan.reference}. Remaining balance: ${formatKoboToNgn(
                updatedLoan.totalOutstandingKobo
              )}.`,
      });
      loadOverview();
    },
    [loadOverview]
  );

  const handleApplyCalculatorTerms = useCallback(
    (params: { productCode?: LoanProductCode; principalNgn: number; tenorMonths: number }) => {
      setPrefillRequest({
        nonce: Date.now(),
        productCode: params.productCode,
        principalNgn: params.principalNgn,
        tenorMonths: params.tenorMonths,
      });
      setShowScenarioPlanner(false);
      const target = document.getElementById('loan-application-section');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    []
  );

  const spotlightLoan = summary?.activeLoan ?? summary?.pendingLoan ?? null;

  return (
    <AppShell activeTab="loans">
      <div className="w-full min-w-0 space-y-5 sm:space-y-6">
        {/* Page Header */}
        <PageHeader
          eyebrow="CREDIT & LOANS"
          title="Credit & Loans"
          subtitle="Structured NGN credit with upfront fixed-rate disclosure, deterministic KYC eligibility, underwriting review, and direct wallet repayments."
          actions={
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-[44px]"
              onClick={loadOverview}
              isLoading={isLoading}
              leftIcon={<RefreshCw className="w-4 h-4" />}
            >
              Refresh
            </Button>
          }
        />

        {/* Transient Notice Banner */}
        {notice && (
          <AlertBanner variant={notice.variant} onDismiss={() => setNotice(null)}>
            {notice.text}
          </AlertBanner>
        )}

        {/* Initial Loading Skeleton */}
        {isLoading && !overview ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((idx) => (
                <Card key={idx} padding="md">
                  <LoadingState variant="skeleton" rows={2} compact />
                </Card>
              ))}
            </div>
            <Card padding="lg">
              <LoadingState variant="skeleton" rows={5} label="Loading your credit workspace…" />
            </Card>
          </div>
        ) : loadError && !overview ? (
          <EmptyState
            icon={<HandCoins className="w-6 h-6 text-rose-500" />}
            title="Unable to Load Credit Workspace"
            description={loadError}
            action={
              <Button
                type="button"
                variant="primary"
                className="min-h-[44px]"
                onClick={loadOverview}
                leftIcon={<RefreshCw className="w-4 h-4" />}
              >
                Try Again
              </Button>
            }
          />
        ) : overview && summary ? (
          <>
            {/* Portfolio KPI Strip */}
            <LoansPortfolioKpiGrid summary={summary} />

            {/* Prerequisite / Eligibility Blockers */}
            {overview.eligibility.blockers.length > 0 && (
              <AlertBanner
                variant="warning"
                title="Before submitting a new credit application"
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    {overview.eligibility.kycTier === 'TIER_0' && (
                      <Link
                        to="/app/kyc"
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg bg-[#0046AD] text-white text-xs font-semibold hover:bg-[#00388A] transition-colors whitespace-nowrap"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Complete KYC</span>
                      </Link>
                    )}
                    {!overview.eligibility.hasActiveWallet && (
                      <Link
                        to="/app/wallet"
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg bg-[#001B40] text-white text-xs font-semibold hover:bg-[#06285A] transition-colors whitespace-nowrap"
                      >
                        <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Activate Wallet</span>
                      </Link>
                    )}
                  </div>
                }
              >
                <ul className="space-y-1">
                  {overview.eligibility.blockers.map((blocker) => (
                    <li key={blocker}>• {blocker}</li>
                  ))}
                </ul>
              </AlertBanner>
            )}

            {/* Open Facility Spotlight (Active or Pending Review) */}
            {spotlightLoan && (
              <Card
                variant={spotlightLoan.status === 'ACTIVE' ? 'brand' : 'default'}
                padding="lg"
                className="space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                  <div className="flex items-start gap-4 min-w-0">
                    {spotlightLoan.status === 'ACTIVE' && (
                      <CircularProgress
                        value={getLoanRepaymentProgressPercent(spotlightLoan)}
                        size={68}
                        strokeWidth={5}
                        tone="gold"
                        onDark
                        ariaLabel={`Facility ${spotlightLoan.reference} repayment progress`}
                      />
                    )}
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={
                            spotlightLoan.status === 'ACTIVE' ? 'amber' : getLoanStatusBadgeVariant(spotlightLoan.status)
                          }
                          size="sm"
                        >
                          {formatLoanStatusLabel(spotlightLoan.status)}
                        </Badge>
                        <span
                          className={`text-xs font-mono font-semibold ${
                            spotlightLoan.status === 'ACTIVE'
                              ? 'text-slate-300'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {spotlightLoan.reference}
                        </span>
                      </div>

                      <h2
                        className={`font-display text-lg sm:text-xl font-bold tracking-tight ${
                          spotlightLoan.status === 'ACTIVE'
                            ? 'text-white'
                            : 'text-[#001B40] dark:text-white'
                        }`}
                      >
                        {spotlightLoan.productName} ·{' '}
                        <span className="font-mono tabular-nums">
                          {spotlightLoan.status === 'ACTIVE'
                            ? formatKoboToNgn(spotlightLoan.totalOutstandingKobo)
                            : formatKoboToNgn(spotlightLoan.principalKobo)}
                        </span>
                      </h2>

                      <p
                        className={`text-xs leading-relaxed ${
                          spotlightLoan.status === 'ACTIVE'
                            ? 'text-slate-300'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {spotlightLoan.status === 'ACTIVE' ? (
                          <>
                            Remaining obligation across {spotlightLoan.tenorMonths} months · Next due{' '}
                            <strong className="text-white">
                              {formatLoanDate(spotlightLoan.nextDueDate)}
                            </strong>{' '}
                            · Paid{' '}
                            <span className="font-mono tabular-nums">
                              {formatKoboToNgn(
                                spotlightLoan.principalPaidKobo + spotlightLoan.interestPaidKobo
                              )}
                            </span>{' '}
                            of{' '}
                            <span className="font-mono tabular-nums">
                              {formatKoboToNgn(spotlightLoan.totalRepayableKobo)}
                            </span>
                          </>
                        ) : (
                          <>
                            Submitted {formatLoanDate(spotlightLoan.createdAt)} · Estimated total
                            repayable{' '}
                            <span className="font-mono tabular-nums font-semibold">
                              {formatKoboToNgn(spotlightLoan.totalRepayableKobo)}
                            </span>{' '}
                            if approved · Under manual Credit Underwriting review.
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {spotlightLoan.status === 'ACTIVE' && (
                      <Button
                        type="button"
                        variant="accent"
                        className="min-h-[44px]"
                        onClick={() => handleOpenRepayModal(spotlightLoan)}
                        leftIcon={<HandCoins className="w-4 h-4" />}
                      >
                        Make Repayment
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant={spotlightLoan.status === 'ACTIVE' ? 'secondary' : 'primary'}
                      className="min-h-[44px]"
                      onClick={() => openFacilityDetail(spotlightLoan)}
                      leftIcon={<Eye className="w-4 h-4" />}
                    >
                      {spotlightLoan.status === 'ACTIVE'
                        ? 'View Schedule & Details'
                        : 'Inspect Application'}
                    </Button>
                  </div>
                </div>
              </Card>
            )}

            {/* Primary 12-Column Lending Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left: Guided Application Flow (or Single-Open-Facility Policy Card) */}
              <div className="lg:col-span-7 xl:col-span-8 min-w-0">
                {overview.eligibility.hasOpenLoan && spotlightLoan ? (
                  <Card id="loan-application-section" padding="lg" className="space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white">
                          One Open Credit Facility Policy
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          New credit applications are unlocked once your current open facility is fully repaid or resolved.
                        </p>
                      </div>
                      <Badge variant={getLoanStatusBadgeVariant(spotlightLoan.status)}>
                        {formatLoanStatusLabel(spotlightLoan.status)}
                      </Badge>
                    </div>

                    <AlertBanner variant="info" title="Why new applications are paused">
                      {spotlightLoan.status === 'ACTIVE'
                        ? `Facility ${spotlightLoan.reference} currently has an outstanding balance of ${formatKoboToNgn(
                            spotlightLoan.totalOutstandingKobo
                          )}. Complete repayment to apply for another facility.`
                        : `Application ${spotlightLoan.reference} is awaiting Credit Underwriting review. ${LOAN_LENDING_DISCLOSURES.cancellationPolicyNotice}`}
                    </AlertBanner>

                    <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-3.5">
                        <dt className="text-slate-500 dark:text-slate-400">Reference</dt>
                        <dd className="mt-1 font-mono font-bold text-[#001B40] dark:text-white">
                          {spotlightLoan.reference}
                        </dd>
                      </div>
                      <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-3.5">
                        <dt className="text-slate-500 dark:text-slate-400">Product &amp; Rate</dt>
                        <dd className="mt-1 font-semibold text-[#001B40] dark:text-white">
                          {spotlightLoan.productName} ({formatBpsPercent(spotlightLoan.monthlyRateBps)}/mo)
                        </dd>
                      </div>
                      <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-3.5">
                        <dt className="text-slate-500 dark:text-slate-400">Next Due / Submitted</dt>
                        <dd className="mt-1 font-semibold text-[#001B40] dark:text-white">
                          {spotlightLoan.nextDueDate
                            ? formatLoanDate(spotlightLoan.nextDueDate)
                            : formatLoanDate(spotlightLoan.createdAt)}
                        </dd>
                      </div>
                    </dl>

                    <div className="flex flex-wrap items-center gap-2.5 pt-2">
                      {spotlightLoan.status === 'ACTIVE' && (
                        <Button
                          type="button"
                          variant="primary"
                          className="min-h-[44px]"
                          onClick={() => handleOpenRepayModal(spotlightLoan)}
                          leftIcon={<HandCoins className="w-4 h-4" />}
                        >
                          Repay from NGN Wallet
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-[44px]"
                        onClick={() => openFacilityDetail(spotlightLoan)}
                        leftIcon={<Eye className="w-4 h-4" />}
                      >
                        View Schedule &amp; Details
                      </Button>
                    </div>
                  </Card>
                ) : (
                  <LoanApplicationFlow
                    eligibility={overview.eligibility}
                    products={overview.products}
                    prefillRequest={prefillRequest}
                    onApplicationSubmitted={handleApplicationSubmitted}
                    onInspectLoan={openFacilityDetail}
                    onRefreshPortfolio={loadOverview}
                  />
                )}
              </div>

              {/* Right Rail: Eligibility & Honest Lending Policy + Scenario Planner Launcher */}
              <div className="lg:col-span-5 xl:col-span-4 space-y-5 min-w-0">
                <Card padding="md" className="space-y-4">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#001B40] dark:text-white">
                      Eligibility &amp; Lending Standards
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Deterministic rules enforced by the Beyond Financials credit engine.
                    </p>
                  </div>

                  <dl className="space-y-2.5 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">KYC Verification</dt>
                      <dd className="font-bold text-[#001B40] dark:text-white">
                        {formatTierShort(overview.eligibility.kycTier)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">NGN Wallet</dt>
                      <dd
                        className={`font-semibold ${
                          overview.eligibility.hasActiveWallet
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {overview.eligibility.hasActiveWallet ? 'Active & Ready' : 'Not Active'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Affordability Ceiling</dt>
                      <dd className="font-mono tabular-nums font-semibold text-[#001B40] dark:text-white">
                        Max 60.00% Monthly DTI
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Repayment Channel</dt>
                      <dd className="font-semibold text-[#001B40] dark:text-white">
                        Manual NGN Wallet (₦0 fee)
                      </dd>
                    </div>
                  </dl>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Important Disclosures
                    </p>
                    <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      <li>• {LOAN_LENDING_DISCLOSURES.underwritingNotice}</li>
                      <li>• {LOAN_LENDING_DISCLOSURES.rateStructureNotice}</li>
                      <li>• {LOAN_LENDING_DISCLOSURES.repaymentPolicyNotice}</li>
                      <li>• {LOAN_LENDING_DISCLOSURES.cancellationPolicyNotice}</li>
                      <li>• {LOAN_LENDING_DISCLOSURES.eligibilityNotice}</li>
                    </ul>
                  </div>
                </Card>

                {/* Optional Illustrative Scenario Planner Launcher */}
                <Card padding="md" className="space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#0046AD]/10 dark:bg-blue-500/15 text-[#0046AD] dark:text-blue-300 flex items-center justify-center shrink-0">
                      <Calculator className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-sm font-bold text-[#001B40] dark:text-white">
                        Illustrative Scenario Planner
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        Model custom amounts, tenors, and flat vs. reducing-balance estimates. Estimates only — official quotes come from the server above.
                      </p>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    fullWidth
                    className="min-h-[44px]"
                    onClick={() => setShowScenarioPlanner((prev) => !prev)}
                    rightIcon={
                      showScenarioPlanner ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )
                    }
                  >
                    {showScenarioPlanner ? 'Hide Scenario Planner' : 'Open Scenario Planner'}
                  </Button>
                </Card>
              </div>
            </div>

            {/* Full-Width Optional Illustrative Scenario Planner (when expanded) */}
            {showScenarioPlanner && (
              <div className="space-y-2">
                <AlertBanner variant="info" title="Illustrative Client-Side Estimates">
                  Adjusting custom rates or reducing-balance mode is for planning only. Official Beyond Financials loan applications use fixed flat monthly product rates verified by the server.
                </AlertBanner>
                <LoanRepaymentCalculator
                  products={overview.products}
                  selectedProductCode={
                    overview.eligibility.eligibleProductCodes[0] ?? 'PERSONAL_FLEX'
                  }
                  onApplyToForm={
                    overview.eligibility.hasOpenLoan ? undefined : handleApplyCalculatorTerms
                  }
                />
              </div>
            )}

            {/* Tabbed Credit Facilities & Repayment History Section */}
            <Card padding="none" className="overflow-hidden">
              <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Credit records view"
                  className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 self-start"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeLedgerTab === 'facilities'}
                    onClick={() => setActiveLedgerTab('facilities')}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      activeLedgerTab === 'facilities'
                        ? 'bg-white dark:bg-[#0C172B] text-[#001B40] dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                    }`}
                  >
                    Credit Facilities ({overview.loans.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeLedgerTab === 'repayments'}
                    onClick={() => setActiveLedgerTab('repayments')}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      activeLedgerTab === 'repayments'
                        ? 'bg-white dark:bg-[#0C172B] text-[#001B40] dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                    }`}
                  >
                    Repayment History ({repaymentHistory.length})
                  </button>
                </div>

                <Link
                  to="/app/statements"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0046AD] dark:text-blue-400 hover:underline min-h-[36px] self-start sm:self-auto"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Full Account Statements</span>
                </Link>
              </div>

              {/* TAB 1: CREDIT FACILITIES */}
              {activeLedgerTab === 'facilities' && (
                <div className="p-5 sm:p-6 space-y-4">
                  {overview.loans.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-7 md:col-span-8">
                        <Input
                          id="loans-search"
                          aria-label="Search credit facilities"
                          type="text"
                          placeholder="Search by reference, product, or purpose…"
                          leftAdornment={<Search className="w-4 h-4 text-slate-400" />}
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                        />
                      </div>
                      <div className="sm:col-span-5 md:col-span-4">
                        <Select
                          id="loans-status-filter"
                          aria-label="Filter facilities by status"
                          value={statusFilter}
                          onChange={(e) =>
                            setStatusFilter(e.target.value as LoanFacilityStatusFilter)
                          }
                          options={[...STATUS_FILTER_OPTIONS]}
                        />
                      </div>
                    </div>
                  )}

                  {overview.loans.length === 0 ? (
                    <EmptyState
                      compact
                      icon={<HandCoins className="w-5 h-5" />}
                      title="No credit facilities yet"
                      description="Select an eligible product above to review upfront server-quoted costs and submit your first credit application."
                    />
                  ) : filteredLoans.length === 0 ? (
                    <EmptyState
                      compact
                      icon={<Search className="w-5 h-5" />}
                      title="No facilities match your filter"
                      description="Clear your search or switch the status filter to view all credit facilities."
                      action={
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-[40px]"
                          onClick={() => {
                            setStatusFilter('ALL');
                            setSearchQuery('');
                          }}
                        >
                          Reset Filters
                        </Button>
                      }
                    />
                  ) : (
                    <>
                      {/* Desktop Facilities Table */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                              <th className="py-2.5 pr-3 text-left font-semibold">Facility</th>
                              <th className="py-2.5 px-3 text-left font-semibold">Status</th>
                              <th className="py-2.5 px-3 text-right font-semibold">Principal</th>
                              <th className="py-2.5 px-3 text-right font-semibold">Remaining</th>
                              <th className="py-2.5 px-3 text-left font-semibold">Next Due</th>
                              <th className="py-2.5 pl-3 text-right font-semibold">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {filteredLoans.map((loan) => (
                              <tr
                                key={loan.id}
                                className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                              >
                                <td className="py-3.5 pr-3">
                                  <p className="font-bold text-[#001B40] dark:text-white">
                                    {loan.productName}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                                    {loan.reference} · {loan.tenorMonths} mo ·{' '}
                                    {formatBpsPercent(loan.monthlyRateBps)}/mo
                                  </p>
                                </td>
                                <td className="py-3.5 px-3 whitespace-nowrap">
                                  <Badge variant={getLoanStatusBadgeVariant(loan.status)} size="sm">
                                    {formatLoanStatusLabel(loan.status)}
                                  </Badge>
                                </td>
                                <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                                  {formatKoboToNgn(loan.principalKobo)}
                                </td>
                                <td className="py-3.5 px-3 text-right font-mono tabular-nums font-bold text-[#0046AD] dark:text-blue-400 whitespace-nowrap">
                                  {loan.status === 'ACTIVE'
                                    ? formatKoboToNgn(loan.totalOutstandingKobo)
                                    : loan.status === 'REPAID'
                                      ? formatKoboToNgn(0)
                                      : '—'}
                                </td>
                                <td className="py-3.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                  {loan.nextDueDate ? (
                                    <span className="inline-flex items-center gap-1">
                                      <Calendar className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                                      {formatLoanDate(loan.nextDueDate)}
                                    </span>
                                  ) : (
                                    formatLoanDate(loan.createdAt)
                                  )}
                                </td>
                                <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-2">
                                    {loan.status === 'ACTIVE' && (
                                      <Button
                                        type="button"
                                        variant="primary"
                                        size="sm"
                                        className="min-h-[38px]"
                                        onClick={() => handleOpenRepayModal(loan)}
                                      >
                                        Repay
                                      </Button>
                                    )}
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="min-h-[38px]"
                                      onClick={() => openFacilityDetail(loan)}
                                    >
                                      View Details
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Stacked Facility Cards */}
                      <div className="md:hidden space-y-3">
                        {filteredLoans.map((loan) => (
                          <div
                            key={loan.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#081020] p-4 space-y-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-[#001B40] dark:text-white">
                                  {loan.productName}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                                  {loan.reference} · {loan.tenorMonths} mo
                                </p>
                              </div>
                              <Badge variant={getLoanStatusBadgeVariant(loan.status)} size="sm">
                                {formatLoanStatusLabel(loan.status)}
                              </Badge>
                            </div>

                            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                              <div>
                                <span className="text-slate-500 dark:text-slate-400 block">
                                  Principal
                                </span>
                                <span className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                                  {formatKoboToNgn(loan.principalKobo)}
                                </span>
                              </div>
                              <div className="text-right">
                                <span className="text-slate-500 dark:text-slate-400 block">
                                  Remaining
                                </span>
                                <span className="font-mono tabular-nums font-bold text-[#0046AD] dark:text-blue-400">
                                  {loan.status === 'ACTIVE'
                                    ? formatKoboToNgn(loan.totalOutstandingKobo)
                                    : loan.status === 'REPAID'
                                      ? formatKoboToNgn(0)
                                      : '—'}
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {loan.status === 'ACTIVE' && (
                                <Button
                                  type="button"
                                  variant="primary"
                                  size="sm"
                                  className="min-h-[44px] flex-1"
                                  onClick={() => handleOpenRepayModal(loan)}
                                >
                                  Repay
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="min-h-[44px] flex-1"
                                onClick={() => openFacilityDetail(loan)}
                              >
                                View Details
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 2: REPAYMENT HISTORY */}
              {activeLedgerTab === 'repayments' && (
                <div className="p-5 sm:p-6">
                  {repaymentHistory.length === 0 ? (
                    <EmptyState
                      compact
                      icon={<FileText className="w-5 h-5" />}
                      title="No repayments posted yet"
                      description="Once you make a repayment from your NGN wallet toward an active facility, the ledger receipt and allocation breakdown will appear here."
                    />
                  ) : (
                    <>
                      {/* Desktop Repayments Table */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                              <th className="py-2.5 pr-3 text-left font-semibold">Date &amp; Time</th>
                              <th className="py-2.5 px-3 text-left font-semibold">Facility</th>
                              <th className="py-2.5 px-3 text-left font-semibold">Ledger Ref</th>
                              <th className="py-2.5 px-3 text-right font-semibold">Interest</th>
                              <th className="py-2.5 px-3 text-right font-semibold">Principal</th>
                              <th className="py-2.5 pl-3 text-right font-semibold">Total Paid</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                            {repaymentHistory.map((rep) => (
                              <tr key={rep.id}>
                                <td className="py-3 pr-3 font-sans text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                  {formatLoanDateTime(rep.createdAt)}
                                </td>
                                <td className="py-3 px-3 font-sans">
                                  <span className="font-bold text-[#001B40] dark:text-white">
                                    {rep.loanReference}
                                  </span>
                                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                    {rep.productName}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-[11px] text-slate-500 dark:text-slate-400">
                                  {rep.ledgerTransactionId}
                                </td>
                                <td className="py-3 px-3 text-right text-amber-700 dark:text-amber-400">
                                  {formatKoboToNgn(rep.interestPaidKobo)}
                                </td>
                                <td className="py-3 px-3 text-right text-slate-700 dark:text-slate-300">
                                  {formatKoboToNgn(rep.principalPaidKobo)}
                                </td>
                                <td className="py-3 pl-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                                  {formatKoboToNgn(rep.amountKobo)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Stacked Repayments */}
                      <div className="md:hidden space-y-3">
                        {repaymentHistory.map((rep) => (
                          <div
                            key={rep.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#081020] p-4 space-y-2 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-bold text-[#001B40] dark:text-white">
                                  {rep.loanReference} · {rep.productName}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {formatLoanDateTime(rep.createdAt)}
                                </p>
                              </div>
                              <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                                {formatKoboToNgn(rep.amountKobo)}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              Interest {formatKoboToNgn(rep.interestPaidKobo)} · Principal{' '}
                              {formatKoboToNgn(rep.principalPaidKobo)}
                            </p>
                            <p className="text-[11px] font-mono text-slate-400 truncate">
                              Ref: {rep.ledgerTransactionId}
                            </p>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </Card>
          </>
        ) : null}

        {/* Facility Detail & Schedule Modal */}
        <LoanFacilityDetailModal
          loan={detailLoan}
          isOpen={Boolean(detailLoan)}
          isRefreshing={isRefreshingDetail}
          onClose={() => setDetailLoan(null)}
          onStartRepayment={handleOpenRepayModal}
        />

        {/* Guided Wallet Repayment Modal */}
        <LoanRepaymentModal
          loan={repayLoan}
          isOpen={Boolean(repayLoan)}
          hasActiveWallet={Boolean(overview?.eligibility.hasActiveWallet)}
          walletBalanceKobo={overview?.eligibility.walletBalanceKobo ?? 0}
          walletAccountNumber={overview?.eligibility.walletAccountNumber ?? null}
          onClose={() => setRepayLoan(null)}
          onRepaymentPosted={handleRepaymentPosted}
          onRefreshPortfolio={loadOverview}
        />
      </div>
    </AppShell>
  );
};
