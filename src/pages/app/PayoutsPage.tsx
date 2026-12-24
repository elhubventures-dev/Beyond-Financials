/**
 * Beyond Financials - Customer External Bank Payouts & Treasury Settlement Page
 * Route: /app/payouts
 *
 * Phase 3B Redesign:
 * - Preserves all authoritative backend contracts (`GET /api/payments/rail-status`,
 *   `GET /api/wallet/overview`, `GET /api/payments/payouts`, `POST /api/payments/payouts`)
 * - Guided 3-step external bank payout request journey + honest Treasury settlement review
 * - Live searchable, status-filterable Payout Requests & Tracking desk
 * - Strictly separates Pending Request Acknowledgements, Confirmed Settlement Receipts,
 *   and Treasury Rejection/Refund Notices
 * - Full light & dark mode parity and dedicated desktop/mobile ergonomics
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from '../../components/app/AppShell';
import { ExternalPayoutFlow } from '../../components/app/payouts/ExternalPayoutFlow';
import { PayoutDetailModal } from '../../components/app/payouts/PayoutDetailModal';
import { useAuth } from '../../providers/AuthProvider';
import { apiFetch } from '../../utils/apiSession';
import { Link } from '../../router/Router';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingState } from '../../components/ui/LoadingState';
import { KpiGrid, StatCard } from '../../components/ui/StatCard';
import { formatKoboToNgn, WalletOverview } from '../../types/ledger';
import { formatNgnAmount, formatTierShort } from '../../types/kyc';
import { PaymentRailStatus, PayoutRequest } from '../../types/savingsPayments';
import {
  PayoutHistoryStatusFilter,
  filterPayoutHistory,
  getPayoutStatusMeta,
  maskNubanAccountNumber,
  summarizePayoutQueue,
} from '../../utils/payoutViewModel';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileText,
  Landmark,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Wallet,
  X,
} from 'lucide-react';

type PayoutsWorkspaceTab = 'new' | 'history';

function resolveInitialTab(): PayoutsWorkspaceTab {
  if (typeof window === 'undefined') return 'new';
  const param = new URLSearchParams(window.location.search).get('tab');
  return param === 'history' ? 'history' : 'new';
}

export interface PayoutsWorkspaceKpiGridProps {
  walletOverview: WalletOverview;
  railStatus: PaymentRailStatus | null;
  queueSummary: ReturnType<typeof summarizePayoutQueue>;
}

export const PayoutsWorkspaceKpiGrid: React.FC<PayoutsWorkspaceKpiGridProps> = ({
  walletOverview,
  railStatus,
  queueSummary,
}) => (
  <KpiGrid columns={3} label="External payout overview metrics">
    <StatCard
      tone="brand"
      label="Available NGN Balance"
      value={formatKoboToNgn(walletOverview.availableBalanceKobo)}
      badge={
        <Badge variant="blue" size="sm">
          {formatTierShort(walletOverview.kycTier)}
        </Badge>
      }
      icon={<Wallet />}
      subtext={`Daily remaining: ${formatKoboToNgn(walletOverview.dailyOutgoingRemainingKobo)}`}
    />

    <StatCard
      tone="default"
      label="Pending Treasury Queue"
      value={formatKoboToNgn(queueSummary.pendingHoldKobo)}
      badge={
        <Badge variant={queueSummary.pendingCount > 0 ? 'amber' : 'slate'} size="sm">
          {queueSummary.pendingCount} pending
        </Badge>
      }
      icon={<Clock />}
      subtext={`${queueSummary.settledCount} settled · ${queueSummary.rejectedCount} rejected`}
    />

    <StatCard
      tone="default"
      label="External Payout Tariff"
      value={railStatus ? formatKoboToNgn(railStatus.externalPayoutFeeKobo) : 'Unavailable'}
      badge={
        <Badge variant="slate" size="sm">
          Authoritative
        </Badge>
      }
      icon={<Landmark />}
      subtext={`Single-tx max: ${formatNgnAmount(walletOverview.kycLimits.singleTransactionLimitNgn)}`}
    />
  </KpiGrid>
);

export const PayoutsPage: React.FC = () => {
  const { user } = useAuth();
  const [railStatus, setRailStatus] = useState<PaymentRailStatus | null>(null);
  const [walletOverview, setWalletOverview] = useState<WalletOverview | null>(null);
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Workspace tabs & tracking filters
  const [activeTab, setActiveTab] = useState<PayoutsWorkspaceTab>(resolveInitialTab);
  const [statusFilter, setStatusFilter] = useState<PayoutHistoryStatusFilter>('ALL');
  const [historySearch, setHistorySearch] = useState('');
  const [selectedPayout, setSelectedPayout] = useState<PayoutRequest | null>(null);

  const loadData = useCallback(async (opts?: { silent?: boolean }) => {
    if (opts?.silent) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setLoadError(null);

    try {
      const [railRes, walletRes, payoutsRes] = await Promise.all([
        apiFetch('/api/payments/rail-status', { credentials: 'include' }),
        apiFetch('/api/wallet/overview', { credentials: 'include' }),
        apiFetch('/api/payments/payouts?limit=50', { credentials: 'include' }),
      ]);
      const [railJson, walletJson, payoutsJson] = await Promise.all([
        railRes.json().catch(() => null),
        walletRes.json().catch(() => null),
        payoutsRes.json().catch(() => null),
      ]);

      if (railRes.ok && railJson?.success) {
        setRailStatus(railJson.data);
      }
      if (walletRes.ok && walletJson?.success) {
        setWalletOverview(walletJson.data);
      }
      if (payoutsRes.ok && payoutsJson?.success) {
        setPayouts(Array.isArray(payoutsJson.data?.payouts) ? payoutsJson.data.payouts : []);
      }

      if (!railRes.ok && !walletRes.ok) {
        throw new Error(
          walletJson?.message || railJson?.message || 'Unable to load external payout rail data.'
        );
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load external payout rail data.'
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      loadData();
    }
  }, [user, loadData]);

  const handlePayoutQueued = useCallback(
    (createdPayout: PayoutRequest, updatedOverview?: WalletOverview) => {
      if (updatedOverview) {
        setWalletOverview(updatedOverview);
      }
      setPayouts((prev) => {
        const exists = prev.some((p) => p.id === createdPayout.id);
        return exists
          ? prev.map((p) => (p.id === createdPayout.id ? createdPayout : p))
          : [createdPayout, ...prev];
      });
    },
    []
  );

  const queueSummary = useMemo(() => summarizePayoutQueue(payouts), [payouts]);
  const filteredPayouts = useMemo(
    () => filterPayoutHistory(payouts, statusFilter, historySearch),
    [payouts, statusFilter, historySearch]
  );

  const accountHolderName = user ? `${user.firstName} ${user.lastName}`.trim() : 'Account Holder';
  const hasHistoryFilters = statusFilter !== 'ALL' || historySearch.trim().length > 0;

  const railStatusBanner = railStatus ? (
    <AlertBanner
      variant={railStatus.externalFundingEnabled ? 'info' : 'warning'}
      title={
        railStatus.externalFundingEnabled
          ? `Settlement Rail Connected (${railStatus.provider.toUpperCase()}) · Treasury Payout Oversight`
          : 'External Settlement Rail: Treasury-Managed Pre-Launch Queue'
      }
    >
      {railStatus.notice}
    </AlertBanner>
  ) : null;

  return (
    <AppShell activeTab="payouts">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Treasury-Reviewed Bank Withdrawals"
          title="External Bank Payouts"
          subtitle="Queue Nigerian bank withdrawals backed by suspense custody and track Treasury settlement references."
          actionsClassName="hidden lg:flex"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/app/wallet"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C172B] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-[#001B40] dark:text-slate-100 transition-colors"
              >
                <Wallet className="w-4 h-4 text-[#0046AD] dark:text-blue-400" />
                <span>Internal Transfers</span>
              </Link>
              <Link
                to="/app/statements"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C172B] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-[#001B40] dark:text-slate-100 transition-colors"
              >
                <FileText className="w-4 h-4 text-[#0046AD] dark:text-blue-400" />
                <span>Statements</span>
              </Link>
              <Button
                type="button"
                variant="outline"
                size="md"
                isLoading={isRefreshing}
                onClick={() => loadData({ silent: true })}
                leftIcon={<RefreshCw className="w-4 h-4" />}
              >
                Refresh
              </Button>
            </div>
          }
        />

        {loadError && (
          <AlertBanner
            variant="error"
            title="Unable to Sync Payment Rail"
            onDismiss={() => setLoadError(null)}
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => loadData()}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
              >
                Retry
              </Button>
            }
          >
            {loadError}
          </AlertBanner>
        )}

        {isLoading ? (
          <>
            {railStatusBanner}
            <Card padding="lg">
              <LoadingState label="Loading external bank payout rail and wallet overview..." />
            </Card>
          </>
        ) : !walletOverview?.wallet ? (
          /* Wallet Prerequisite Gate */
          <>
            {railStatusBanner}
            <Card padding="lg" className="max-w-2xl mx-auto text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800/70 text-[#0046AD] dark:text-blue-400 flex items-center justify-center mx-auto">
                <Building2 className="w-7 h-7" aria-hidden="true" />
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#001B40] dark:text-white">
                Activate Your NGN Wallet First
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-lg mx-auto">
                Complete Tier 1 KYC and activate your Beyond Financials NGN ledger wallet before
                queuing external Nigerian bank payout requests.
              </p>
              <div className="pt-2">
                <Link
                  to="/app/wallet"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0046AD] hover:bg-[#00388A] text-white text-sm font-bold transition-colors"
                >
                  <span>Open Wallet &amp; Activation</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </Card>
          </>
        ) : (
          /* Active Payouts Workspace
             Mobile order: Available NGN Balance -> New Bank Payout / Payout Requests -> Secondary KPIs -> Rail Notice
             Desktop (lg+) order: Rail Notice -> 3-card KPI Strip -> New Bank Payout / Payout Requests */
          <div className="flex flex-col gap-6">
            {/* Authoritative Settlement Rail Status Banner: Top on desktop, bottom on mobile */}
            {railStatusBanner && <div className="order-4 lg:order-1">{railStatusBanner}</div>}

            {/* Desktop Top Summary Strip: Wallet Balance, Pending Treasury Queue, Settlement Tariff */}
            <div className="hidden lg:block lg:order-2">
              <PayoutsWorkspaceKpiGrid
                walletOverview={walletOverview}
                railStatus={railStatus}
                queueSummary={queueSummary}
              />
            </div>

            {/* Mobile Primary Balance Card: First under page header */}
            <div className="lg:hidden order-1">
              <StatCard
                tone="brand"
                label="Available NGN Balance"
                value={formatKoboToNgn(walletOverview.availableBalanceKobo)}
                badge={
                  <Badge variant="blue" size="sm">
                    {formatTierShort(walletOverview.kycTier)}
                  </Badge>
                }
                icon={<Wallet />}
                subtext={`Daily remaining: ${formatKoboToNgn(walletOverview.dailyOutgoingRemainingKobo)}`}
              />
            </div>

            {/* Mobile Secondary KPI Cards: Below payout workspace */}
            <div
              className="lg:hidden order-3 grid grid-cols-1 sm:grid-cols-2 gap-4"
              aria-label="Additional payout overview metrics"
            >
              <StatCard
                tone="default"
                label="Pending Treasury Queue"
                value={formatKoboToNgn(queueSummary.pendingHoldKobo)}
                badge={
                  <Badge variant={queueSummary.pendingCount > 0 ? 'amber' : 'slate'} size="sm">
                    {queueSummary.pendingCount} pending
                  </Badge>
                }
                icon={<Clock />}
                subtext={`${queueSummary.settledCount} settled · ${queueSummary.rejectedCount} rejected`}
              />

              <StatCard
                tone="default"
                label="External Payout Tariff"
                value={
                  railStatus ? formatKoboToNgn(railStatus.externalPayoutFeeKobo) : 'Unavailable'
                }
                badge={
                  <Badge variant="slate" size="sm">
                    Authoritative
                  </Badge>
                }
                icon={<Landmark />}
                subtext={`Single-tx max: ${formatNgnAmount(walletOverview.kycLimits.singleTransactionLimitNgn)}`}
              />
            </div>

            {/* Single-Mounted Payout Workspace: Directly below Available Balance on mobile, below KPI strip on desktop */}
            <div className="order-2 lg:order-3 space-y-6">
              {/* Primary Workspace Tabs */}
              <div
                role="tablist"
                aria-label="External bank payout sections"
                className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-slate-100/90 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800"
              >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'new'}
                onClick={() => setActiveTab('new')}
                className={`min-h-[44px] px-4 sm:px-5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'new'
                    ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                }`}
              >
                <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>New Bank Payout</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'history'}
                onClick={() => setActiveTab('history')}
                className={`min-h-[44px] px-4 sm:px-5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'history'
                    ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                }`}
              >
                <Landmark className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Payout Requests</span>
                <span
                  className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-md text-[11px] font-bold ${
                    activeTab === 'history'
                      ? 'bg-blue-50 text-[#0046AD] dark:bg-white/20 dark:text-white'
                      : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {payouts.length}
                </span>
              </button>
            </div>

            {/* TAB 1: GUIDED EXTERNAL BANK PAYOUT JOURNEY */}
            {activeTab === 'new' && (
              <ExternalPayoutFlow
                overview={walletOverview}
                railStatus={railStatus}
                accountHolderName={accountHolderName}
                isRefreshingRail={isRefreshing}
                onRetryRailStatus={() => loadData({ silent: true })}
                onPayoutQueued={handlePayoutQueued}
                onOpenPayoutDetail={(po) => setSelectedPayout(po)}
                onViewHistory={() => setActiveTab('history')}
              />
            )}

            {/* TAB 2: PAYOUT REQUESTS & TREASURY STATUS TRACKING */}
            {activeTab === 'history' && (
              <Card padding="lg" className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-[#001B40] dark:text-white">
                      Payout Requests &amp; Settlement Tracking
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                      Select any payout request to view its acknowledgement, confirmed bank
                      settlement receipt, or Treasury refund notice.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => setActiveTab('new')}
                    leftIcon={<Send className="w-3.5 h-3.5" />}
                    className="w-full sm:w-auto"
                  >
                    New Payout Request
                  </Button>
                </div>

                {/* Search & Status Filter Bar */}
                {payouts.length > 0 && (
                  <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-0">
                      <Search
                        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={historySearch}
                        onChange={(e) => setHistorySearch(e.target.value)}
                        placeholder="Search by reference, bank, NUBAN, recipient, or bank ref..."
                        aria-label="Search payout requests"
                        className="w-full min-h-[44px] pl-10 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#081020] text-sm text-[#001B40] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                      />
                      {historySearch && (
                        <button
                          type="button"
                          onClick={() => setHistorySearch('')}
                          aria-label="Clear payout search"
                          className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div
                      role="tablist"
                      aria-label="Filter payout requests by status"
                      className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#081020] border border-slate-200/70 dark:border-slate-800 overflow-x-auto"
                    >
                      {(
                        [
                          { id: 'ALL', label: `All (${queueSummary.totalCount})` },
                          { id: 'PENDING_REVIEW', label: `Pending (${queueSummary.pendingCount})` },
                          { id: 'SETTLED', label: `Settled (${queueSummary.settledCount})` },
                          { id: 'REJECTED', label: `Rejected (${queueSummary.rejectedCount})` },
                        ] as Array<{ id: PayoutHistoryStatusFilter; label: string }>
                      ).map((item) => {
                        const active = statusFilter === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setStatusFilter(item.id)}
                            className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-2xs'
                                : 'text-slate-500 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {filteredPayouts.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<Clock className="w-5 h-5" />}
                    title={
                      hasHistoryFilters
                        ? 'No payout requests match your filters'
                        : 'No external bank payouts submitted yet'
                    }
                    description={
                      hasHistoryFilters
                        ? 'Try clearing your search query or switching back to All statuses.'
                        : 'Submitted Nigerian bank payout requests appear here with their live Treasury status, hold ID, and settlement reference once confirmed.'
                    }
                    action={
                      hasHistoryFilters ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setStatusFilter('ALL');
                            setHistorySearch('');
                          }}
                        >
                          Reset filters
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => setActiveTab('new')}
                          leftIcon={<Send className="w-3.5 h-3.5" />}
                        >
                          Start Bank Payout
                        </Button>
                      )
                    }
                  />
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredPayouts.map((po) => {
                      const meta = getPayoutStatusMeta(po.status);
                      return (
                        <button
                          key={po.id}
                          type="button"
                          onClick={() => setSelectedPayout(po)}
                          className="w-full min-h-[76px] text-left py-4 px-2.5 -mx-2.5 rounded-xl hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className={`p-2.5 rounded-xl shrink-0 ${
                                po.status === 'SETTLED'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                                  : po.status === 'REJECTED'
                                    ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400'
                                    : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {po.status === 'SETTLED' ? (
                                <CheckCircle2 className="w-4 h-4" />
                              ) : po.status === 'REJECTED' ? (
                                <RotateCcw className="w-4 h-4" />
                              ) : (
                                <Clock className="w-4 h-4" />
                              )}
                            </div>

                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-bold text-[#001B40] dark:text-white group-hover:text-[#0046AD] dark:group-hover:text-blue-400 transition-colors">
                                  {po.reference}
                                </span>
                                <Badge variant={meta.badgeVariant} size="sm" dot>
                                  {meta.label}
                                </Badge>
                              </div>

                              <div className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                                {po.destinationAccountName}{' '}
                                <span className="font-normal text-slate-500 dark:text-slate-400">
                                  &middot; {po.bankName} (
                                  <span className="font-mono">
                                    {maskNubanAccountNumber(po.destinationAccountNumber)}
                                  </span>
                                  )
                                </span>
                              </div>

                              <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="truncate max-w-[260px]">{po.narration}</span>
                                {po.externalReference && (
                                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                    &middot; Bank Ref: {po.externalReference}
                                  </span>
                                )}
                                {po.rejectionReason && (
                                  <span className="text-rose-700 dark:text-rose-400 truncate max-w-[260px]">
                                    &middot; {po.rejectionReason}
                                  </span>
                                )}
                              </div>

                              <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2 pt-0.5">
                                <span>
                                  {new Date(po.createdAt).toLocaleString('en-NG', {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[#0046AD] dark:text-blue-400 font-semibold">
                                  <FileCheck2 className="w-3 h-3" />
                                  <span>{meta.actionLabel}</span>
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="text-left sm:text-right font-mono tabular-nums shrink-0 pl-12 sm:pl-0">
                            <div className="text-sm sm:text-base font-black text-[#001B40] dark:text-white">
                              {formatKoboToNgn(po.amountKobo)}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Fee: {formatKoboToNgn(po.feeKobo)}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </Card>
            )}
            </div>
          </div>
        )}
      </div>

      {/* Payout Request Acknowledgement / Settlement Receipt / Refund Notice Modal */}
      <PayoutDetailModal
        payout={selectedPayout}
        accountHolderName={accountHolderName}
        isOpen={Boolean(selectedPayout)}
        onClose={() => setSelectedPayout(null)}
      />
    </AppShell>
  );
};
