import React from 'react';
import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { Link } from '../../../router/Router';
import { KycTier } from '../../../types/kyc';
import { UnifiedWealthOverview } from '../../../types/wealth';
import {
  WEALTH_WORKSPACE_COPY,
  WealthBadgeTone,
  WealthOverviewKpiSummary,
  formatKycTierLabel,
  getWealthReadinessProgress,
  summarizeWealthOverviewKpis,
} from '../../../utils/wealthViewModel';
import { AlertBanner } from '../../ui/AlertBanner';
import { Badge, BadgeVariant } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { CircularProgress } from '../../ui/CircularProgress';
import { KpiGrid, StatCard, StatCardTone } from '../../ui/StatCard';
import { WealthProfileSection } from './WealthProfileSection';

export type WealthWorkspaceTab =
  | 'overview'
  | 'suitability'
  | 'watchlist'
  | 'risk'
  | 'activity';

function mapToneToBadgeVariant(tone: WealthBadgeTone): BadgeVariant {
  switch (tone) {
    case 'success':
      return 'success';
    case 'warning':
      return 'warning';
    case 'danger':
      return 'danger';
    case 'info':
      return 'info';
    default:
      return 'slate';
  }
}

function mapToneToStatTone(tone: WealthBadgeTone): StatCardTone {
  switch (tone) {
    case 'success':
      return 'success';
    case 'warning':
      return 'warning';
    case 'danger':
      return 'danger';
    default:
      return 'default';
  }
}

export interface WealthOverviewKpiGridProps {
  summary: WealthOverviewKpiSummary;
  kycTier: KycTier;
  onNavigateTab?: (tab: WealthWorkspaceTab) => void;
}

/**
 * Standardized 4-card Wealth & Digital Assets KPI strip.
 * Uses only authoritative backend fields (suitability, server risk label,
 * compliance enrollment state, and curated watchlist counts).
 */
export const WealthOverviewKpiGrid: React.FC<WealthOverviewKpiGridProps> = ({
  summary,
  kycTier,
  onNavigateTab,
}) => {
  return (
    <KpiGrid columns={4} label="Wealth and digital assets status summary">
      <StatCard
        label="Suitability Status"
        value={summary.suitabilityStatusLabel}
        subtext={summary.suitabilitySubtext}
        tone={summary.suitabilityCompleted ? 'success' : 'warning'}
        icon={<ClipboardCheck />}
        badge={
          <Badge variant={mapToneToBadgeVariant(summary.suitabilityTone)} size="sm">
            {formatKycTierLabel(kycTier)}
          </Badge>
        }
        onClick={onNavigateTab ? () => onNavigateTab('suitability') : undefined}
      />

      <StatCard
        label="Risk Profile"
        value={summary.riskProfileLabel}
        subtext={summary.riskProfileSubtext}
        tone={summary.riskProfileScore !== null ? 'brand' : 'default'}
        icon={<ShieldCheck />}
        badge={
          summary.riskProfileScore !== null ? (
            <Badge variant="amber" size="sm">
              {summary.riskProfileScore}/100
            </Badge>
          ) : (
            <Badge variant="slate" size="sm">
              Server-Assigned
            </Badge>
          )
        }
        onClick={onNavigateTab ? () => onNavigateTab('suitability') : undefined}
      />

      <StatCard
        label="Wealth Enrollment Status"
        value={summary.enrollmentHeadline}
        subtext={summary.enrollmentSubtext}
        tone={mapToneToStatTone(summary.enrollmentTone)}
        icon={<ShieldAlert />}
        badge={
          summary.pendingProgramCount > 0 ? (
            <Badge variant="warning" size="sm">
              {summary.pendingProgramCount} pending
            </Badge>
          ) : summary.approvedProgramCount > 0 ? (
            <Badge variant="success" size="sm">
              Pre-Access
            </Badge>
          ) : undefined
        }
        onClick={onNavigateTab ? () => onNavigateTab('suitability') : undefined}
      />

      <StatCard
        label="Watchlisted Assets"
        value={`${summary.watchlistCount} / ${summary.catalogCount}`}
        subtext={summary.watchlistSubtext}
        tone="default"
        icon={<Bookmark />}
        badge={
          summary.digitalAssetWatchlistCount > 0 ? (
            <Badge variant="info" size="sm">
              {summary.digitalAssetWatchlistCount} Digital
            </Badge>
          ) : (
            <Badge variant="slate" size="sm">
              Reference Only
            </Badge>
          )
        }
        onClick={onNavigateTab ? () => onNavigateTab('watchlist') : undefined}
      />
    </KpiGrid>
  );
};

export interface WealthOverviewSectionProps {
  overview: UnifiedWealthOverview;
  formatNgnKobo: (kobo: number) => string;
  onNavigateTab: (tab: WealthWorkspaceTab) => void;
}

