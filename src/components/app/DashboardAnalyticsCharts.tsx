/**
 * Beyond Financials - Real-Time Customer Dashboard Analytics Charts
 *
 * Renders live, database-backed interactive Recharts visualizations for:
 *  1. NGN Wallet Balance Trend & Daily Cash Flow (Inflows vs Outflows)
 *  2. Investment Portfolio Growth (Principal + Realized Yield) & Asset Class Breakdown
 *
 * Supports 7D / 30D / 90D / 1Y timeframes, live 30-second auto-refresh with pause/resume,
 * manual refresh, and full Light / Dark theme parity.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Layers,
  Pause,
  Play,
  RefreshCw,
  TrendingUp,
  Wallet,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../../providers/AuthProvider';
import { useTheme } from '../../providers/ThemeProvider';
import { Link } from '../../router/Router';
import { apiFetch } from '../../utils/apiSession';
import { PrivacyAmount } from '../ui/PrivacyAmount';
import { formatKoboToNgn } from '../../types/ledger';
import {
  AnalyticsTimeRange,
  CustomerWealthAnalytics,
  InvestmentAssetBreakdownPoint,
  InvestmentGrowthPoint,
  WalletTimelinePoint,
} from '../../types/wealth';

const TIME_RANGES: AnalyticsTimeRange[] = ['7D', '30D', '90D', '1Y'];
const LIVE_POLL_INTERVAL_MS = 30_000;

type WalletChartMode = 'balance' | 'cashflow';
type PortfolioChartMode = 'growth' | 'breakdown';

interface DashboardAnalyticsChartsProps {
  onAnalyticsUpdated?: (analytics: CustomerWealthAnalytics) => void;
  balancesHidden?: boolean;
}

function formatCompactNgnAxis(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}₦${(abs / 1_000_000_000).toFixed(1)}B`;
  }
  if (abs >= 1_000_000) {
    return `${sign}₦${(abs / 1_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}₦${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}k`;
  }
  return `${sign}₦${abs.toFixed(0)}`;
}

function formatSignedKobo(kobo: number): string {
  const prefix = kobo > 0 ? '+' : kobo < 0 ? '-' : '';
  return `${prefix}${formatKoboToNgn(Math.abs(kobo))}`;
}

function formatUpdatedClock(iso: string | null): string {
  if (!iso) return '--:--:--';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '--:--:--';
  return parsed.toLocaleTimeString('en-NG', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

interface CustomTooltipPayloadItem<T> {
  payload: T;
}

interface WalletTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem<WalletTimelinePoint>[];
  mode: WalletChartMode;
  balancesHidden?: boolean;
}

const WalletChartTooltip: React.FC<WalletTooltipProps> = ({
  active,
  payload,
  mode,
  balancesHidden = false,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#0B1528]/95 backdrop-blur-xs px-3.5 py-2.5 shadow-lg text-xs min-w-[196px]">
      <div className="font-bold text-[#001B40] dark:text-white mb-1.5 flex items-center justify-between gap-4">
        <span>{point.label}</span>
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
          {point.txCount} {point.txCount === 1 ? 'tx' : 'txs'}
        </span>
      </div>
      <div className="space-y-1 tabular-nums">
        {mode === 'balance' ? (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400">Closing Balance</span>
              <span className="font-mono font-bold text-[#0046AD] dark:text-blue-400">
                {balancesHidden ? '₦••••••' : formatKoboToNgn(point.walletBalanceKobo)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">Inflow</span>
              <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                {balancesHidden ? '+₦••••' : `+${formatKoboToNgn(point.inflowKobo)}`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400">Outflow</span>
              <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                {balancesHidden ? '-₦••••' : `-${formatKoboToNgn(point.outflowKobo)}`}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400">Inflows</span>
              <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                {balancesHidden ? '+₦••••' : `+${formatKoboToNgn(point.inflowKobo)}`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400">Outflows</span>
              <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                {balancesHidden ? '-₦••••' : `-${formatKoboToNgn(point.outflowKobo)}`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">Closing Balance</span>
              <span className="font-mono font-semibold text-[#001B40] dark:text-slate-200">
                {balancesHidden ? '₦••••••' : formatKoboToNgn(point.walletBalanceKobo)}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

interface PortfolioGrowthTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem<InvestmentGrowthPoint>[];
  balancesHidden?: boolean;
}

const PortfolioGrowthTooltip: React.FC<PortfolioGrowthTooltipProps> = ({
  active,
  payload,
  balancesHidden = false,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#0B1528]/95 backdrop-blur-xs px-3.5 py-2.5 shadow-lg text-xs min-w-[208px]">
      <div className="font-bold text-[#001B40] dark:text-white mb-1.5">{point.label}</div>
      <div className="space-y-1 tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Total Value</span>
          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
            {balancesHidden ? '₦••••••' : formatKoboToNgn(point.totalPortfolioKobo)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
          <span className="text-slate-500 dark:text-slate-400">Active Principal</span>
          <span className="font-mono font-semibold text-[#0046AD] dark:text-blue-400">
            {balancesHidden ? '₦••••••' : formatKoboToNgn(point.investedPrincipalKobo)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Realized Yield</span>
          <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
            {balancesHidden ? '+₦••••' : `+${formatKoboToNgn(point.cumulativeYieldKobo)}`}
          </span>
        </div>
      </div>
    </div>
  );
};

interface BreakdownTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem<InvestmentAssetBreakdownPoint>[];
  balancesHidden?: boolean;
}

const AssetBreakdownTooltip: React.FC<BreakdownTooltipProps> = ({
  active,
  payload,
  balancesHidden = false,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#0B1528]/95 backdrop-blur-xs px-3.5 py-2.5 shadow-lg text-xs min-w-[210px]">
      <div className="font-bold text-[#001B40] dark:text-white mb-1.5 flex items-center justify-between gap-3">
        <span>{item.label}</span>
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
          {item.positionCount} {item.positionCount === 1 ? 'pos' : 'pos'}
        </span>
      </div>
      <div className="space-y-1 tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Active Principal</span>
          <span className="font-mono font-bold text-[#0046AD] dark:text-blue-400">
            {balancesHidden ? '₦••••••' : formatKoboToNgn(item.principalKobo)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Realized Yield</span>
          <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
            {balancesHidden ? '+₦••••' : `+${formatKoboToNgn(item.realizedYieldKobo)}`}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Est. Maturity Yield</span>
          <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
            {balancesHidden ? '+₦••••' : `+${formatKoboToNgn(item.expectedYieldKobo)}`}
          </span>
        </div>
      </div>
    </div>
  );
};

export const DashboardAnalyticsCharts: React.FC<DashboardAnalyticsChartsProps> = ({
  onAnalyticsUpdated,
  balancesHidden = false,
}) => {
  const { isDark } = useTheme();
  const { isAuthenticated } = useAuth();
  const [range, setRange] = useState<AnalyticsTimeRange>('30D');
  const [walletMode, setWalletMode] = useState<WalletChartMode>('balance');
  const [portfolioMode, setPortfolioMode] = useState<PortfolioChartMode>('growth');
  const [liveRefreshEnabled, setLiveRefreshEnabled] = useState<boolean>(true);
  const [analytics, setAnalytics] = useState<CustomerWealthAnalytics | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const requestSeqRef = useRef<number>(0);
  const onAnalyticsUpdatedRef = useRef(onAnalyticsUpdated);
  onAnalyticsUpdatedRef.current = onAnalyticsUpdated;

  const fetchAnalytics = useCallback(
    async (targetRange: AnalyticsTimeRange, silent: boolean, signal?: AbortSignal) => {
      if (!isAuthenticated) {
        setIsInitialLoading(false);
        return;
      }

      const seq = ++requestSeqRef.current;
      if (!silent) {
        setIsRefreshing(true);
      }

      try {
        const res = await apiFetch(`/api/wealth/analytics?range=${encodeURIComponent(targetRange)}`, {
          credentials: 'include',
          signal,
        });

        if (seq !== requestSeqRef.current) return;

        if (!res.ok) {
          const errPayload = await res.json().catch(() => null);
          throw new Error(
            errPayload?.message || `Unable to load live portfolio analytics (${res.status}).`
          );
        }

        const payload = await res.json();
        if (seq !== requestSeqRef.current) return;

        if (payload?.success && payload?.data) {
          setAnalytics(payload.data);
          setErrorMessage(null);
          onAnalyticsUpdatedRef.current?.(payload.data);
        } else {
          throw new Error('Unexpected analytics response format.');
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (seq !== requestSeqRef.current) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to sync real-time ledger analytics.'
        );
      } finally {
        if (seq === requestSeqRef.current) {
          setIsInitialLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [isAuthenticated]
  );

  // Fetch on mount and whenever timeframe changes
  useEffect(() => {
    const controller = new AbortController();
    fetchAnalytics(range, false, controller.signal);
    return () => controller.abort();
  }, [range, fetchAnalytics]);

  // Live 30-second polling when active
  useEffect(() => {
    if (!liveRefreshEnabled) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchAnalytics(range, true);
      }
    }, LIVE_POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [liveRefreshEnabled, range, fetchAnalytics]);

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const axisTickColor = isDark ? '#94A3B8' : '#64748B';
  const walletStroke = isDark ? '#3B82F6' : '#0046AD';
  const emeraldStroke = isDark ? '#10B981' : '#059669';
  const amberStroke = isDark ? '#F59E0B' : '#D97706';
  const formatYAxisTick = useCallback(
    (value: number) => (balancesHidden ? '••••' : formatCompactNgnAxis(value)),
    [balancesHidden]
  );

  const summary = analytics?.summary;
  const walletTimeline = analytics?.walletTimeline ?? [];
  const investmentTimeline = analytics?.investmentTimeline ?? [];
  const investmentBreakdown = analytics?.investmentBreakdown ?? [];

  const hasInvestmentActivity =
    (summary?.currentPortfolioValueKobo ?? 0) > 0 ||
    (summary?.activePositionCount ?? 0) > 0 ||
    investmentTimeline.some((pt) => pt.totalPortfolioKobo > 0);

  const hasWalletActivity =
    (summary?.currentWalletKobo ?? 0) > 0 ||
    (summary?.totalTransactionsInPeriod ?? 0) > 0 ||
    walletTimeline.some((pt) => pt.walletBalanceKobo > 0);

  return (
    <section aria-label="Real-Time Balance and Portfolio Analytics" className="space-y-4">
      {/* Section Header & Live Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#001B40] dark:text-white tracking-tight">
            Balance &amp; Portfolio Performance
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live ledger-backed NGN wallet balance history and fixed-income investment growth.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Timeframe Selector */}
          <div
            role="group"
            aria-label="Analytics timeframe"
            className="inline-flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528]"
          >
            {TIME_RANGES.map((tf) => {
              const active = range === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setRange(tf)}
                  className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer tabular-nums ${
                    active
                      ? 'bg-[#001B40] text-white dark:bg-[#0046AD] dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white'
                  }`}
                >
                  {tf}
                </button>
              );
            })}
          </div>

          {/* Live Auto-Refresh Toggle */}
          <button
            type="button"
            onClick={() => setLiveRefreshEnabled((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              liveRefreshEnabled
                ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-slate-600 dark:text-slate-300'
            }`}
            title={
              liveRefreshEnabled
                ? 'Auto-refreshing every 30 seconds. Click to pause.'
                : 'Auto-refresh paused. Click to resume.'
            }
          >
            {liveRefreshEnabled ? (
              <>
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                <Pause className="w-3 h-3" />
                <span>Live</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3" />
                <span>Paused</span>
              </>
            )}
          </button>

          {/* Manual Refresh */}
          <button
            type="button"
            onClick={() => fetchAnalytics(range, false)}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer disabled:opacity-60"
            title="Refresh live analytics now"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
              {formatUpdatedClock(analytics?.generatedAt ?? null)}
            </span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 flex items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchAnalytics(range, false)}
            className="px-2.5 py-1 rounded-md bg-rose-600 text-white font-bold hover:bg-rose-700 transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Dual Interactive Recharts Panels */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Panel 1: NGN Wallet Balance & Cash Flow */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0C172B] p-5 flex flex-col justify-between">
          <div>
            {/* Card Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/90">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400">
                  <Wallet className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#001B40] dark:text-white">
                    NGN Wallet Balance &amp; Cash Flow
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Double-entry ledger trajectory ({range})
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081020]">
                <button
                  type="button"
                  onClick={() => setWalletMode('balance')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer ${
                    walletMode === 'balance'
                      ? 'bg-white dark:bg-slate-800 text-[#001B40] dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Balance
                </button>
                <button
                  type="button"
                  onClick={() => setWalletMode('cashflow')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer inline-flex items-center gap-1 ${
                    walletMode === 'cashflow'
                      ? 'bg-white dark:bg-slate-800 text-[#001B40] dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <BarChart3 className="w-3 h-3" />
                  <span>Cash Flow</span>
                </button>
              </div>
            </div>

            {/* KPI Summary Row */}
            <div className="grid grid-cols-3 gap-3 py-4 tabular-nums">
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Current Balance
                </div>
                <div className="mt-0.5 text-base sm:text-lg font-black font-mono text-[#001B40] dark:text-white truncate">
                  <PrivacyAmount
                    value={formatKoboToNgn(summary?.currentWalletKobo ?? 0)}
                    hidden={balancesHidden}
                    ariaHiddenLabel="Hidden current wallet balance"
                  />
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {range} Net Change
                </div>
                <div
                  className={`mt-0.5 text-sm sm:text-base font-bold font-mono truncate ${
                    (summary?.walletNetChangeKobo ?? 0) > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : (summary?.walletNetChangeKobo ?? 0) < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <PrivacyAmount
                    value={formatSignedKobo(summary?.walletNetChangeKobo ?? 0)}
                    hidden={balancesHidden}
                    mask="₦••••"
                    ariaHiddenLabel="Hidden period net change"
                  />
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Inflow / Outflow
                </div>
                <div className="mt-0.5 flex flex-col text-[11px] font-mono font-semibold leading-tight">
                  <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-0.5 truncate">
                    <ArrowDownLeft className="w-3 h-3 flex-shrink-0" />
                    <PrivacyAmount
                      value={formatKoboToNgn(summary?.totalPeriodInflowKobo ?? 0)}
                      hidden={balancesHidden}
                      mask="₦••••"
                      ariaHiddenLabel="Hidden period inflow"
                    />
                  </span>
                  <span className="text-amber-600 dark:text-amber-400 inline-flex items-center gap-0.5 truncate">
                    <ArrowUpRight className="w-3 h-3 flex-shrink-0" />
                    <PrivacyAmount
                      value={formatKoboToNgn(summary?.totalPeriodOutflowKobo ?? 0)}
                      hidden={balancesHidden}
                      mask="₦••••"
                      ariaHiddenLabel="Hidden period outflow"
                    />
                  </span>
                </div>
              </div>
            </div>

            {/* Recharts Visualization */}
            <div className="h-[260px] w-full">
              {isInitialLoading ? (
                <div className="h-full w-full rounded-xl bg-slate-100/80 dark:bg-slate-800/50 animate-pulse" />
              ) : walletMode === 'balance' ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={walletTimeline}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="bfWalletBalanceGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={walletStroke} stopOpacity={isDark ? 0.34 : 0.22} />
                        <stop offset="95%" stopColor={walletStroke} stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={22}
                    />
                    <YAxis
                      tickFormatter={formatYAxisTick}
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={58}
                    />
                    <Tooltip
                      content={<WalletChartTooltip mode="balance" balancesHidden={balancesHidden} />}
                      cursor={{ stroke: axisTickColor, strokeDasharray: '3 3', strokeOpacity: 0.5 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="walletBalanceNgn"
                      name="Wallet Balance"
                      stroke={walletStroke}
                      strokeWidth={2.25}
                      fill="url(#bfWalletBalanceGrad)"
                      activeDot={{ r: 4.5, strokeWidth: 2, fill: walletStroke }}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={walletTimeline}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                    barGap={2}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={22}
                    />
                    <YAxis
                      tickFormatter={formatYAxisTick}
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={58}
                    />
                    <Tooltip
                      content={<WalletChartTooltip mode="cashflow" balancesHidden={balancesHidden} />}
                      cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                    />
                    <Bar
                      dataKey="inflowNgn"
                      name="Inflows"
                      fill={emeraldStroke}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={22}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="outflowNgn"
                      name="Outflows"
                      fill={amberStroke}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={22}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Card Footer */}
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/90 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 tabular-nums inline-flex items-baseline gap-1 flex-wrap">
              {hasWalletActivity ? (
                <>
                  <span>
                    {summary?.totalTransactionsInPeriod ?? 0} ledger entries in {range} · Vaults:
                  </span>
                  <PrivacyAmount
                    value={formatKoboToNgn(summary?.savingsVaultsKobo ?? 0)}
                    hidden={balancesHidden}
                    mask="₦••••"
                    className="font-mono"
                    ariaHiddenLabel="Hidden vaults balance"
                  />
                </>
              ) : (
                'No wallet ledger movements recorded in this timeframe yet.'
              )}
            </span>
            <Link
              to="/app/wallet"
              className="font-bold text-[#0046AD] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              <span>{analytics?.hasActiveWallet ? 'Manage Wallet' : 'Activate Wallet'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Panel 2: Investment Portfolio Growth & Asset Allocation */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0C172B] p-5 flex flex-col justify-between">
          <div>
            {/* Card Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/90">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#001B40] dark:text-white">
                    Investment Portfolio Growth
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Fixed-income principal &amp; realized yield ({range})
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081020]">
                <button
                  type="button"
                  onClick={() => setPortfolioMode('growth')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer ${
                    portfolioMode === 'growth'
                      ? 'bg-white dark:bg-slate-800 text-[#001B40] dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Growth
                </button>
                <button
                  type="button"
                  onClick={() => setPortfolioMode('breakdown')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer inline-flex items-center gap-1 ${
                    portfolioMode === 'breakdown'
                      ? 'bg-white dark:bg-slate-800 text-[#001B40] dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  <span>Asset Mix</span>
                </button>
              </div>
            </div>

            {/* KPI Summary Row */}
            <div className="grid grid-cols-3 gap-3 py-4 tabular-nums">
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Portfolio Value
                </div>
                <div className="mt-0.5 text-base sm:text-lg font-black font-mono text-[#001B40] dark:text-white truncate">
                  <PrivacyAmount
                    value={formatKoboToNgn(summary?.currentPortfolioValueKobo ?? 0)}
                    hidden={balancesHidden}
                    ariaHiddenLabel="Hidden portfolio value"
                  />
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Active Principal
                </div>
                <div className="mt-0.5 text-sm sm:text-base font-bold font-mono text-[#0046AD] dark:text-blue-400 truncate">
                  <PrivacyAmount
                    value={formatKoboToNgn(summary?.currentInvestedPrincipalKobo ?? 0)}
                    hidden={balancesHidden}
                    mask="₦••••"
                    ariaHiddenLabel="Hidden active principal"
                  />
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Realized / Est. Yield
                </div>
                <div className="mt-0.5 flex flex-col text-[11px] font-mono font-semibold leading-tight">
                  <span className="text-emerald-600 dark:text-emerald-400 truncate">
                    <PrivacyAmount
                      value={`+${formatKoboToNgn(summary?.totalRealizedYieldKobo ?? 0)}`}
                      hidden={balancesHidden}
                      mask="+₦••••"
                      ariaHiddenLabel="Hidden realized yield"
                    />
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 truncate inline-flex items-baseline gap-1">
                    <span>Est.</span>
                    <PrivacyAmount
                      value={`+${formatKoboToNgn(summary?.expectedMaturityYieldKobo ?? 0)}`}
                      hidden={balancesHidden}
                      mask="+₦••••"
                      ariaHiddenLabel="Hidden estimated maturity yield"
                    />
                  </span>
                </div>
              </div>
            </div>

            {/* Recharts Visualization */}
            <div className="h-[260px] w-full">
              {isInitialLoading ? (
                <div className="h-full w-full rounded-xl bg-slate-100/80 dark:bg-slate-800/50 animate-pulse" />
              ) : portfolioMode === 'growth' ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={investmentTimeline}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="bfPortfolioTotalGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={emeraldStroke} stopOpacity={isDark ? 0.34 : 0.22} />
                        <stop offset="95%" stopColor={emeraldStroke} stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="bfPortfolioPrincipalGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={walletStroke} stopOpacity={isDark ? 0.22 : 0.14} />
                        <stop offset="95%" stopColor={walletStroke} stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={22}
                    />
                    <YAxis
                      tickFormatter={formatYAxisTick}
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={58}
                    />
                    <Tooltip
                      content={<PortfolioGrowthTooltip balancesHidden={balancesHidden} />}
                      cursor={{ stroke: axisTickColor, strokeDasharray: '3 3', strokeOpacity: 0.5 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="totalPortfolioNgn"
                      name="Total Portfolio"
                      stroke={emeraldStroke}
                      strokeWidth={2.25}
                      fill="url(#bfPortfolioTotalGrad)"
                      activeDot={{ r: 4.5, strokeWidth: 2, fill: emeraldStroke }}
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="investedPrincipalNgn"
                      name="Active Principal"
                      stroke={walletStroke}
                      strokeWidth={1.75}
                      strokeDasharray="4 3"
                      fill="url(#bfPortfolioPrincipalGrad)"
                      activeDot={{ r: 3.5, strokeWidth: 1.5, fill: walletStroke }}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={investmentBreakdown}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      interval={0}
                    />
                    <YAxis
                      tickFormatter={formatYAxisTick}
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={58}
                    />
                    <Tooltip
                      content={<AssetBreakdownTooltip balancesHidden={balancesHidden} />}
                      cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                    />
                    <Bar
                      dataKey="principalNgn"
                      name="Active Principal"
                      fill={walletStroke}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={44}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Card Footer */}
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/90 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 tabular-nums inline-flex items-baseline gap-1 flex-wrap">
              {hasInvestmentActivity ? (
                <>
                  <span>
                    {summary?.activePositionCount ?? 0} active fixed-income{' '}
                    {(summary?.activePositionCount ?? 0) === 1 ? 'position' : 'positions'} · {range} delta:
                  </span>
                  <PrivacyAmount
                    value={formatSignedKobo(summary?.portfolioPeriodChangeKobo ?? 0)}
                    hidden={balancesHidden}
                    mask="₦••••"
                    className="font-mono"
                    ariaHiddenLabel="Hidden portfolio period delta"
                  />
                </>
              ) : (
                'Subscribe to Money Market, T-Bills, or Sovereign Bonds to track portfolio growth.'
              )}
            </span>
            <div className="inline-flex items-center gap-3">
              <Link
                to="/app/investments"
                className="font-bold text-[#0046AD] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
              >
                <span>Investments</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                to="/app/wealth"
                className="font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0046AD] dark:hover:text-blue-400 inline-flex items-center gap-1"
              >
                <span>Wealth Hub</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
