/**
 * Beyond Financials - Acquisition & Waitlist Analytics Dashboard
 *
 * Strictly reports live pre-launch acquisition metrics from /api/admin/leads/stats.
 * Standardized with KpiGrid + StatCard and full light/dark theme parity.
 */

import React from 'react';
import {
  Users,
  UserPlus,
  UserCheck,
  CheckCircle2,
  TrendingUp,
  Landmark,
  PiggyBank,
  HandCoins,
  CreditCard,
  LineChart,
  Coins,
  Globe,
} from 'lucide-react';
import { KpiGrid, StatCard } from '../ui/StatCard';
import { Badge } from '../ui/Badge';
import { LeadAnalyticsSummary, InterestCategory } from '../../types/domain';

interface LeadAnalyticsDashboardProps {
  summary: LeadAnalyticsSummary | null;
  isLoading: boolean;
  activeStatus?: string;
  onFilterInterest?: (interest: InterestCategory) => void;
  onFilterStatus?: (status: string) => void;
}

export const LeadAnalyticsDashboard: React.FC<LeadAnalyticsDashboardProps> = ({
  summary,
  isLoading,
  activeStatus = 'ALL',
  onFilterInterest,
  onFilterStatus,
}) => {
  if (isLoading && !summary) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 animate-pulse">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-32 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-800"
          />
        ))}
      </div>
    );
  }

  const total = summary?.totalLeads ?? 0;
  const newCount = summary?.newLeads ?? 0;
  const contactedCount = summary?.contactedLeads ?? 0;
  const qualifiedCount = summary?.qualifiedLeads ?? 0;
  const convertedCount = summary?.convertedLeads ?? 0;
  const unsubscribedCount = summary?.unsubscribedLeads ?? 0;
  const activePipelineCount = contactedCount + qualifiedCount;

  const newShare = total > 0 ? Math.round((newCount / total) * 100) : 0;
  const conversionShare = total > 0 ? Math.round((convertedCount / total) * 100) : 0;

  const statusChips: Array<{ id: string; label: string; count: number }> = [
    { id: 'ALL', label: 'All Leads', count: total },
    { id: 'NEW', label: 'New', count: newCount },
    { id: 'CONTACTED', label: 'Contacted', count: contactedCount },
    { id: 'QUALIFIED', label: 'Qualified', count: qualifiedCount },
    { id: 'CONVERTED', label: 'Converted', count: convertedCount },
    { id: 'UNSUBSCRIBED', label: 'Opt-Outs', count: unsubscribedCount },
  ];

  const interestConfig: Array<{
    key: InterestCategory;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    color: string;
  }> = [
    { key: 'BANKING', label: 'Digital Banking', icon: Landmark, color: 'text-[#0046AD] dark:text-blue-400' },
    { key: 'SAVINGS', label: 'Smart Savings', icon: PiggyBank, color: 'text-emerald-600 dark:text-emerald-400' },
    { key: 'LOANS', label: 'Personal & SME Loans', icon: HandCoins, color: 'text-amber-600 dark:text-amber-400' },
    { key: 'PAYMENTS', label: 'Bill Payments', icon: CreditCard, color: 'text-indigo-600 dark:text-indigo-400' },
    { key: 'INVESTMENTS', label: 'Capital Markets', icon: LineChart, color: 'text-purple-600 dark:text-purple-400' },
    { key: 'CRYPTO', label: 'Digital Assets (Future)', icon: Coins, color: 'text-cyan-600 dark:text-cyan-400' },
  ];

  return (
    <div className="space-y-5">
      {/* Standardized 4-Column KPI Grid */}
      <KpiGrid columns={4} label="Lead acquisition overview">
        <StatCard
          tone="brand"
          label="Total Waitlist Leads"
          value={total.toLocaleString()}
          icon={<Users />}
          badge={<Badge variant="blue" size="sm">Live Pipeline</Badge>}
          subtext={`${unsubscribedCount.toLocaleString()} opted out`}
        />
        <StatCard
          label="New Inbound Leads"
          value={newCount.toLocaleString()}
          icon={<UserPlus />}
          badge={<Badge variant={newCount > 0 ? 'blue' : 'default'} size="sm">{newShare}% share</Badge>}
          subtext="Awaiting initial outreach"
        />
        <StatCard
          label="Contacted & Qualified"
          value={activePipelineCount.toLocaleString()}
          icon={<UserCheck />}
          badge={<Badge variant="info" size="sm">{qualifiedCount} qualified</Badge>}
          subtext={`${contactedCount.toLocaleString()} contacted · ${qualifiedCount.toLocaleString()} high intent`}
        />
        <StatCard
          label="Converted Early Access"
          value={convertedCount.toLocaleString()}
          icon={<CheckCircle2 />}
          badge={<Badge variant="success" size="sm">{conversionShare}% rate</Badge>}
          subtext="Early access invitations issued"
        />
      </KpiGrid>

      {/* Quick Lifecycle Filter Strip */}
      {onFilterStatus && (
        <div className="flex flex-wrap items-center gap-2">
          {statusChips.map((chip) => {
            const isActive = activeStatus === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => onFilterStatus(chip.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#001B40] dark:bg-[#0046AD] text-white'
                    : 'bg-white dark:bg-[#0C172B] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <span>{chip.label}</span>
                <span className="font-mono tabular-nums opacity-80">{chip.count.toLocaleString()}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Breakdown Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Product Interest Distribution */}
        <div className="lg:col-span-2 bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-[#001B40] dark:text-white font-display flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#0046AD] dark:text-blue-400" />
                Product Interest Distribution
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Click any product category to filter the waitlist table below.
              </p>
            </div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
              {interestConfig.length} Categories
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {interestConfig.map((item) => {
              const count = summary?.byInterest?.[item.key] || 0;
              const percentage = total > 0 ? Math.round((count / total) * 100) : 0;
              const Icon = item.icon;

              return (
                <button
                  type="button"
                  key={item.key}
                  onClick={() => onFilterInterest && onFilterInterest(item.key)}
                  className="text-left p-3.5 bg-slate-50/80 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 rounded-xl hover:border-[#0046AD]/50 dark:hover:border-blue-500/50 transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-2 mb-2 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 ${item.color}`} />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 group-hover:text-[#0046AD] dark:group-hover:text-blue-300 truncate">
                      {item.label}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-lg font-bold font-display text-[#001B40] dark:text-white tabular-nums">
                      {count.toLocaleString()}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {percentage}%
                    </span>
                  </div>

                  <div className="w-full bg-slate-200/80 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden mt-2.5">
                    <div
                      className="bg-[#0046AD] dark:bg-blue-500 h-full rounded-full transition-all duration-300"
                      style={{ width: `${count > 0 ? Math.max(4, percentage) : 0}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Acquisition Source Attribution */}
        <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-2xs flex flex-col">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-[#001B40] dark:text-white font-display flex items-center gap-2">
              <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Acquisition Channels
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Inbound attribution breakdown by source
            </p>
          </div>

          <div className="space-y-2 flex-1 max-h-[240px] overflow-y-auto pr-1">
            {summary?.bySource && Object.keys(summary.bySource).length > 0 ? (
              Object.entries(summary.bySource)
                .sort(([, a], [, b]) => Number(b) - Number(a))
                .map(([sourceName, countVal]) => {
                  const count = Number(countVal) || 0;
                  const share = total > 0 ? Math.round((count / total) * 100) : 0;
                  return (
                    <div
                      key={sourceName}
                      className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50/80 dark:bg-[#081020] border border-slate-100 dark:border-slate-800/80 rounded-xl text-xs"
                    >
                      <span className="font-semibold text-slate-700 dark:text-slate-200 capitalize truncate">
                        {sourceName.toLowerCase().replace(/_/g, ' ')}
                      </span>
                      <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                        <span className="font-bold text-[#001B40] dark:text-white">
                          {count.toLocaleString()}
                        </span>
                        <span className="text-slate-400 text-[11px]">{share}%</span>
                      </div>
                    </div>
                  );
                })
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">
                No channel attribution data recorded yet.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
