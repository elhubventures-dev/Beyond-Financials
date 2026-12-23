/**
 * Beyond Financials - Customer Dashboard Financial Analytics Section
 *
 * Uses authoritative `/api/wealth/analytics` buckets rendered via Recharts.
 * Highlights Monthly Inflows vs Outflows comparison (default 1Y monthly buckets)
 * with 7D / 30D / 90D / 1Y timeframe switching, optional Balance Trend mode,
 * currency formatting, privacy masking, and an honest empty state when
 * insufficient ledger history exists.
 */

import React, { useCallback, useState } from 'react';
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
  ArrowUpRight,
  BarChart3,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { useTheme } from '../../../providers/ThemeProvider';
import { Card } from '../../ui/Card';
import { AlertBanner } from '../../ui/AlertBanner';
import { EmptyState } from '../../ui/EmptyState';
import { LoadingState } from '../../ui/LoadingState';
import { Button } from '../../ui/Button';
import { PrivacyAmount } from '../../ui/PrivacyAmount';
import { formatKoboToNgn } from '../../../types/ledger';
import {
  AnalyticsTimeRange,
  CustomerWealthAnalytics,
  WalletTimelinePoint,
} from '../../../types/wealth';
import { DashboardCashFlowSummary } from '../../../utils/dashboardViewModel';

const TIME_RANGES: AnalyticsTimeRange[] = ['7D', '30D', '90D', '1Y'];

type ChartViewMode = 'cashflow' | 'balance';

export interface DashboardAnalyticsSectionProps {
  analytics: CustomerWealthAnalytics | null;
  cashFlow: DashboardCashFlowSummary;
  range: AnalyticsTimeRange;
  onRangeChange: (nextRange: AnalyticsTimeRange) => void;
  isLoading: boolean;
  isRefreshing: boolean;
  errorMessage: string | null;
  onRetry: () => void;
  balancesHidden: boolean;
  onOpenAddMoney: () => void;
}