export const WealthOverviewSection: React.FC<WealthOverviewSectionProps> = ({
  overview,
  formatNgnKobo,
  onNavigateTab,
}) => {
  const kpiSummary = summarizeWealthOverviewKpis(overview);
  const readiness = getWealthReadinessProgress(overview);
  const { portfolio } = overview;

  return (
    <div className="space-y-6">
      <WealthOverviewKpiGrid
        summary={kpiSummary}
        kycTier={overview.kycTier}
        onNavigateTab={onNavigateTab}
      />

      <AlertBanner
        variant="info"
        title="Compliance Pre-Onboarding & Reference Workspace"
      >
        <p>
          {WEALTH_WORKSPACE_COPY.nonExecutionDisclosure}{' '}
          {WEALTH_WORKSPACE_COPY.livePricingNotice}
        </p>
      </AlertBanner>

      <WealthProfileSection
        overview={overview}
        onEditSuitability={() => onNavigateTab('suitability')}
        showProgramMatrix={false}
        headingLevel="h2"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Wealth Readiness Checklist */}
        <Card className="lg:col-span-7 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0046AD] dark:text-[#60A5FA]">
                Onboarding Readiness
              </p>
              <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white">
                Wealth Pre-Access Checklist
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Complete your investor suitability profile and KYC verification to qualify for regulated wealth programs when external rails activate.
              </p>
            </div>
            <CircularProgress
              value={readiness.percent}
              size={60}
              strokeWidth={5}
              tone={readiness.percent === 100 ? 'emerald' : 'royal'}
              ariaLabel={`Wealth readiness ${readiness.percent}% complete`}
            />
          </div>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {readiness.steps.map((step) => (
              <li
                key={step.id}
                className="py-3 first:pt-0 last:pb-0 flex items-start gap-3"
              >
                {step.completed ? (
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : (
                  <Circle
                    className="w-5 h-5 text-slate-300 dark:text-slate-600 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#001B40] dark:text-white">
                    {step.label}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    {step.detail}
                  </p>
                </div>
                <span
                  className={`text-xs font-semibold shrink-0 ${
                    step.completed
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {step.completed ? 'Done' : 'Pending'}
                </span>
              </li>
            ))}
          </ul>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2.5">
            <Button
              variant="primary"
              size="sm"
              onClick={() => onNavigateTab('suitability')}
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              {kpiSummary.suitabilityCompleted
                ? 'Review Suitability & Programs'
                : 'Complete Suitability Assessment'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onNavigateTab('watchlist')}
            >
              Browse Digital Asset Watchlist
            </Button>
            {overview.kycTier !== 'TIER_3' && (
              <Link
                to="/app/kyc"
                className="inline-flex items-center justify-center min-h-[36px] px-3.5 py-2 rounded-xl text-xs font-semibold text-[#0046AD] dark:text-[#60A5FA] hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
              >
                Upgrade KYC Tier
              </Link>
            )}
          </div>
        </Card>

        {/* Segregated Domestic NGN Ledger Cross-Module Reference */}
        <Card variant="muted" className="lg:col-span-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Domestic NGN Reference Only
              </p>
              <h2 className="font-display text-base font-bold text-[#001B40] dark:text-white">
                Existing NGN Ledger Footprint
              </h2>
            </div>
            <div
              className="w-9 h-9 rounded-xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 flex items-center justify-center text-[#0046AD] dark:text-[#60A5FA] shrink-0"
              aria-hidden="true"
            >
              <Wallet className="w-4 h-4" />
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Read-only rollup from your active NGN Wallet, Savings Vaults, and Capital Markets ledger. These figures do not include any digital assets or foreign-currency custody holdings.
          </p>

          <dl className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-200/70 dark:border-slate-800/80">
              <dt className="text-slate-600 dark:text-slate-400">NGN Wallet Cash</dt>
              <dd className="font-semibold font-mono tabular-nums text-[#001B40] dark:text-white">
                {formatNgnKobo(portfolio.walletCashKobo)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-200/70 dark:border-slate-800/80">
              <dt className="text-slate-600 dark:text-slate-400">NGN Savings Vaults</dt>
              <dd className="font-semibold font-mono tabular-nums text-[#001B40] dark:text-white">
                {formatNgnKobo(portfolio.savingsVaultsKobo)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-200/70 dark:border-slate-800/80">
              <dt className="text-slate-600 dark:text-slate-400">NGN Fixed-Income Principal</dt>
              <dd className="font-semibold font-mono tabular-nums text-[#001B40] dark:text-white">
                {formatNgnKobo(portfolio.fixedIncomePrincipalKobo)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-200/70 dark:border-slate-800/80">
              <dt className="text-slate-600 dark:text-slate-400">Digital Assets & Global Custody</dt>
              <dd className="font-semibold text-slate-500 dark:text-slate-400">
                Not Active (₦0.00)
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <dt className="font-semibold text-[#001B40] dark:text-white">
                Net Domestic NGN Position
              </dt>
              <dd className="font-bold font-mono tabular-nums text-[#001B40] dark:text-white">
                {formatNgnKobo(portfolio.netWealthKobo)}
              </dd>
            </div>
          </dl>

          <div className="pt-2 flex flex-wrap gap-3 text-xs font-semibold">
            <Link
              to="/app/wallet"
              className="text-[#0046AD] dark:text-[#60A5FA] hover:underline"
            >
              Open NGN Wallet
            </Link>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <Link
              to="/app/savings"
              className="text-[#0046AD] dark:text-[#60A5FA] hover:underline"
            >
              Savings Vaults
            </Link>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <Link
              to="/app/capital-markets"
              className="text-[#0046AD] dark:text-[#60A5FA] hover:underline"
            >
              Capital Markets
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
};
