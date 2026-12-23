/**
 * Beyond Financials - Capital Markets & Fixed-Income Workspace (Phase 7)
 * Routes: /app/capital-markets (and alias /app/investments)
 *
 * Upgraded customer workspace backed strictly by authoritative server routes:
 * - GET  /api/investments/overview                    (eligibility, catalog, positions, recent events, totals)
 * - POST /api/investments/subscribe                   (idempotent exact-kobo NGN wallet -> custody allocation)
 * - GET  /api/investments/positions/:positionId       (authoritative position & full event timeline)
 * - POST /api/investments/positions/:positionId/redeem (idempotent full-position redemption back to NGN wallet)
 *
 * Honesty & Financial Guarantees:
 * - Never fabricates live market quotes, guaranteed returns, or unverified daily mark-to-market valuations.
 * - Clearly discloses internal double-entry custody vs. unavailable external broker/exchange/SEC/CSCS execution.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from '../../components/app/AppShell';
import { InvestmentPositionDetailModal } from '../../components/app/capital-markets/InvestmentPositionDetailModal';
import { InvestmentRedemptionModal } from '../../components/app/capital-markets/InvestmentRedemptionModal';
import { InvestmentSubscriptionModal } from '../../components/app/capital-markets/InvestmentSubscriptionModal';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge, BadgeVariant } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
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
  CustomerInvestmentsOverview,
  InvestmentAssetClass,
  InvestmentEventRecord,
  InvestmentInstrument,
  InvestmentPosition,
  formatAssetClassLabel,
  formatBpsPercent,
  formatRiskRatingLabel,
} from '../../types/investments';
import { apiFetch } from '../../utils/apiSession';
import {
  AssetClassFilter,
  CAPITAL_MARKETS_DISCLOSURES,
  CapitalMarketsPortfolioSummary,
  EventTypeFilter,
  PositionStatusFilter,
  filterInstruments,
  filterInvestmentEvents,
  filterPositions,
  formatCapitalMarketsDate,
  formatCapitalMarketsDateTime,
  formatCreditRatingLabel,
  formatEventTypeLabel,
  formatRateBasisSubLabel,
  formatRateEffectiveDateLabel,
  formatRateSourceLabel,
  formatTenorLabel,
  formatVerificationBadgeLabel,
  isInstrumentKycEligible,
  summarizeCapitalMarketsPortfolio,
} from '../../utils/capitalMarketsViewModel';
import {
  ArrowDownLeft,
  ArrowRight,
  Calendar,
  Eye,
  FileText,
  Landmark,
  Lock,
  PieChart,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';

const ASSET_CLASS_TABS: ReadonlyArray<{ id: AssetClassFilter; label: string }> = [
  { id: 'ALL', label: 'All Instruments' },
  { id: 'MONEY_MARKET', label: 'Money Market' },
  { id: 'TREASURY_BILL', label: 'Treasury Bills' },
  { id: 'SOVEREIGN_BOND', label: 'Sovereign Bonds' },
  { id: 'COMMERCIAL_PAPER', label: 'Commercial Paper' },
];

const POSITION_STATUS_OPTIONS: ReadonlyArray<{ value: PositionStatusFilter; label: string }> = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'ACTIVE', label: 'Active Positions' },
  { value: 'REDEEMED', label: 'Redeemed' },
];

const EVENT_TYPE_OPTIONS: ReadonlyArray<{ value: EventTypeFilter; label: string }> = [
  { value: 'ALL', label: 'All Events' },
  { value: 'SUBSCRIPTION', label: 'Subscriptions' },
  { value: 'YIELD_DISTRIBUTION', label: 'Yield Distributions' },
  { value: 'REDEMPTION', label: 'Redemptions' },
];

const ASSET_CLASS_BAR_COLOR: Record<InvestmentAssetClass, string> = {
  MONEY_MARKET: 'bg-[#0046AD] dark:bg-blue-500',
  TREASURY_BILL: 'bg-emerald-600 dark:bg-emerald-500',
  SOVEREIGN_BOND: 'bg-[#FBBF24]',
  COMMERCIAL_PAPER: 'bg-slate-600 dark:bg-slate-400',
};

function getEventBadgeVariant(eventType: InvestmentEventRecord['eventType']): BadgeVariant {
  switch (eventType) {
    case 'YIELD_DISTRIBUTION':
      return 'emerald';
    case 'REDEMPTION':
      return 'blue';
    case 'SUBSCRIPTION':
    default:
      return 'slate';
  }
}

export interface CapitalMarketsKpiGridProps {
  summary: CapitalMarketsPortfolioSummary;
}

export const CapitalMarketsKpiGrid: React.FC<CapitalMarketsKpiGridProps> = ({ summary }) => {
  const hasActivePositions = summary.totalActivePrincipalKobo > 0;
  const subscriptionsEnabled = summary.executionStatus.subscriptionsEnabled;
  return (
    <KpiGrid columns={4} label="Capital markets portfolio summary">
      <StatCard
        label="Recorded Principal (Internal)"
        value={formatKoboToNgn(summary.totalActivePrincipalKobo)}
        tone="brand"
        icon={<Landmark />}
        badge={
          <Badge variant={hasActivePositions ? 'amber' : 'slate'} size="sm">
            {summary.activePositionsCount} Active
          </Badge>
        }
        subtext={
          hasActivePositions
            ? `Internal ledger record (not external custody) · ${summary.redeemedPositionsCount} redeemed`
            : 'No active internal-ledger records'
        }
      />

      <StatCard
        label="Realized Yield Paid"
        value={formatKoboToNgn(summary.totalRealizedYieldKobo)}
        tone="success"
        icon={<TrendingUp />}
        subtext="Historical distributions settled on internal NGN ledger"
      />

      <StatCard
        label="Illustrative Yield Est."
        value={formatKoboToNgn(summary.totalExpectedMaturityYieldKobo)}
        tone="default"
        icon={<PieChart />}
        subtext="Illustrative reference only (not guaranteed or live)"
      />

      <StatCard
        label="Available NGN Wallet"
        value={
          summary.hasActiveWallet ? formatKoboToNgn(summary.walletBalanceKobo) : 'Not Active'
        }
        tone={summary.hasActiveWallet ? 'default' : 'warning'}
        icon={<Wallet />}
        badge={
          <Badge variant="blue" size="sm">
            {formatTierShort(summary.kycTier)}
          </Badge>
        }
        subtext={
          summary.hasActiveWallet
            ? `Daily limit remaining: ${formatKoboToNgn(summary.dailyOutgoingRemainingKobo)}`
            : subscriptionsEnabled
              ? 'Activate NGN wallet to subscribe or redeem'
              : 'NGN wallet not active · Subscriptions unavailable'
        }
      />
    </KpiGrid>
  );
};

export interface CapitalMarketsCatalogCardProps {
  instrument: InvestmentInstrument;
  kycTier: CustomerInvestmentsOverview['kycTier'];
  hasActiveWallet: boolean;
  subscriptionsEnabled: boolean;
  onInspectOrSubscribe: (instrument: InvestmentInstrument) => void;
}

export const CapitalMarketsCatalogCard: React.FC<CapitalMarketsCatalogCardProps> = ({
  instrument,
  kycTier,
  hasActiveWallet,
  subscriptionsEnabled,
  onInspectOrSubscribe,
}) => {
  const eligible = isInstrumentKycEligible(kycTier, instrument.minKycTier);
  const rateSourceLabel = formatRateSourceLabel(instrument);
  const rateDateLabel = formatRateEffectiveDateLabel(instrument);

  return (
    <Card padding="md" className="flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="amber" size="sm">
                {formatVerificationBadgeLabel(instrument.verificationStatus)}
              </Badge>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {formatAssetClassLabel(instrument.assetClass)} ·{' '}
                {formatRiskRatingLabel(instrument.riskRating)}
              </span>
            </div>
            <h3 className="font-display text-base font-bold text-[#001B40] dark:text-white leading-snug">
              {instrument.name}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Issuer / Manager: {instrument.issuer}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="font-mono tabular-nums text-lg font-extrabold text-[#001B40] dark:text-white leading-tight">
              {formatBpsPercent(instrument.indicativeApyBps)}
            </p>
            <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
              {formatRateBasisSubLabel(instrument)}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">Not live quote</p>
          </div>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {instrument.summary}
        </p>

        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Rate Source / Date</dt>
            <dd className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
              {rateSourceLabel === rateDateLabel
                ? rateSourceLabel
                : `${rateSourceLabel} · ${rateDateLabel}`}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Credit Rating</dt>
            <dd className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
              {formatCreditRatingLabel(instrument)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Tenor / Liquidity</dt>
            <dd className="font-semibold text-[#001B40] dark:text-white mt-0.5">
              {formatTenorLabel(instrument.tenorDays)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Minimum</dt>
            <dd className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white mt-0.5">
              {formatKoboToNgn(instrument.minInvestmentKobo)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Fees &amp; Early Exit</dt>
            <dd className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
              ₦0.00 sub ·{' '}
              {instrument.earlyExitFeeBps === 0
                ? '0.00% exit'
                : formatBpsPercent(instrument.earlyExitFeeBps)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">KYC Tier</dt>
            <dd className="font-semibold text-[#001B40] dark:text-white mt-0.5 inline-flex items-center gap-1">
              {!eligible && <Lock className="w-3 h-3 text-amber-600" aria-hidden="true" />}
              <span>Requires {formatTierShort(instrument.minKycTier)}</span>
            </dd>
          </div>
        </dl>

        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Key risks: </span>
          {instrument.riskDisclosure}
        </p>
      </div>

      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        {!subscriptionsEnabled ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-[44px]"
              onClick={() => onInspectOrSubscribe(instrument)}
              leftIcon={<Eye className="w-3.5 h-3.5" />}
            >
              Inspect Terms
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-[44px]"
              disabled
              title="External broker execution, settlement, and independent custody are not yet connected."
              leftIcon={<Lock className="w-3.5 h-3.5" />}
            >
              Not Available Yet
            </Button>
          </>
        ) : eligible ? (
          <>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Internal ledger mode
            </span>
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="min-h-[44px]"
              disabled={!hasActiveWallet}
              onClick={() => onInspectOrSubscribe(instrument)}
            >
              Subscribe
            </Button>
          </>
        ) : (
          <>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              KYC upgrade required
            </span>
            <Link
              to="/app/kyc"
              className="inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              <span>Upgrade KYC</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </>
        )}
      </div>
    </Card>
  );
};

export const InvestmentsPortalPage: React.FC = () => {
  const [overview, setOverview] = useState<CustomerInvestmentsOverview | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    variant: 'success' | 'info' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Discovery Catalog Filters
  const [assetFilter, setAssetFilter] = useState<AssetClassFilter>('ALL');
  const [catalogQuery, setCatalogQuery] = useState<string>('');

  // Portfolio & History Tabs / Filters
  const [activePortfolioTab, setActivePortfolioTab] = useState<'positions' | 'history'>('positions');
  const [positionStatusFilter, setPositionStatusFilter] = useState<PositionStatusFilter>('ALL');
  const [positionQuery, setPositionQuery] = useState<string>('');
  const [eventTypeFilter, setEventTypeFilter] = useState<EventTypeFilter>('ALL');
  const [eventQuery, setEventQuery] = useState<string>('');

  // Modal States
  const [subscribeModalOpen, setSubscribeModalOpen] = useState<boolean>(false);
  const [subscribeInstrument, setSubscribeInstrument] = useState<InvestmentInstrument | null>(null);

  const [detailPosition, setDetailPosition] = useState<InvestmentPosition | null>(null);
  const [detailEvents, setDetailEvents] = useState<InvestmentEventRecord[]>([]);
  const [isLoadingDetailEvents, setIsLoadingDetailEvents] = useState<boolean>(false);

  const [redeemPosition, setRedeemPosition] = useState<InvestmentPosition | null>(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch('/api/investments/overview', {
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to load Capital Markets overview.');
      }
      setOverview(payload.data as CustomerInvestmentsOverview);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load Capital Markets overview.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const summary = useMemo(
    () => (overview ? summarizeCapitalMarketsPortfolio(overview) : null),
    [overview]
  );

  const positionsById = useMemo(() => {
    const map = new Map<string, InvestmentPosition>();
    if (!overview) return map;
    for (const pos of overview.positions) {
      map.set(pos.id, pos);
    }
    return map;
  }, [overview]);

  const filteredCatalog = useMemo(
    () => (overview ? filterInstruments(overview.catalog, assetFilter, catalogQuery) : []),
    [overview, assetFilter, catalogQuery]
  );

  const filteredPositions = useMemo(
    () => (overview ? filterPositions(overview.positions, positionStatusFilter, positionQuery) : []),
    [overview, positionStatusFilter, positionQuery]
  );

  const filteredEvents = useMemo(
    () =>
      overview
        ? filterInvestmentEvents(overview.recentEvents, eventTypeFilter, eventQuery, positionsById)
        : [],
    [overview, eventTypeFilter, eventQuery, positionsById]
  );

  const handleOpenSubscribe = useCallback((instrument: InvestmentInstrument) => {
    setSubscribeInstrument(instrument);
    setSubscribeModalOpen(true);
    setNotice(null);
  }, []);

  const handleInspectPosition = useCallback(
    async (position: InvestmentPosition) => {
      setDetailPosition(position);
      const cachedEvents = (overview?.recentEvents ?? []).filter(
        (ev) => ev.positionId === position.id
      );
      setDetailEvents(cachedEvents);
      setIsLoadingDetailEvents(true);

      try {
        const res = await apiFetch(`/api/investments/positions/${encodeURIComponent(position.id)}`, {
          headers: { 'Content-Type': 'application/json' },
        });
        const payload = await res.json();
        if (res.ok && payload?.success && payload?.data) {
          if (payload.data.position) {
            setDetailPosition(payload.data.position as InvestmentPosition);
          }
          if (Array.isArray(payload.data.events)) {
            setDetailEvents(payload.data.events as InvestmentEventRecord[]);
          }
        }
      } catch {
        // Keep cached overview position & events
      } finally {
        setIsLoadingDetailEvents(false);
      }
    },
    [overview]
  );

  const handleStartRedemption = useCallback((position: InvestmentPosition) => {
    setDetailPosition(null);
    setRedeemPosition(position);
    setNotice(null);
  }, []);

  const handleSubscribed = useCallback(
    (position: InvestmentPosition) => {
      setNotice({
        variant: 'success',
        text: `Subscribed ${formatKoboToNgn(position.principalKobo)} to ${position.instrumentName} (Ref: ${position.reference}).`,
      });
      loadOverview();
    },
    [loadOverview]
  );

  const handleRedeemed = useCallback(
    (position: InvestmentPosition) => {
      setNotice({
        variant: 'success',
        text: `${position.instrumentName} redeemed (${formatKoboToNgn(
          position.netPayoutKobo ?? position.principalKobo
        )} credited to your NGN wallet).`,
      });
      loadOverview();
    },
    [loadOverview]
  );

  return (
    <AppShell activeTab="investments">
      <div className="w-full min-w-0 space-y-5 sm:space-y-6">
        {/* Header */}
        <PageHeader
          eyebrow="CAPITAL MARKETS"
          title="Capital Markets"
          subtitle="Illustrative fixed-income reference catalog and read-only internal-ledger records. Live external execution, settlement, and independent custody are not yet connected."
          actions={
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to="/app/wealth"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C172B] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap"
              >
                <span>Wealth &amp; Digital Assets</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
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
            </div>
          }
        />

        {/* Transient Operation Notice */}
        {notice && (
          <AlertBanner variant={notice.variant} onDismiss={() => setNotice(null)}>
            {notice.text}
          </AlertBanner>
        )}

        {/* Loading State */}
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
              <LoadingState
                variant="skeleton"
                rows={5}
                label="Loading Capital Markets instruments and portfolio…"
              />
            </Card>
          </div>
        ) : loadError && !overview ? (
          <EmptyState
            icon={<TrendingUp className="w-6 h-6 text-rose-500" />}
            title="Unable to Load Capital Markets Workspace"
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
            <CapitalMarketsKpiGrid summary={summary} />

            {/* Prerequisite Blocker Banner (only shown if subscriptions are explicitly enabled) */}
            {summary.executionStatus.subscriptionsEnabled &&
              (!overview.hasActiveWallet || overview.kycTier === 'TIER_0') && (
                <AlertBanner
                  variant="warning"
                  title="Complete prerequisites to subscribe"
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                      {overview.kycTier === 'TIER_0' && (
                        <Link
                          to="/app/kyc"
                          className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg bg-[#0046AD] text-white text-xs font-semibold hover:bg-[#00388A] whitespace-nowrap"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Complete KYC</span>
                        </Link>
                      )}
                      {!overview.hasActiveWallet && (
                        <Link
                          to="/app/wallet"
                          className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg bg-[#001B40] text-white text-xs font-semibold hover:bg-[#06285A] whitespace-nowrap"
                        >
                          <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Activate Wallet</span>
                        </Link>
                      )}
                    </div>
                  }
                >
                  Subscriptions and redemptions settle directly against an active NGN wallet and
                  require at least Tier 1 KYC verification (Tier 2 for Sovereign Bonds and Commercial
                  Paper).
                </AlertBanner>
              )}

            {/* Prominent Execution & Custody Status Disclosure */}
            <AlertBanner
              variant={summary.executionStatus.subscriptionsEnabled ? 'info' : 'warning'}
              title={summary.executionStatus.statusHeadline}
            >
              <div className="space-y-1.5">
                <p>{summary.executionStatus.statusNotice}</p>
                <p>{CAPITAL_MARKETS_DISCLOSURES.executionModelNotice}</p>
              </div>
            </AlertBanner>

            {/* Real Asset-Class Allocation Strip (only shown when active internal-ledger principal > 0) */}
            {summary.allocationBreakdown.length > 0 && (
              <Card padding="md" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-sm font-bold text-[#001B40] dark:text-white">
                      Recorded Principal by Asset Class (Internal Ledger)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Internal double-entry ledger split across active historical records (not externally held securities).
                    </p>
                  </div>
                  <span className="font-mono tabular-nums text-xs font-bold text-[#001B40] dark:text-white">
                    {formatKoboToNgn(summary.totalActivePrincipalKobo)}
                  </span>
                </div>

                <div
                  className="w-full h-2.5 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex"
                  role="img"
                  aria-label="Active principal allocation across asset classes"
                >
                  {summary.allocationBreakdown.map((item) => (
                    <div
                      key={item.assetClass}
                      className={`h-full ${ASSET_CLASS_BAR_COLOR[item.assetClass]}`}
                      style={{ width: `${item.sharePercent}%` }}
                      title={`${item.label}: ${formatKoboToNgn(item.principalKobo)} (${item.sharePercent}%)`}
                    />
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 text-xs">
                  {summary.allocationBreakdown.map((item) => (
                    <div key={item.assetClass} className="flex items-center justify-between gap-2 min-w-0">
                      <span className="text-slate-600 dark:text-slate-300 truncate">
                        {item.label}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#001B40] dark:text-white shrink-0">
                        {formatKoboToNgn(item.principalKobo)} ({item.sharePercent.toFixed(1)}%)
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Investment Discovery Catalog */}
            <section aria-labelledby="catalog-heading" className="space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div>
                  <h2
                    id="catalog-heading"
                    className="font-display text-lg font-bold text-[#001B40] dark:text-white tracking-tight"
                  >
                    Illustrative Fixed-Income Reference Catalog ({overview.catalog.length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Rates shown below are illustrative, non-live reference assumptions (source and effective date not verified) and are not offers or guaranteed returns.
                  </p>
                </div>

                <div className="w-full lg:w-72">
                  <Input
                    id="catalog-search"
                    aria-label="Search fixed-income products"
                    type="text"
                    placeholder="Search instrument or category…"
                    leftAdornment={<Search className="w-4 h-4 text-slate-400" />}
                    value={catalogQuery}
                    onChange={(e) => setCatalogQuery(e.target.value)}
                  />
                </div>
              </div>

              {/* Asset Class Filter Buttons */}
              <div
                role="group"
                aria-label="Filter instruments by asset class"
                className="flex flex-wrap items-center gap-1.5"
              >
                {ASSET_CLASS_TABS.map((tab) => {
                  const isActive = assetFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setAssetFilter(tab.id)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[#0046AD] text-white border-[#0046AD]'
                          : 'bg-white dark:bg-[#0C172B] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {filteredCatalog.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Search className="w-5 h-5" />}
                  title="No instruments match your filter"
                  description="Clear your search text or switch back to All Instruments."
                  action={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-[40px]"
                      onClick={() => {
                        setAssetFilter('ALL');
                        setCatalogQuery('');
                      }}
                    >
                      Reset Filters
                    </Button>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch w-full min-w-0">
                  {filteredCatalog.map((inst) => (
                    <CapitalMarketsCatalogCard
                      key={inst.code}
                      instrument={inst}
                      kycTier={overview.kycTier}
                      hasActiveWallet={overview.hasActiveWallet}
                      subscriptionsEnabled={summary.executionStatus.subscriptionsEnabled}
                      onInspectOrSubscribe={handleOpenSubscribe}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Tabbed Portfolio Positions & Transaction History */}
            <Card padding="none" className="overflow-hidden">
              <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Capital markets records"
                  className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 self-start"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activePortfolioTab === 'positions'}
                    onClick={() => setActivePortfolioTab('positions')}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      activePortfolioTab === 'positions'
                        ? 'bg-white dark:bg-[#0C172B] text-[#001B40] dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                    }`}
                  >
                    Investment Positions ({overview.positions.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activePortfolioTab === 'history'}
                    onClick={() => setActivePortfolioTab('history')}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      activePortfolioTab === 'history'
                        ? 'bg-white dark:bg-[#0C172B] text-[#001B40] dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                    }`}
                  >
                    Transaction History ({overview.recentEvents.length})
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

              {/* TAB 1: POSITIONS */}
              {activePortfolioTab === 'positions' && (
                <div className="p-5 sm:p-6 space-y-4">
                  {overview.positions.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-7 md:col-span-8">
                        <Input
                          id="positions-search"
                          aria-label="Search investment positions"
                          type="text"
                          placeholder="Search by reference, instrument, or asset class…"
                          leftAdornment={<Search className="w-4 h-4 text-slate-400" />}
                          value={positionQuery}
                          onChange={(e) => setPositionQuery(e.target.value)}
                        />
                      </div>
                      <div className="sm:col-span-5 md:col-span-4">
                        <Select
                          id="positions-status-filter"
                          aria-label="Filter positions by status"
                          value={positionStatusFilter}
                          onChange={(e) =>
                            setPositionStatusFilter(e.target.value as PositionStatusFilter)
                          }
                          options={[...POSITION_STATUS_OPTIONS]}
                        />
                      </div>
                    </div>
                  )}

                  {overview.positions.length === 0 ? (
                    <EmptyState
                      compact
                      icon={<Landmark className="w-5 h-5" />}
                      title="No internal-ledger position records"
                      description={
                        summary.executionStatus.subscriptionsEnabled
                          ? 'Select an eligible fixed-income instrument from the catalog above to record an internal-ledger allocation.'
                          : 'New subscriptions are not available yet while external broker execution, settlement, and independent custody are disconnected. Any historical records will remain viewable here.'
                      }
                    />
                  ) : filteredPositions.length === 0 ? (
                    <EmptyState
                      compact
                      icon={<Search className="w-5 h-5" />}
                      title="No positions match your filter"
                      description="Adjust your search query or status filter to see all investment positions."
                      action={
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-[40px]"
                          onClick={() => {
                            setPositionStatusFilter('ALL');
                            setPositionQuery('');
                          }}
                        >
                          Reset Filters
                        </Button>
                      }
                    />
                  ) : (
                    <>
                      {/* Desktop Positions Table */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                              <th className="py-2.5 pr-3 text-left font-semibold">Instrument</th>
                              <th className="py-2.5 px-3 text-left font-semibold">Status</th>
                              <th className="py-2.5 px-3 text-left font-semibold">
                                Rate &amp; Maturity
                              </th>
                              <th className="py-2.5 px-3 text-right font-semibold">Principal</th>
                              <th className="py-2.5 px-3 text-right font-semibold">
                                Realized / Est. Yield
                              </th>
                              <th className="py-2.5 pl-3 text-right font-semibold">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {filteredPositions.map((pos) => (
                              <tr
                                key={pos.id}
                                className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                              >
                                <td className="py-3.5 pr-3">
                                  <p className="font-bold text-[#001B40] dark:text-white">
                                    {pos.instrumentName}
                                  </p>
                                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                    {pos.reference} · {formatAssetClassLabel(pos.assetClass)}
                                  </p>
                                </td>
                                <td className="py-3.5 px-3 whitespace-nowrap">
                                  <Badge
                                    variant={pos.status === 'ACTIVE' ? 'emerald' : 'slate'}
                                    size="sm"
                                  >
                                    {pos.status === 'ACTIVE' ? 'Active' : 'Redeemed'}
                                  </Badge>
                                  {pos.status === 'REDEEMED' && pos.netPayoutKobo !== null && (
                                    <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                                      Net: {formatKoboToNgn(pos.netPayoutKobo)}
                                    </p>
                                  )}
                                </td>
                                <td className="py-3.5 px-3 whitespace-nowrap">
                                  <p className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                                    {formatBpsPercent(pos.indicativeApyBps)} p.a.
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 mt-0.5">
                                    <Calendar className="w-3 h-3" aria-hidden="true" />
                                    <span>{formatCapitalMarketsDate(pos.maturityDate)}</span>
                                  </p>
                                </td>
                                <td className="py-3.5 px-3 text-right font-mono tabular-nums font-bold text-[#001B40] dark:text-white whitespace-nowrap">
                                  {formatKoboToNgn(pos.principalKobo)}
                                </td>
                                <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                  <p className="font-bold text-emerald-700 dark:text-emerald-400">
                                    {formatKoboToNgn(pos.realizedYieldKobo)}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Est: {formatKoboToNgn(pos.expectedMaturityYieldKobo)}
                                  </p>
                                </td>
                                <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-2">
                                    {pos.status === 'ACTIVE' &&
                                      (summary.executionStatus.redemptionsEnabled ? (
                                        <Button
                                          type="button"
                                          variant="primary"
                                          size="sm"
                                          className="min-h-[38px]"
                                          onClick={() => handleStartRedemption(pos)}
                                          leftIcon={<ArrowDownLeft className="w-3.5 h-3.5" />}
                                        >
                                          Redeem
                                        </Button>
                                      ) : (
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          className="min-h-[38px]"
                                          disabled
                                          title={summary.executionStatus.redemptionNotice}
                                          leftIcon={<Lock className="w-3.5 h-3.5" />}
                                        >
                                          Redemption Unavailable
                                        </Button>
                                      ))}
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="min-h-[38px]"
                                      onClick={() => handleInspectPosition(pos)}
                                      leftIcon={<Eye className="w-3.5 h-3.5" />}
                                    >
                                      Details
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Stacked Position Cards */}
                      <div className="md:hidden space-y-3">
                        {filteredPositions.map((pos) => (
                          <div
                            key={pos.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#081020] p-4 space-y-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-[#001B40] dark:text-white">
                                  {pos.instrumentName}
                                </p>
                                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                  {pos.reference} · {formatBpsPercent(pos.indicativeApyBps)} p.a.
                                </p>
                              </div>
                              <Badge
                                variant={pos.status === 'ACTIVE' ? 'emerald' : 'slate'}
                                size="sm"
                              >
                                {pos.status === 'ACTIVE' ? 'Active' : 'Redeemed'}
                              </Badge>
                            </div>

                            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                              <div>
                                <span className="text-slate-500 dark:text-slate-400 block">
                                  Principal
                                </span>
                                <span className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                                  {formatKoboToNgn(pos.principalKobo)}
                                </span>
                              </div>
                              <div className="text-right">
                                <span className="text-slate-500 dark:text-slate-400 block">
                                  Realized Yield
                                </span>
                                <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                                  {formatKoboToNgn(pos.realizedYieldKobo)}
                                </span>
                              </div>
                            </div>

                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Maturity: {formatCapitalMarketsDate(pos.maturityDate)}
                            </p>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {pos.status === 'ACTIVE' &&
                                (summary.executionStatus.redemptionsEnabled ? (
                                  <Button
                                    type="button"
                                    variant="primary"
                                    size="sm"
                                    className="min-h-[44px] flex-1"
                                    onClick={() => handleStartRedemption(pos)}
                                  >
                                    Redeem
                                  </Button>
                                ) : (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="min-h-[44px] flex-1"
                                    disabled
                                    leftIcon={<Lock className="w-3.5 h-3.5" />}
                                  >
                                    Redemption Unavailable
                                  </Button>
                                ))}
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="min-h-[44px] flex-1"
                                onClick={() => handleInspectPosition(pos)}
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

              {/* TAB 2: TRANSACTION HISTORY */}
              {activePortfolioTab === 'history' && (
                <div className="p-5 sm:p-6 space-y-4">
                  {overview.recentEvents.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-7 md:col-span-8">
                        <Input
                          id="events-search"
                          aria-label="Search capital markets transactions"
                          type="text"
                          placeholder="Search by ledger ID, position reference, or notes…"
                          leftAdornment={<Search className="w-4 h-4 text-slate-400" />}
                          value={eventQuery}
                          onChange={(e) => setEventQuery(e.target.value)}
                        />
                      </div>
                      <div className="sm:col-span-5 md:col-span-4">
                        <Select
                          id="events-type-filter"
                          aria-label="Filter transactions by event type"
                          value={eventTypeFilter}
                          onChange={(e) => setEventTypeFilter(e.target.value as EventTypeFilter)}
                          options={[...EVENT_TYPE_OPTIONS]}
                        />
                      </div>
                    </div>
                  )}

                  {overview.recentEvents.length === 0 ? (
                    <EmptyState
                      compact
                      icon={<FileText className="w-5 h-5" />}
                      title="No investment transactions yet"
                      description="Subscriptions, yield distributions, and redemptions posted on the ledger will appear here."
                    />
                  ) : filteredEvents.length === 0 ? (
                    <EmptyState
                      compact
                      icon={<Search className="w-5 h-5" />}
                      title="No transactions match your filter"
                      description="Clear your search query or select All Events to view recent activity."
                      action={
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-[40px]"
                          onClick={() => {
                            setEventTypeFilter('ALL');
                            setEventQuery('');
                          }}
                        >
                          Reset Filters
                        </Button>
                      }
                    />
                  ) : (
                    <>
                      {/* Desktop History Table */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                              <th className="py-2.5 pr-3 text-left font-semibold">Date &amp; Time</th>
                              <th className="py-2.5 px-3 text-left font-semibold">Event</th>
                              <th className="py-2.5 px-3 text-left font-semibold">
                                Position &amp; Notes
                              </th>
                              <th className="py-2.5 px-3 text-left font-semibold">Ledger Ref</th>
                              <th className="py-2.5 px-3 text-right font-semibold">Fee</th>
                              <th className="py-2.5 pl-3 text-right font-semibold">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {filteredEvents.map((ev) => {
                              const linked = positionsById.get(ev.positionId);
                              return (
                                <tr key={ev.id}>
                                  <td className="py-3 pr-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                    {formatCapitalMarketsDateTime(ev.createdAt)}
                                  </td>
                                  <td className="py-3 px-3 whitespace-nowrap">
                                    <Badge variant={getEventBadgeVariant(ev.eventType)} size="sm">
                                      {formatEventTypeLabel(ev.eventType)}
                                    </Badge>
                                  </td>
                                  <td className="py-3 px-3">
                                    {linked && (
                                      <p className="font-bold text-[#001B40] dark:text-white">
                                        {linked.reference} · {linked.instrumentName}
                                      </p>
                                    )}
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                      {ev.notes}
                                    </p>
                                  </td>
                                  <td className="py-3 px-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    {ev.ledgerTransactionId}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                    {formatKoboToNgn(ev.feeKobo)}
                                  </td>
                                  <td className="py-3 pl-3 text-right font-mono tabular-nums font-bold text-[#001B40] dark:text-white whitespace-nowrap">
                                    {formatKoboToNgn(ev.amountKobo)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Stacked History Cards */}
                      <div className="md:hidden space-y-3">
                        {filteredEvents.map((ev) => {
                          const linked = positionsById.get(ev.positionId);
                          return (
                            <div
                              key={ev.id}
                              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#081020] p-4 space-y-2 text-xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <Badge variant={getEventBadgeVariant(ev.eventType)} size="sm">
                                  {formatEventTypeLabel(ev.eventType)}
                                </Badge>
                                <span className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                                  {formatKoboToNgn(ev.amountKobo)}
                                </span>
                              </div>
                              {linked && (
                                <p className="font-bold text-[#001B40] dark:text-white">
                                  {linked.reference} · {linked.instrumentName}
                                </p>
                              )}
                              <p className="text-slate-600 dark:text-slate-300">{ev.notes}</p>
                              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                                <span>{formatCapitalMarketsDateTime(ev.createdAt)}</span>
                                {ev.feeKobo > 0 && (
                                  <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400">
                                    Fee: {formatKoboToNgn(ev.feeKobo)}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] font-mono text-slate-400 truncate">
                                Ref: {ev.ledgerTransactionId}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}
            </Card>

            {/* Trust, Risk & Integration Disclosures */}
            <Card variant="muted" padding="md" className="space-y-3">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0" aria-hidden="true" />
                <h2 className="font-display text-sm font-bold text-[#001B40] dark:text-white">
                  Trust, Risk &amp; Execution Disclosures
                </h2>
              </div>
              <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <li>• {CAPITAL_MARKETS_DISCLOSURES.executionModelNotice}</li>
                <li>• {CAPITAL_MARKETS_DISCLOSURES.indicativeYieldNotice}</li>
                <li>• {CAPITAL_MARKETS_DISCLOSURES.valuationBasisNotice}</li>
                <li>• {CAPITAL_MARKETS_DISCLOSURES.redemptionPolicyNotice}</li>
                <li>• {CAPITAL_MARKETS_DISCLOSURES.regulatoryAvailabilityNotice}</li>
              </ul>
            </Card>
          </>
        ) : null}

        {/* Guided Subscription / Read-Only Product Specification Modal */}
        <InvestmentSubscriptionModal
          isOpen={subscribeModalOpen}
          subscriptionsEnabled={Boolean(summary?.executionStatus.subscriptionsEnabled)}
          executionStatusNotice={summary?.executionStatus.statusNotice}
          catalog={overview?.catalog ?? []}
          initialInstrument={subscribeInstrument}
          hasActiveWallet={Boolean(overview?.hasActiveWallet)}
          kycTier={overview?.kycTier ?? 'TIER_0'}
          walletBalanceKobo={overview?.walletBalanceKobo ?? 0}
          dailyOutgoingRemainingKobo={overview?.dailyOutgoingRemainingKobo ?? 0}
          onClose={() => setSubscribeModalOpen(false)}
          onSubscribed={handleSubscribed}
          onInspectPosition={handleInspectPosition}
          onRefreshPortfolio={loadOverview}
        />

        {/* Position Details & Event Timeline Modal */}
        <InvestmentPositionDetailModal
          position={detailPosition}
          events={detailEvents}
          isOpen={Boolean(detailPosition)}
          isLoadingEvents={isLoadingDetailEvents}
          redemptionsEnabled={Boolean(summary?.executionStatus.redemptionsEnabled)}
          redemptionNotice={summary?.executionStatus.redemptionNotice}
          onClose={() => setDetailPosition(null)}
          onStartRedemption={handleStartRedemption}
        />

        {/* Guided Redemption Modal */}
        <InvestmentRedemptionModal
          position={redeemPosition}
          isOpen={Boolean(redeemPosition)}
          redemptionsEnabled={Boolean(summary?.executionStatus.redemptionsEnabled)}
          redemptionNotice={summary?.executionStatus.redemptionNotice}
          onClose={() => setRedeemPosition(null)}
          onRedeemed={handleRedeemed}
          onRefreshPortfolio={loadOverview}
        />
      </div>
    </AppShell>
  );
};