function formatCompactNgnAxis(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}₦${(abs / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${sign}₦${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}₦${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}k`;
  return `${sign}₦${abs.toFixed(0)}`;
}

interface AnalyticsTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: WalletTimelinePoint }>;
  mode: ChartViewMode;
  balancesHidden: boolean;
}

const AnalyticsTooltip: React.FC<AnalyticsTooltipProps> = ({
  active,
  payload,
  mode,
  balancesHidden,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#0B1528]/95 backdrop-blur-xs px-3.5 py-2.5 shadow-lg text-xs min-w-[200px]">
      <div className="font-bold text-[#001B40] dark:text-white mb-1.5 flex items-center justify-between gap-3">
        <span>{pt.label}</span>
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
          {pt.txCount} {pt.txCount === 1 ? 'entry' : 'entries'}
        </span>
      </div>
      <div className="space-y-1 tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Inflows</span>
          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
            {balancesHidden ? '+₦••••' : `+${formatKoboToNgn(pt.inflowKobo)}`}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Outflows</span>
          <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
            {balancesHidden ? '-₦••••' : `-${formatKoboToNgn(pt.outflowKobo)}`}
          </span>
        </div>
        {mode === 'balance' && (
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">Closing Balance</span>
            <span className="font-mono font-bold text-[#0046AD] dark:text-blue-400">
              {balancesHidden ? '₦••••••' : formatKoboToNgn(pt.walletBalanceKobo)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

export const DashboardAnalyticsSection: React.FC<DashboardAnalyticsSectionProps> = ({
  analytics,
  cashFlow,
  range,
  onRangeChange,
  isLoading,
  isRefreshing,
  errorMessage,
  onRetry,
  balancesHidden,
  onOpenAddMoney,
}) => {
  const { isDark } = useTheme();
  const [chartMode, setChartMode] = useState<ChartViewMode>('cashflow');

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const axisTickColor = isDark ? '#94A3B8' : '#64748B';
  const inflowColor = isDark ? '#10B981' : '#059669';
  const outflowColor = isDark ? '#FBBF24' : '#D97706';
  const balanceColor = isDark ? '#3B82F6' : '#0046AD';

  const formatYAxis = useCallback(
    (value: number) => (balancesHidden ? '••••' : formatCompactNgnAxis(value)),
    [balancesHidden]
  );

  const timeline = analytics?.walletTimeline ?? [];
  const hasBalanceHistory = timeline.some((pt) => pt.walletBalanceKobo > 0);
  const canRenderChart = chartMode === 'cashflow' ? cashFlow.hasData : hasBalanceHistory || cashFlow.hasData;

  return (
    <section aria-label="Financial cash flow analytics">
      <Card className="space-y-5">
        {/* Header & Interactive Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-0.5 min-w-0">
            <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white tracking-tight">
              Cash Flow Analytics
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {range === '1Y'
                ? 'Monthly inflows vs outflows'
                : `${cashFlow.periodLabel} inflows vs outflows`}{' '}
              <span aria-hidden="true">·</span>{' '}
              <span className="font-mono tabular-nums">{cashFlow.dateRangeLabel}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Toggle */}
            <div
              role="group"
              aria-label="Chart view mode"
              className="inline-flex items-center p-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081020]"
            >
              <button
                type="button"
                onClick={() => setChartMode('cashflow')}
                aria-pressed={chartMode === 'cashflow'}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  chartMode === 'cashflow'
                    ? 'bg-white dark:bg-slate-800 text-[#001B40] dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Inflows vs Outflows</span>
              </button>
              <button
                type="button"
                onClick={() => setChartMode('balance')}
                aria-pressed={chartMode === 'balance'}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  chartMode === 'balance'
                    ? 'bg-white dark:bg-slate-800 text-[#001B40] dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Balance</span>
              </button>
            </div>

            {/* Range Selector */}
            <div
              role="group"
              aria-label="Analytics date range"
              className="inline-flex items-center p-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081020]"
            >
              {TIME_RANGES.map((tf) => {
                const active = range === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => onRangeChange(tf)}
                    aria-pressed={active}
                    className={`min-h-[34px] min-w-[38px] px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                      active
                        ? 'bg-[#001B40] dark:bg-[#0046AD] text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white'
                    }`}
                  >
                    {tf}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onRetry}
              disabled={isRefreshing}
              aria-label="Refresh cash flow analytics"
              title="Refresh analytics"
              className="min-h-[42px] min-w-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081020] text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]"
            >
              <RefreshCw
                className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {/* Error Notice */}
        {errorMessage && (
          <AlertBanner
            variant="error"
            title="Unable to sync live cash flow analytics"
            action={
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                Retry Analytics
              </Button>
            }
          >
            {errorMessage}
          </AlertBanner>
        )}

        {/* Summary Figures Row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 tabular-amount w-full min-w-0">
          <div className="min-w-0">
            <p className="text-xs font-semibold leading-snug tracking-[0.01em] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>{range === '1Y' ? '12-Month Inflows' : `${cashFlow.periodLabel} Inflows`}</span>
            </p>
            <div className="mt-1.5 font-display text-xl sm:text-2xl font-bold tracking-tight leading-tight text-emerald-700 dark:text-emerald-400 tabular-amount truncate">
              <PrivacyAmount
                value={`+${formatKoboToNgn(cashFlow.inflowKobo)}`}
                hidden={balancesHidden}
                mask="+₦••••"
                ariaHiddenLabel="Hidden total period inflows"
              />
            </div>
          </div>

          <div className="min-w-0">
            <p className="text-xs font-semibold leading-snug tracking-[0.01em] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
              <ArrowUpRight className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>{range === '1Y' ? '12-Month Outflows' : `${cashFlow.periodLabel} Outflows`}</span>
            </p>
            <div className="mt-1.5 font-display text-xl sm:text-2xl font-bold tracking-tight leading-tight text-amber-700 dark:text-amber-400 tabular-amount truncate">
              <PrivacyAmount
                value={`-${formatKoboToNgn(cashFlow.outflowKobo)}`}
                hidden={balancesHidden}
                mask="-₦••••"
                ariaHiddenLabel="Hidden total period outflows"
              />
            </div>
          </div>

          <div className="min-w-0">
            <p className="text-xs font-semibold leading-snug tracking-[0.01em] text-slate-500 dark:text-slate-400">
              Net Cash Flow ({cashFlow.transactionCount}{' '}
              {cashFlow.transactionCount === 1 ? 'entry' : 'entries'})
            </p>
            <div
              className={`mt-1.5 font-display text-xl sm:text-2xl font-bold tracking-tight leading-tight tabular-amount truncate ${
                cashFlow.netKobo > 0
                  ? 'text-[#0046AD] dark:text-blue-400'
                  : cashFlow.netKobo < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-[#001B40] dark:text-slate-200'
              }`}
            >
              <PrivacyAmount
                value={`${cashFlow.netKobo > 0 ? '+' : cashFlow.netKobo < 0 ? '-' : ''}${formatKoboToNgn(
                  Math.abs(cashFlow.netKobo)
                )}`}
                hidden={balancesHidden}
                mask="₦••••"
                ariaHiddenLabel="Hidden net cash flow"
              />
            </div>
          </div>
        </div>

        {/* Chart Viewport */}
        {isLoading && !analytics ? (
          <LoadingState variant="skeleton" rows={2} label="Loading cash flow analytics chart" />
        ) : !canRenderChart ? (
          <EmptyState
            compact
            icon={<BarChart3 className="w-5 h-5" />}
            title="No ledger cash flow recorded in this range yet"
            description="Once you fund your wallet, receive transfers, or make payments, your real inflows and outflows will appear here."
            action={
              <Button type="button" variant="primary" size="sm" onClick={onOpenAddMoney}>
                Add Money
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">
            <div className="h-[240px] sm:h-[270px] w-full">
              {chartMode === 'cashflow' ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={timeline}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                    barGap={3}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={18}
                    />
                    <YAxis
                      tickFormatter={formatYAxis}
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={60}
                    />
                    <Tooltip
                      content={<AnalyticsTooltip mode="cashflow" balancesHidden={balancesHidden} />}
                      cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                    />
                    <Bar
                      dataKey="inflowNgn"
                      name="Inflows"
                      fill={inflowColor}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={20}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="outflowNgn"
                      name="Outflows"
                      fill={outflowColor}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={20}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={timeline}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="bfDashboardBalanceGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop
                          offset="5%"
                          stopColor={balanceColor}
                          stopOpacity={isDark ? 0.34 : 0.2}
                        />
                        <stop offset="95%" stopColor={balanceColor} stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={18}
                    />
                    <YAxis
                      tickFormatter={formatYAxis}
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={60}
                    />
                    <Tooltip
                      content={<AnalyticsTooltip mode="balance" balancesHidden={balancesHidden} />}
                      cursor={{ stroke: axisTickColor, strokeDasharray: '3 3', strokeOpacity: 0.5 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="walletBalanceNgn"
                      name="Wallet Balance"
                      stroke={balanceColor}
                      strokeWidth={2.25}
                      fill="url(#bfDashboardBalanceGrad)"
                      activeDot={{ r: 4.5, strokeWidth: 2, fill: balanceColor }}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Clean Chart Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-4">
                {chartMode === 'cashflow' ? (
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-500" aria-hidden="true" />
                      <span>Inflows (NGN)</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 dark:bg-[#FBBF24]" aria-hidden="true" />
                      <span>Outflows (NGN)</span>
                    </span>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#0046AD] dark:bg-blue-500" aria-hidden="true" />
                    <span>Closing Wallet Balance (NGN)</span>
                  </span>
                )}
              </div>
              <span>Authoritative double-entry ledger data</span>
            </div>
          </div>
        )}
      </Card>
    </section>
  );
};
