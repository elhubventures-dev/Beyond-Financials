/**
 * Beyond Financials - Utility Bills & Payments Workspace (/app/bills) — Phase 5
 *
 * Customer-facing utility payments workspace strictly wired to existing backend endpoints:
 * - GET    /api/bills/overview
 * - POST   /api/bills/pay (with Idempotency-Key & exact integer amountKobo)
 * - GET    /api/bills/:billId/receipt
 * - POST   /api/bills/saved
 * - DELETE /api/bills/saved/:savedId
 *
 * Honesty & Safety Guarantees:
 * - Clearly discloses internal double-entry ledger settlement + simulated external fulfillment.
 * - Labels customer identifiers as customer-provided (no live external meter/smartcard lookup).
 * - Masks identifiers in saved billers, history rows, and receipts.
 * - Never fabricates unsupported categories or live utility-issued electricity tokens.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  ReceiptText,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tv,
  Wallet,
  Wifi,
  Zap,
} from 'lucide-react';
import { Link } from '../../router/Router';
import { AppShell } from '../../components/app/AppShell';
import { apiFetch } from '../../utils/apiSession';
import { formatKoboToNgn } from '../../types/ledger';
import {
  BillCategory,
  BillPaymentRecord,
  CustomerBillsOverview,
  SavedBillerRecord,
  formatBillCategoryLabel,
} from '../../types/bills';
import { PageHeader } from '../../components/ui/PageHeader';
import { KpiGrid, StatCard } from '../../components/ui/StatCard';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingState } from '../../components/ui/LoadingState';
import {
  BillPaymentFlow,
  BillPrefillRequest,
  BillSelectionSnapshot,
} from '../../components/app/bills/BillPaymentFlow';
import { BillReceiptModal } from '../../components/app/bills/BillReceiptModal';
import { SavedBillersPanel } from '../../components/app/bills/SavedBillersPanel';
import {
  BILL_FULFILLMENT_DISCLOSURE,
  BillHistoryCategoryFilter,
  BillHistoryStatusFilter,
  BillsWorkspaceSummary,
  SUPPORTED_BILL_CATEGORIES,
  UNAVAILABLE_BILL_CATEGORIES,
  filterBillHistory,
  formatBillTimestamp,
  maskCustomerIdentifier,
  summarizeBillsOverview,
} from '../../utils/billsViewModel';

function getCategoryBadgeIcon(category: BillCategory): React.ReactNode {
  switch (category) {
    case 'AIRTIME':
      return <Smartphone className="w-3.5 h-3.5" />;
    case 'DATA':
      return <Wifi className="w-3.5 h-3.5" />;
    case 'ELECTRICITY':
      return <Zap className="w-3.5 h-3.5" />;
    case 'CABLE_TV':
      return <Tv className="w-3.5 h-3.5" />;
  }
}

export const BillsWorkspaceKpiGrid: React.FC<{ summary: BillsWorkspaceSummary }> = ({
  summary,
}) => (
  <KpiGrid columns={4} label="Utility bills overview metrics">
    <StatCard
      tone="brand"
      label="Available NGN Wallet"
      value={formatKoboToNgn(summary.walletBalanceKobo)}
      subtext={
        summary.hasActiveWallet
          ? 'Active wallet ready for double-entry bill settlement'
          : 'Activate your NGN wallet to enable utility payments'
      }
      icon={<Wallet />}
    />

    <StatCard
      tone="default"
      label="Daily Limit Remaining"
      value={formatKoboToNgn(summary.dailyOutgoingRemainingKobo)}
      subtext="Enforced per your verified KYC tier outgoing cap"
      icon={<ShieldCheck />}
    />

    <StatCard
      tone="default"
      label="Recent Bill Volume"
      value={formatKoboToNgn(summary.completedVolumeKobo)}
      subtext={`${summary.completedPaymentsCount} settled${
        summary.refundedPaymentsCount > 0
          ? ` · ${summary.refundedPaymentsCount} refunded`
          : ''
      } · ${summary.savedBillersCount} saved billers`}
      icon={<ReceiptText />}
    />

    <StatCard
      tone="default"
      label="Fee Schedule"
      value="₦0 – ₦100"
      subtext="₦0 Airtime & Data · ₦100 Electricity & Cable TV"
      icon={<Zap />}
    />
  </KpiGrid>
);

export const UtilityBillsPage: React.FC = () => {
  const [overview, setOverview] = useState<CustomerBillsOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Payment flow coordination
  const [prefillRequest, setPrefillRequest] = useState<BillPrefillRequest | null>(null);
  const [selectionSnapshot, setSelectionSnapshot] = useState<BillSelectionSnapshot | null>(null);

  // History Filters
  const [historyCategory, setHistoryCategory] = useState<BillHistoryCategoryFilter>('ALL');
  const [historyStatus, setHistoryStatus] = useState<BillHistoryStatusFilter>('ALL');
  const [historySearch, setHistorySearch] = useState('');

  // Receipt Modal
  const [activeReceipt, setActiveReceipt] = useState<BillPaymentRecord | null>(null);
  const [isRefreshingReceipt, setIsRefreshingReceipt] = useState(false);

  const fetchOverview = useCallback(async (mode: 'initial' | 'refresh' = 'initial') => {
    if (mode === 'initial') {
      setIsLoading(true);
    } else {
      setIsRefreshing(true);
    }
    setLoadError(null);

    try {
      const res = await apiFetch('/api/bills/overview', {
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success || !payload.data) {
        throw new Error(payload.message || 'Unable to load utility bills overview.');
      }
      setOverview(payload.data as CustomerBillsOverview);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load utility bills workspace.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview('initial');
  }, [fetchOverview]);

  const workspaceSummary = useMemo(
    () => (overview ? summarizeBillsOverview(overview) : null),
    [overview]
  );

  const filteredHistory = useMemo(() => {
    if (!overview) return [];
    return filterBillHistory(
      overview.recentBills,
      historyCategory,
      historyStatus,
      historySearch
    );
  }, [overview, historyCategory, historyStatus, historySearch]);

  const handleOpenReceipt = useCallback(async (bill: BillPaymentRecord) => {
    setActiveReceipt(bill);
    setIsRefreshingReceipt(true);
    try {
      const res = await apiFetch(`/api/bills/${bill.id}/receipt`, {
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = await res.json().catch(() => ({}));
      if (res.ok && payload?.success && payload?.data) {
        setActiveReceipt(payload.data as BillPaymentRecord);
      }
    } catch {
      // Keep already-loaded authoritative record if background refresh fails
    } finally {
      setIsRefreshingReceipt(false);
    }
  }, []);

  const handleSelectSavedBiller = useCallback((saved: SavedBillerRecord) => {
    setNotice(null);
    setPrefillRequest({ nonce: Date.now(), saved });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handlePaymentCompleted = useCallback(
    async (_bill: BillPaymentRecord) => {
      await fetchOverview('refresh');
    },
    [fetchOverview]
  );

  return (
    <AppShell activeTab="bills">
      <div className="w-full min-w-0 space-y-5 sm:space-y-6">
        <PageHeader
          eyebrow="UTILITY PAYMENTS"
          title="Utility Bills & Payments"
          description="Settle Nigerian airtime, mobile data, prepaid electricity, and cable TV from your NGN wallet with transparent upfront fees and ledger receipts."
          actions={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => fetchOverview('refresh')}
              disabled={isLoading || isRefreshing}
              isLoading={isRefreshing}
              leftIcon={<RefreshCw className="w-4 h-4" />}
              className="min-h-[44px]"
            >
              Refresh
            </Button>
          }
        />

        {/* Honest Fulfillment Mode Disclosure Banner */}
        <AlertBanner
          variant="info"
          title={BILL_FULFILLMENT_DISCLOSURE.shortBannerTitle}
        >
          {BILL_FULFILLMENT_DISCLOSURE.shortBannerBody}
        </AlertBanner>

        {/* Transient Action Notice */}
        {notice && (
          <AlertBanner
            variant={notice.type === 'success' ? 'success' : 'error'}
            onDismiss={() => setNotice(null)}
          >
            {notice.text}
          </AlertBanner>
        )}

        {/* Loading State */}
        {isLoading ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Card key={i} padding="md">
                  <LoadingState variant="skeleton" rows={1} />
                </Card>
              ))}
            </div>
            <Card padding="lg">
              <LoadingState variant="skeleton" rows={4} />
            </Card>
          </div>
        ) : loadError || !overview || !workspaceSummary ? (
          /* Retryable Load Error State */
          <Card padding="lg">
            <EmptyState
              icon={<ReceiptText className="w-6 h-6" />}
              title="Unable to load Utility Bills workspace"
              description={loadError || 'We could not reach the utility bills service right now.'}
              action={
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => fetchOverview('initial')}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                  className="min-h-[44px]"
                >
                  Try Again
                </Button>
              }
            />
          </Card>
        ) : (
          <>
            {/* KPI Summary Row */}
            <BillsWorkspaceKpiGrid summary={workspaceSummary} />

            {/* Wallet / KYC Prerequisite Gate */}
            {!overview.hasActiveWallet ? (
              <Card padding="lg" className="border-amber-200 dark:border-amber-800/60">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5 max-w-2xl">
                    <Badge variant="warning" dot>
                      NGN Wallet Required
                    </Badge>
                    <h2 className="text-lg font-display font-bold text-[#001B40] dark:text-white">
                      Activate Your NGN Wallet to Pay Utility Bills
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Utility payments settle 1:1 from an active Beyond Financials NGN wallet with
                      at least Tier 1 KYC verification. Activate your wallet or review your KYC
                      tier to continue.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
                    <Link
                      to="/app/kyc"
                      className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081020] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-[#001B40] dark:text-slate-100 inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span>Check KYC Tier</span>
                    </Link>
                    <Link
                      to="/app/wallet"
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0046AD] hover:bg-[#00388A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span>Open NGN Wallet</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              </Card>
            ) : (
              /* Balanced Primary Payment Workspace + Companion Rail */
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-7 xl:col-span-8 min-w-0">
                  <BillPaymentFlow
                    overview={overview}
                    prefillRequest={prefillRequest}
                    onPaymentCompleted={handlePaymentCompleted}
                    onOpenReceipt={handleOpenReceipt}
                    onRefreshOverview={() => fetchOverview('refresh')}
                    onSelectionSnapshotChange={setSelectionSnapshot}
                  />
                </div>

                <div className="lg:col-span-5 xl:col-span-4 min-w-0 space-y-5">
                  {/* Live Upfront Settlement Summary Card */}
                  <Card padding="md" className="min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <h2 className="text-sm font-display font-bold text-[#001B40] dark:text-white tracking-tight">
                        Live Settlement Summary
                      </h2>
                      <Badge variant="slate" size="sm">
                        {BILL_FULFILLMENT_DISCLOSURE.badgeLabel}
                      </Badge>
                    </div>

                    <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      <div className="py-2.5 flex items-center justify-between gap-3">
                        <dt className="text-slate-500 dark:text-slate-400">Category</dt>
                        <dd className="font-semibold text-[#001B40] dark:text-white text-right">
                          {selectionSnapshot
                            ? formatBillCategoryLabel(selectionSnapshot.category)
                            : '—'}
                        </dd>
                      </div>

                      <div className="py-2.5 flex items-center justify-between gap-3">
                        <dt className="text-slate-500 dark:text-slate-400">Provider</dt>
                        <dd className="font-semibold text-[#001B40] dark:text-white text-right truncate">
                          {selectionSnapshot?.biller?.name ?? 'Select provider'}
                        </dd>
                      </div>

                      {selectionSnapshot?.plan && (
                        <div className="py-2.5 flex items-center justify-between gap-3">
                          <dt className="text-slate-500 dark:text-slate-400">Catalog Plan</dt>
                          <dd className="font-semibold text-[#001B40] dark:text-white text-right truncate">
                            {selectionSnapshot.plan.name}
                          </dd>
                        </div>
                      )}

                      <div className="py-2.5 flex items-center justify-between gap-3">
                        <dt className="text-slate-500 dark:text-slate-400">Identifier</dt>
                        <dd className="font-mono font-semibold text-[#001B40] dark:text-white text-right">
                          {selectionSnapshot?.customerIdentifier
                            ? maskCustomerIdentifier(
                                selectionSnapshot.customerIdentifier,
                                selectionSnapshot.category
                              )
                            : 'Not entered'}
                        </dd>
                      </div>

                      <div className="py-2.5 flex items-center justify-between gap-3">
                        <dt className="text-slate-500 dark:text-slate-400">Bill Principal</dt>
                        <dd className="font-mono font-semibold text-[#001B40] dark:text-white tabular-nums">
                          {formatKoboToNgn(selectionSnapshot?.amountKobo ?? 0)}
                        </dd>
                      </div>

                      <div className="py-2.5 flex items-center justify-between gap-3">
                        <dt className="text-slate-500 dark:text-slate-400">Convenience Fee</dt>
                        <dd className="font-mono font-semibold text-[#001B40] dark:text-white tabular-nums">
                          {formatKoboToNgn(selectionSnapshot?.feeKobo ?? 0)}
                        </dd>
                      </div>

                      <div className="py-3 flex items-center justify-between gap-3">
                        <dt className="font-bold text-[#001B40] dark:text-white">Total Debit</dt>
                        <dd className="text-sm font-mono font-black text-[#0046AD] dark:text-blue-400 tabular-nums">
                          {formatKoboToNgn(selectionSnapshot?.totalDebitKobo ?? 0)}
                        </dd>
                      </div>

                      {selectionSnapshot && selectionSnapshot.totalDebitKobo > 0 && (
                        <div className="py-2.5 flex items-center justify-between gap-3">
                          <dt className="text-slate-500 dark:text-slate-400">Balance After</dt>
                          <dd
                            className={`font-mono font-bold tabular-nums ${
                              selectionSnapshot.balanceAfterDebitKobo >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formatKoboToNgn(selectionSnapshot.balanceAfterDebitKobo)}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </Card>

                  {/* Saved Billers Directory */}
                  <SavedBillersPanel
                    savedBillers={overview.savedBillers}
                    catalog={overview.catalog}
                    onSelectSavedBiller={handleSelectSavedBiller}
                    onRefreshOverview={() => fetchOverview('refresh')}
                    onNotify={setNotice}
                  />

                  {/* Honest Unavailable / Coming Soon Categories Card */}
                  <Card padding="md" className="min-w-0">
                    <div className="flex items-center gap-2 mb-3">
                      <Sparkles className="w-4 h-4 text-slate-400 shrink-0" />
                      <h2 className="text-sm font-display font-bold text-[#001B40] dark:text-white tracking-tight">
                        Catalog Availability
                      </h2>
                    </div>
                    <div className="space-y-2.5">
                      {UNAVAILABLE_BILL_CATEGORIES.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#081020]/40 p-3 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                              {item.label}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                              {item.description}
                            </p>
                          </div>
                          <Badge variant="slate" size="sm" className="shrink-0">
                            {item.statusLabel}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </Card>
                </div>
              </div>
            )}

            {/* Recent Utility Payments History */}
            <Card padding="md" className="min-w-0">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0" />
                    <h2 className="text-base font-display font-bold text-[#001B40] dark:text-white tracking-tight">
                      Recent Utility Payments
                    </h2>
                    <Badge variant="slate" size="sm">
                      {filteredHistory.length}
                      {filteredHistory.length !== overview.recentBills.length
                        ? ` of ${overview.recentBills.length}`
                        : ''}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Click any payment to open its printable double-entry ledger receipt.
                  </p>
                </div>

                {/* History Filter Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 w-full lg:w-auto lg:min-w-[480px]">
                  <Input
                    aria-label="Search payment history"
                    placeholder="Search reference, biller…"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    leftAdornment={<Search className="w-4 h-4" />}
                  />
                  <Select
                    id="bf-bills-history-category"
                    aria-label="Filter by bill category"
                    value={historyCategory}
                    onChange={(e) =>
                      setHistoryCategory(e.target.value as BillHistoryCategoryFilter)
                    }
                    options={[
                      { value: 'ALL', label: 'All Categories' },
                      ...SUPPORTED_BILL_CATEGORIES.map((cat) => ({
                        value: cat.id,
                        label: cat.label,
                      })),
                    ]}
                  />
                  <Select
                    id="bf-bills-history-status"
                    aria-label="Filter by payment status"
                    value={historyStatus}
                    onChange={(e) => setHistoryStatus(e.target.value as BillHistoryStatusFilter)}
                    options={[
                      { value: 'ALL', label: 'All Statuses' },
                      { value: 'COMPLETED', label: 'Completed' },
                      { value: 'REFUNDED', label: 'Refunded' },
                    ]}
                  />
                </div>
              </div>

              {overview.recentBills.length === 0 ? (
                <EmptyState
                  icon={<ReceiptText className="w-6 h-6" />}
                  title="No utility bill payments yet"
                  description="Your completed airtime, mobile data, prepaid electricity, and cable TV receipts will appear here."
                />
              ) : filteredHistory.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Search className="w-5 h-5" />}
                  title="No payments match your filters"
                  description="Try clearing your search query or switching the category/status filter."
                  action={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setHistoryCategory('ALL');
                        setHistoryStatus('ALL');
                        setHistorySearch('');
                      }}
                      className="min-h-[44px]"
                    >
                      Reset Filters
                    </Button>
                  }
                />
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto -mx-5 px-5">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <th className="py-3 pr-4">Date &amp; Reference</th>
                          <th className="py-3 pr-4">Provider &amp; Service</th>
                          <th className="py-3 pr-4">Identifier</th>
                          <th className="py-3 pr-4 text-right">Total Debit</th>
                          <th className="py-3 pr-4">Status</th>
                          <th className="py-3 text-right">Receipt</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                        {filteredHistory.map((bill) => (
                          <tr
                            key={bill.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-900/40 transition-colors"
                          >
                            <td className="py-3.5 pr-4 whitespace-nowrap">
                              <div className="font-semibold text-[#001B40] dark:text-white">
                                {formatBillTimestamp(bill.createdAt)}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                {bill.reference}
                              </div>
                            </td>
                            <td className="py-3.5 pr-4">
                              <div className="flex items-center gap-2">
                                <span className="w-7 h-7 rounded-lg bg-[#0046AD]/10 dark:bg-blue-500/15 text-[#0046AD] dark:text-blue-400 inline-flex items-center justify-center shrink-0">
                                  {getCategoryBadgeIcon(bill.category)}
                                </span>
                                <div className="min-w-0">
                                  <div className="font-bold text-[#001B40] dark:text-white">
                                    {bill.billerName}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {bill.planName ?? formatBillCategoryLabel(bill.category)}
                                    {bill.fulfillmentToken && (
                                      <span className="ml-1.5 text-amber-700 dark:text-amber-400 font-medium">
                                        · Simulated Token
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 pr-4 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {maskCustomerIdentifier(bill.customerIdentifier, bill.category)}
                            </td>
                            <td className="py-3.5 pr-4 text-right whitespace-nowrap">
                              <div className="font-mono font-bold text-[#001B40] dark:text-white tabular-nums">
                                {formatKoboToNgn(bill.totalDebitKobo)}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                Fee: {formatKoboToNgn(bill.feeKobo)}
                              </div>
                            </td>
                            <td className="py-3.5 pr-4 whitespace-nowrap">
                              {bill.status === 'REFUNDED' ? (
                                <Badge variant="warning" dot>
                                  Refunded
                                </Badge>
                              ) : (
                                <Badge variant="success" dot>
                                  Completed
                                </Badge>
                              )}
                            </td>
                            <td className="py-3.5 text-right whitespace-nowrap">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenReceipt(bill)}
                                leftIcon={<ReceiptText className="w-3.5 h-3.5" />}
                                className="min-h-[44px]"
                              >
                                Receipt
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Stacked Payment Cards */}
                  <div className="md:hidden space-y-3">
                    {filteredHistory.map((bill) => (
                      <div
                        key={bill.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#081020]/60 p-3.5 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-[#0046AD]/10 dark:bg-blue-500/15 text-[#0046AD] dark:text-blue-400 flex items-center justify-center shrink-0">
                              {getCategoryBadgeIcon(bill.category)}
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                                {bill.billerName}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {bill.planName ?? formatBillCategoryLabel(bill.category)}
                              </div>
                            </div>
                          </div>
                          {bill.status === 'REFUNDED' ? (
                            <Badge variant="warning" dot size="sm" className="shrink-0">
                              Refunded
                            </Badge>
                          ) : (
                            <Badge variant="success" dot size="sm" className="shrink-0">
                              Completed
                            </Badge>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-200/70 dark:border-slate-800">
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Identifier
                            </div>
                            <div className="font-mono font-semibold text-[#001B40] dark:text-white">
                              {maskCustomerIdentifier(bill.customerIdentifier, bill.category)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Total Debit
                            </div>
                            <div className="font-mono font-bold text-[#001B40] dark:text-white tabular-nums">
                              {formatKoboToNgn(bill.totalDebitKobo)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Reference
                            </div>
                            <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                              {bill.reference}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Date
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300">
                              {formatBillTimestamp(bill.createdAt)}
                            </div>
                          </div>
                        </div>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenReceipt(bill)}
                          leftIcon={<ReceiptText className="w-4 h-4" />}
                          className="w-full min-h-[44px]"
                        >
                          View Ledger Receipt
                        </Button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </Card>
          </>
        )}
      </div>

      {/* Printable Utility Bill Receipt Modal */}
      <BillReceiptModal
        bill={activeReceipt}
        isOpen={Boolean(activeReceipt)}
        isRefreshingReceipt={isRefreshingReceipt}
        onClose={() => setActiveReceipt(null)}
      />
    </AppShell>
  );
};
