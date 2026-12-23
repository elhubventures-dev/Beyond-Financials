/**
 * Beyond Financials - Customer Portal Dashboard Overview (Phase 2)
 * Route: /app
 *
 * Implements the redesigned Beyond Financials desktop and dedicated mobile-first
 * customer dashboard backed strictly by authoritative live backend APIs:
 * - GET /api/kyc/status
 * - GET /api/wallet/overview
 * - GET /api/savings/overview
 * - GET /api/loans/overview
 * - GET /api/wealth/analytics?range=7D|30D|90D|1Y
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '../../components/app/AppShell';
import { OnboardingProgressCard } from '../../components/app/OnboardingProgressCard';
import { QuickDepositModal } from '../../components/app/QuickDepositModal';
import { WalletTransactionReceiptModal } from '../../components/app/WalletTransactionReceiptModal';
import { DashboardWalletCard } from '../../components/app/dashboard/DashboardWalletCard';
import { DashboardQuickActions } from '../../components/app/dashboard/DashboardQuickActions';
import { DashboardSummaryCards } from '../../components/app/dashboard/DashboardSummaryCards';
import { DashboardAnalyticsSection } from '../../components/app/dashboard/DashboardAnalyticsSection';
import { DashboardRecentTransactions } from '../../components/app/dashboard/DashboardRecentTransactions';
import { PageHeader } from '../../components/ui/PageHeader';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { UserAvatar } from '../../components/ui/UserAvatar';
import { useAuth } from '../../providers/AuthProvider';
import { apiFetch } from '../../utils/apiSession';
import { Link } from '../../router/Router';
import {
  KycDossier,
  formatKycStatusLabel,
  formatNgnAmount,
  formatTierShort,
} from '../../types/kyc';
import { CustomerStatementEntry, WalletOverview } from '../../types/ledger';
import { SavingsOverview } from '../../types/savingsPayments';
import { CustomerLoansOverview } from '../../types/loans';
import { AnalyticsTimeRange, CustomerWealthAnalytics } from '../../types/wealth';
import {
  computeCashFlowSummary,
  computeLoanSummary,
  computeSavingsSummary,
  computeWealthSummary,
  formatDashboardDate,
  getTimeOfDayGreeting,
} from '../../utils/dashboardViewModel';
import { Bell, ChevronDown, Info, RefreshCw } from 'lucide-react';

const BALANCE_PRIVACY_STORAGE_KEY = 'bf_dashboard_hide_balances';

export const AppDashboardPage: React.FC = () => {
  const { user } = useAuth();

  // Authoritative domain state
  const [kycDossier, setKycDossier] = useState<KycDossier | null>(null);
  const [walletOverview, setWalletOverview] = useState<WalletOverview | null>(null);
  const [savingsOverview, setSavingsOverview] = useState<SavingsOverview | null>(null);
  const [loansOverview, setLoansOverview] = useState<CustomerLoansOverview | null>(null);
  const [analytics, setAnalytics] = useState<CustomerWealthAnalytics | null>(null);

  // Loading & error states (kept granular so partial failures don't blank the screen)
  const [isOverviewLoading, setIsOverviewLoading] = useState<boolean>(true);
  const [isOverviewLoaded, setIsOverviewLoaded] = useState<boolean>(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [analyticsRange, setAnalyticsRange] = useState<AnalyticsTimeRange>('1Y');
  const [isAnalyticsLoading, setIsAnalyticsLoading] = useState<boolean>(true);
  const [isAnalyticsRefreshing, setIsAnalyticsRefreshing] = useState<boolean>(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  // Interactive modals, collapsible mobile tier accordion, & privacy preference
  const [isDepositModalOpen, setIsDepositModalOpen] = useState<boolean>(false);
  const [isTierBannerOpen, setIsTierBannerOpen] = useState<boolean>(false);
  const [selectedReceiptEntry, setSelectedReceiptEntry] =
    useState<CustomerStatementEntry | null>(null);
  const [balancesHidden, setBalancesHidden] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(BALANCE_PRIVACY_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const analyticsReqSeqRef = useRef<number>(0);

  const toggleBalancesHidden = useCallback(() => {
    setBalancesHidden((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(BALANCE_PRIVACY_STORAGE_KEY, String(next));
      } catch {
        // Ignore restricted storage environments
      }
      return next;
    });
  }, []);

  // Load core dashboard overview (KYC, Wallet, Savings, Loans) in a single parallel batch
  const loadCoreOverview = useCallback(async () => {
    if (!user) return;
    setIsOverviewLoading(true);
    setOverviewError(null);

    try {
      const results = await Promise.allSettled([
        apiFetch('/api/kyc/status', { credentials: 'include' }),
        apiFetch('/api/wallet/overview', { credentials: 'include' }),
        apiFetch('/api/savings/overview', { credentials: 'include' }),
        apiFetch('/api/loans/overview', { credentials: 'include' }),
      ]);

      let failedCount = 0;

      const parseJsonIfOk = async <T,>(
        result: PromiseSettledResult<Response>
      ): Promise<T | null> => {
        if (result.status !== 'fulfilled') {
          failedCount += 1;
          return null;
        }
        const res = result.value;
        if (!res.ok) {
          failedCount += 1;
          return null;
        }
        const payload = await res.json().catch(() => null);
        if (payload?.success && payload?.data) {
          return payload.data as T;
        }
        failedCount += 1;
        return null;
      };

      const [kycData, walletData, savingsData, loansData] = await Promise.all([
        parseJsonIfOk<KycDossier>(results[0]),
        parseJsonIfOk<WalletOverview>(results[1]),
        parseJsonIfOk<SavingsOverview>(results[2]),
        parseJsonIfOk<CustomerLoansOverview>(results[3]),
      ]);

      if (kycData) setKycDossier(kycData);
      if (walletData) setWalletOverview(walletData);
      if (savingsData) setSavingsOverview(savingsData);
      if (loansData) setLoansOverview(loansData);

      if (failedCount === results.length) {
        setOverviewError(
          'Unable to reach account services right now. Check your connection and try again.'
        );
      } else if (failedCount > 0) {
        setOverviewError(
          'Some account sections could not be refreshed. Displayed figures reflect the latest available data.'
        );
      }
    } catch {
      setOverviewError('Unexpected error while loading your dashboard overview.');
    } finally {
      setIsOverviewLoading(false);
      setIsOverviewLoaded(true);
    }
  }, [user]);

  // Load cash flow & wealth analytics for the selected timeframe (single source for chart + wealth card + inflows/outflows)
  const loadAnalytics = useCallback(
    async (range: AnalyticsTimeRange, silent = false) => {
      if (!user) return;
      const seq = ++analyticsReqSeqRef.current;
      if (!silent) {
        setIsAnalyticsRefreshing(true);
      }
      setAnalyticsError(null);

      try {
        const res = await apiFetch(
          `/api/wealth/analytics?range=${encodeURIComponent(range)}`,
          { credentials: 'include' }
        );

        if (seq !== analyticsReqSeqRef.current) return;

        if (!res.ok) {
          const errPayload = await res.json().catch(() => null);
          throw new Error(
            errPayload?.message || `Unable to load cash flow analytics (${res.status}).`
          );
        }

        const payload = await res.json();
        if (seq !== analyticsReqSeqRef.current) return;

        if (payload?.success && payload?.data) {
          setAnalytics(payload.data as CustomerWealthAnalytics);
        } else {
          throw new Error('Unexpected analytics response format.');
        }
      } catch (err: unknown) {
        if (seq !== analyticsReqSeqRef.current) return;
        setAnalyticsError(
          err instanceof Error
            ? err.message
            : 'Unable to sync live cash flow and portfolio analytics.'
        );
      } finally {
        if (seq === analyticsReqSeqRef.current) {
          setIsAnalyticsLoading(false);
          setIsAnalyticsRefreshing(false);
        }
      }
    },
    [user]
  );

  // Initial core overview load
  useEffect(() => {
    if (user) {
      loadCoreOverview();
    }
  }, [user, loadCoreOverview]);

  // Initial & range-driven analytics load
  useEffect(() => {
    if (user) {
      loadAnalytics(analyticsRange, false);
    }
  }, [user, analyticsRange, loadAnalytics]);

  const handleWalletUpdated = useCallback(
    (updated: WalletOverview) => {
      setWalletOverview(updated);
      // Keep cash flow chart & wealth totals synchronized after deposit or wallet activation
      loadAnalytics(analyticsRange, true);
    },
    [analyticsRange, loadAnalytics]
  );

  const handleRefreshAll = useCallback(() => {
    loadCoreOverview();
    loadAnalytics(analyticsRange, false);
  }, [loadCoreOverview, loadAnalytics, analyticsRange]);

  // Derived view models (pure & strictly backed by live payloads)
  const savingsSummary = useMemo(
    () => computeSavingsSummary(savingsOverview),
    [savingsOverview]
  );
  const loanSummary = useMemo(() => computeLoanSummary(loansOverview), [loansOverview]);
  const wealthSummary = useMemo(() => computeWealthSummary(analytics), [analytics]);
  const cashFlowSummary = useMemo(
    () => computeCashFlowSummary(analytics, analyticsRange),
    [analytics, analyticsRange]
  );

  if (!user) {
    return <AppShell activeTab="dashboard">{null}</AppShell>;
  }

  const greeting = getTimeOfDayGreeting();
  const formattedToday = formatDashboardDate();
  const fullName = `${user.firstName} ${user.lastName}`.trim();

  const activeTier = kycDossier?.profile.currentTier ?? walletOverview?.kycTier ?? 'TIER_0';
  const kycStatus = kycDossier?.profile.status ?? null;
  const tierLimits = kycDossier?.profile.limits ?? walletOverview?.kycLimits ?? null;
  const kycBadgeVariant =
    kycStatus === 'APPROVED'
      ? 'emerald'
      : kycStatus === 'PENDING_REVIEW'
        ? 'amber'
        : 'blue';

  return (
    <AppShell activeTab="dashboard">
      <div className="space-y-6 md:space-y-7">
        {/* ============================================================ */}
        {/* DESKTOP HEADER (md+) — Does not duplicate AppShell controls  */}
        {/* ============================================================ */}
        <div className="hidden md:block">
          <PageHeader
            title="Dashboard"
            subtitle={`${greeting}, ${fullName} · ${formattedToday}`}
            actions={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRefreshAll}
                isLoading={isOverviewLoading || isAnalyticsRefreshing}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
              >
                Refresh
              </Button>
            }
          />
        </div>

        {/* ============================================================ */}
        {/* MOBILE WELCOME HEADER (<md)                                  */}
        {/* ============================================================ */}
        <header className="md:hidden flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/app/profile"
              aria-label="Open your profile and edit profile picture"
              className="rounded-full shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0046AD] active:scale-95 transition-transform"
            >
              <UserAvatar
                firstName={user.firstName}
                lastName={user.lastName}
                avatarUrl={user.avatarUrl}
                alt={`${fullName} profile picture`}
                className="w-11 h-11 rounded-full bg-[#001B40] dark:bg-[#0046AD] text-white font-display font-bold text-sm shadow-xs"
              />
            </Link>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {greeting}
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-lg font-bold text-[#001B40] dark:text-white tracking-tight truncate">
                  {fullName}
                </h1>
                {kycDossier && (
                  <Badge variant={kycBadgeVariant} size="sm">
                    {formatTierShort(activeTier)}
                  </Badge>
                )}
              </div>
            </div>
          </div>

          <Link
            to="/app/statements?tab=notifications"
            aria-label="Open notifications and alerts"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-[#0046AD] dark:hover:text-blue-400 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]"
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
          </Link>
        </header>

        {/* Partial / Full Overview API Error Notice */}
        {overviewError && (
          <AlertBanner
            variant="warning"
            title="Account data sync notice"
            action={
              <Button type="button" variant="outline" size="sm" onClick={handleRefreshAll}>
                Retry Sync
              </Button>
            }
          >
            {overviewError}
          </AlertBanner>
        )}

        {/* ============================================================ */}
        {/* PRIMARY WALLET OVERVIEW (Desktop Hero + Mobile Compact Card) */}
        {/* ============================================================ */}
        <DashboardWalletCard
          walletOverview={walletOverview}
          kycDossier={kycDossier}
          cashFlow={cashFlowSummary}
          isLoading={isOverviewLoading}
          balancesHidden={balancesHidden}
          onToggleBalancesHidden={toggleBalancesHidden}
          onOpenAddMoney={() => setIsDepositModalOpen(true)}
        />

        {/* ============================================================ */}
        {/* MOBILE ACCOUNT INFORMATION ACCORDION (<md)                   */}
        {/* Hidden once user completes Tier 1 (visible under Profile)    */}
        {/* ============================================================ */}
        {tierLimits && activeTier === 'TIER_0' && (
          <div className="md:hidden">
            <div className="rounded-xl border bg-blue-50/90 dark:bg-blue-950/35 border-blue-200/90 dark:border-blue-800/60 overflow-hidden">
              <button
                type="button"
                onClick={() => setIsTierBannerOpen((prev) => !prev)}
                aria-expanded={isTierBannerOpen}
                aria-controls="mobile-tier-limits-panel"
                className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left cursor-pointer hover:bg-blue-100/50 dark:hover:bg-blue-900/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0046AD]"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Info
                    className="w-5 h-5 shrink-0 text-[#0046AD] dark:text-blue-400"
                    aria-hidden="true"
                  />
                  <span className="text-sm font-semibold leading-snug text-[#001B40] dark:text-blue-100 truncate">
                    {`${formatTierShort(activeTier)} · ${
                      kycStatus ? formatKycStatusLabel(kycStatus) : tierLimits.label
                    }`}
                  </span>
                </span>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 text-[#0046AD] dark:text-blue-400 transition-transform duration-200 ${
                    isTierBannerOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              <div
                id="mobile-tier-limits-panel"
                aria-hidden={!isTierBannerOpen}
                className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                  isTierBannerOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <div className="px-4 pb-4 pl-12 space-y-2.5">
                    <p className="text-sm leading-relaxed text-slate-700 dark:text-blue-200/90">
                      Daily transfer ceiling: {formatNgnAmount(tierLimits.dailyTransactionLimitNgn)} ·
                      Maximum wallet balance: {formatNgnAmount(tierLimits.maxWalletBalanceNgn)}.
                    </p>
                    <div>
                      <Link
                        to="/app/kyc"
                        tabIndex={isTierBannerOpen ? 0 : -1}
                        className="text-xs font-bold text-[#0046AD] dark:text-blue-300 hover:underline inline-flex items-center gap-1"
                      >
                        <span>View tier limits &amp; KYC status</span>
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* QUICK FINANCIAL ACTIONS (Desktop 4-Cards + Mobile 4-Tiles)   */}
        {/* ============================================================ */}
        <DashboardQuickActions hasActiveLoan={loanSummary.state === 'ACTIVE'} />

        {/* Guided Customer Onboarding Checklist (auto-hides when complete) */}
        <OnboardingProgressCard
          user={user}
          kycDossier={kycDossier}
          walletOverview={walletOverview}
          isOverviewLoaded={isOverviewLoaded}
          onWalletActivated={handleWalletUpdated}
          onOpenQuickDeposit={() => setIsDepositModalOpen(true)}
        />

        {/* ============================================================ */}
        {/* LOWER DASHBOARD SECTIONS                                     */}
        {/* Desktop (md+): Financial Overview -> Cash Flow -> Recent Tx  */}
        {/* Mobile (<md):  Recent Tx (latest 2) -> Cash Flow ->          */}
        {/*                Financial Overview -> Wealth Overview         */}
        {/* ============================================================ */}
        <div className="flex flex-col gap-6 md:gap-7">
          {/* FINANCIAL OVERVIEW CARDS (Savings, Active Loan, Wealth) */}
          <div className="order-3 md:order-1 min-w-0">
            <DashboardSummaryCards
              savings={savingsSummary}
              loans={loanSummary}
              wealth={wealthSummary}
              isLoadingOverview={isOverviewLoading}
              isLoadingAnalytics={isAnalyticsLoading}
              balancesHidden={balancesHidden}
            />
          </div>

          {/* FINANCIAL ANALYTICS (Monthly Inflows vs Outflows Chart) */}
          <div className="order-2 md:order-2 min-w-0">
            <DashboardAnalyticsSection
              analytics={analytics}
              cashFlow={cashFlowSummary}
              range={analyticsRange}
              onRangeChange={setAnalyticsRange}
              isLoading={isAnalyticsLoading}
              isRefreshing={isAnalyticsRefreshing}
              errorMessage={analyticsError}
              onRetry={() => loadAnalytics(analyticsRange, false)}
              balancesHidden={balancesHidden}
              onOpenAddMoney={() => setIsDepositModalOpen(true)}
            />
          </div>

          {/* RECENT TRANSACTIONS (Desktop Table + Mobile Latest 2 List) */}
          <div className="order-1 md:order-3 min-w-0">
            <DashboardRecentTransactions
              entries={walletOverview?.recentEntries ?? []}
              hasActiveWallet={Boolean(walletOverview?.wallet)}
              isLoading={isOverviewLoading}
              errorMessage={!walletOverview && overviewError ? overviewError : null}
              balancesHidden={balancesHidden}
              onRetry={loadCoreOverview}
              onSelectEntry={setSelectedReceiptEntry}
              onOpenAddMoney={() => setIsDepositModalOpen(true)}
            />
          </div>
        </div>
      </div>

      {/* Existing Quick Deposit Flow */}
      <QuickDepositModal
        isOpen={isDepositModalOpen}
        onClose={() => setIsDepositModalOpen(false)}
        walletOverview={walletOverview}
        kycDossier={kycDossier}
        balancesHidden={balancesHidden}
        onWalletUpdated={handleWalletUpdated}
      />

      {/* Existing Printable Transaction Receipt Modal */}
      <WalletTransactionReceiptModal
        entry={selectedReceiptEntry}
        accountNumber={walletOverview?.wallet?.accountNumber || ''}
        accountHolderName={fullName}
        isOpen={Boolean(selectedReceiptEntry)}
        onClose={() => setSelectedReceiptEntry(null)}
      />
    </AppShell>
  );
};
