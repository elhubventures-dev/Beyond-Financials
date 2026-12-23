/**
 * Beyond Financials — Phase 8 Wealth & Digital Assets Workspace
 * Route: /app/wealth
 *
 * Enterprise-grade, compliance-transparent customer workspace built strictly on
 * existing `/api/wealth/*` endpoints:
 * - Overview KPIs (Suitability, Server Risk Profile, Enrollment Status, Watchlist)
 * - Suitability Assessment & Compliance-Gated Program Pre-Access
 * - Digital Asset & Reference Watchlist (explicitly disclosing no live pricing feed)
 * - Asset & Risk Disclosures + Eligibility & Integration Status
 * - Server-Recorded Wealth Activity Log
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  Bookmark,
  ClipboardCheck,
  History,
  Landmark,
  LayoutDashboard,
  PieChart,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { AppShell } from '../../components/app/AppShell';
import { DigitalAssetWatchlistSection } from '../../components/app/wealth/DigitalAssetWatchlistSection';
import { WealthActivitySection } from '../../components/app/wealth/WealthActivitySection';
import {
  WealthOverviewSection,
  WealthWorkspaceTab,
} from '../../components/app/wealth/WealthOverviewSection';
import { WealthRiskAndCapabilitiesSection } from '../../components/app/wealth/WealthRiskAndCapabilitiesSection';
import { WealthSuitabilitySection } from '../../components/app/wealth/WealthSuitabilitySection';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { LoadingState } from '../../components/ui/LoadingState';
import { PageHeader } from '../../components/ui/PageHeader';
import { KpiGrid, StatCard } from '../../components/ui/StatCard';
import { formatKoboToNgn } from '../../types/ledger';
import { UnifiedWealthOverview, WealthProgramCode } from '../../types/wealth';
import { apiFetch } from '../../utils/apiSession';
import {
  WEALTH_WORKSPACE_COPY,
  WealthEnrollmentSubmissionDraft,
  WealthSuitabilityFormDraft,
  formatKycTierLabel,
} from '../../utils/wealthViewModel';

export interface WealthPortfolioKpiGridProps {
  portfolio: UnifiedWealthOverview['portfolio'];
  formatAmount: (kobo: number) => string;
}

/**
 * Preserved standardized NGN ledger portfolio KPI grid component.
 * Kept exported and compatible with shared KPI standardization checks.
 */
export const WealthPortfolioKpiGrid: React.FC<WealthPortfolioKpiGridProps> = ({
  portfolio,
  formatAmount,
}) => (
  <KpiGrid columns={4} label="Unified wealth portfolio summary">
    <StatCard
      tone="brand"
      label="Total Consolidated Assets"
      value={formatAmount(portfolio.totalAssetsKobo)}
      icon={<Landmark />}
      subtext="Cash + Savings + Fixed Income"
    />

    <StatCard
      tone="success"
      label="Net Wealth Position"
      value={formatAmount(portfolio.netWealthKobo)}
      icon={<TrendingUp />}
      subtext={`Credit liabilities: ${formatAmount(portfolio.activeLoanLiabilitiesKobo)}`}
    />

    <StatCard
      tone="default"
      label="Liquid Cash & Savings Vaults"
      value={formatAmount(portfolio.walletCashKobo + portfolio.savingsVaultsKobo)}
      icon={<Wallet />}
      subtext={`Wallet: ${formatAmount(portfolio.walletCashKobo)}`}
    />

    <StatCard
      tone="default"
      label="Fixed-Income Custody"
      value={formatAmount(portfolio.fixedIncomePrincipalKobo)}
      icon={<PieChart />}
      subtext={`Realized yield: ${formatAmount(portfolio.fixedIncomeRealizedYieldKobo)}`}
    />
  </KpiGrid>
);

const WORKSPACE_TABS: Array<{
  id: WealthWorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'suitability', label: 'Suitability & Programs', icon: ClipboardCheck },
  { id: 'watchlist', label: 'Digital Asset Watchlist', icon: Bookmark },
  { id: 'risk', label: 'Risk & Integrations', icon: ShieldAlert },
  { id: 'activity', label: 'Wealth Activity', icon: History },
];

export const WealthFoundationPage: React.FC = () => {
  const [overview, setOverview] = useState<UnifiedWealthOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WealthWorkspaceTab>('overview');
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'error';
    title: string;
    message: string;
  } | null>(null);

  const [isSavingSuitability, setIsSavingSuitability] = useState(false);
  const [isSubmittingEnrollment, setIsSubmittingEnrollment] = useState(false);
  const [pendingInstrumentCode, setPendingInstrumentCode] = useState<string | null>(
    null
  );

  const loadOverview = useCallback(async (opts?: { silent?: boolean }) => {
    const isSilent = Boolean(opts?.silent);
    if (isSilent) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setLoadError(null);

    try {
      const res = await apiFetch('/api/wealth/overview', {
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(
          payload.message || 'Unable to load your Wealth & Digital Assets workspace.'
        );
      }
      setOverview(payload.data as UnifiedWealthOverview);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to load your Wealth & Digital Assets workspace.';
      setLoadError(message);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSaveSuitability = useCallback(
    async (draft: WealthSuitabilityFormDraft): Promise<boolean> => {
      setIsSavingSuitability(true);
      setFeedback(null);
      try {
        const res = await apiFetch('/api/wealth/suitability', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft),
        });
        const payload = await res.json();
        if (!res.ok || !payload.success) {
          throw new Error(
            payload.message || 'Could not save your suitability assessment.'
          );
        }

        await loadOverview({ silent: true });
        setFeedback({
          variant: 'success',
          title: 'Suitability Profile Updated',
          message:
            payload.message ||
            'Your investor suitability profile has been saved and classified by the server.',
        });
        return true;
      } catch (err) {
        setFeedback({
          variant: 'error',
          title: 'Suitability Update Failed',
          message:
            err instanceof Error
              ? err.message
              : 'Could not save your suitability assessment.',
        });
        return false;
      } finally {
        setIsSavingSuitability(false);
      }
    },
    [loadOverview]
  );

  const handleSubmitEnrollment = useCallback(
    async (
      programCode: WealthProgramCode,
      draft: WealthEnrollmentSubmissionDraft
    ): Promise<boolean> => {
      setIsSubmittingEnrollment(true);
      setFeedback(null);
      try {
        const res = await apiFetch('/api/wealth/enrollments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            programCode,
            intendedMonthlyVolumeBand: draft.intendedMonthlyVolumeBand,
            fundingCurrencyPreference: draft.fundingCurrencyPreference,
            objectives: draft.objectives,
            riskDisclosureAccepted: draft.riskDisclosureAccepted,
          }),
        });
        const payload = await res.json();
        if (!res.ok || !payload.success) {
          throw new Error(
            payload.message || 'Could not submit your compliance pre-access request.'
          );
        }

        await loadOverview({ silent: true });
        setFeedback({
          variant: 'success',
          title: 'Compliance Pre-Access Request Submitted',
          message:
            payload.message ||
            'Your request is now pending compliance review. Pending review does not represent final approval.',
        });
        return true;
      } catch (err) {
        setFeedback({
          variant: 'error',
          title: 'Enrollment Submission Failed',
          message:
            err instanceof Error
              ? err.message
              : 'Could not submit your compliance pre-access request.',
        });
        return false;
      } finally {
        setIsSubmittingEnrollment(false);
      }
    },
    [loadOverview]
  );

  const handleAddWatchlist = useCallback(
    async (instrumentCode: string, note?: string): Promise<boolean> => {
      setPendingInstrumentCode(instrumentCode);
      setFeedback(null);
      try {
        const res = await apiFetch('/api/wealth/watchlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            instrumentCode,
            ...(note ? { note } : {}),
          }),
        });
        const payload = await res.json();
        if (!res.ok || !payload.success) {
          throw new Error(payload.message || 'Unable to update watchlist.');
        }

        await loadOverview({ silent: true });
        setFeedback({
          variant: 'success',
          title: 'Watchlist Updated',
          message:
            'Asset saved to your personal reference watchlist (no order or custody holding created).',
        });
        return true;
      } catch (err) {
        setFeedback({
          variant: 'error',
          title: 'Watchlist Update Failed',
          message:
            err instanceof Error ? err.message : 'Unable to update watchlist.',
        });
        return false;
      } finally {
        setPendingInstrumentCode(null);
      }
    },
    [loadOverview]
  );

  const handleRemoveWatchlist = useCallback(
    async (instrumentCode: string): Promise<boolean> => {
      setPendingInstrumentCode(instrumentCode);
      setFeedback(null);
      try {
        const res = await apiFetch(
          `/api/wealth/watchlist/${encodeURIComponent(instrumentCode)}`,
          {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
          }
        );
        const payload = await res.json();
        if (!res.ok || !payload.success) {
          throw new Error(
            payload.message || 'Unable to remove asset from watchlist.'
          );
        }

        await loadOverview({ silent: true });
        setFeedback({
          variant: 'success',
          title: 'Removed from Watchlist',
          message: 'Reference asset removed from your watchlist.',
        });
        return true;
      } catch (err) {
        setFeedback({
          variant: 'error',
          title: 'Watchlist Update Failed',
          message:
            err instanceof Error
              ? err.message
              : 'Unable to remove asset from watchlist.',
        });
        return false;
      } finally {
        setPendingInstrumentCode(null);
      }
    },
    [loadOverview]
  );

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        <PageHeader
          eyebrow="Regulated Wealth Foundation"
          title={WEALTH_WORKSPACE_COPY.pageTitle}
          subtitle={WEALTH_WORKSPACE_COPY.pageSubtitle}
          badge={
            overview ? (
              <Badge variant="slate" size="sm">
                {formatKycTierLabel(overview.kycTier)}
              </Badge>
            ) : undefined
          }
          actions={
            <Button
              type="button"
              variant="outline"
              size="sm"
              isLoading={isRefreshing}
              onClick={() => void loadOverview({ silent: Boolean(overview) })}
              leftIcon={<RefreshCw className="w-4 h-4" />}
            >
              Refresh Status
            </Button>
          }
        />

        {/* Action Feedback Banner */}
        {feedback && (
          <AlertBanner
            variant={feedback.variant}
            title={feedback.title}
            onDismiss={() => setFeedback(null)}
          >
            <p>{feedback.message}</p>
          </AlertBanner>
        )}

        {/* Loading State */}
        {isLoading && !overview ? (
          <LoadingState
            variant="skeleton"
            rows={4}
            label="Loading Wealth & Digital Assets workspace..."
          />
        ) : loadError && !overview ? (
          <AlertBanner
            variant="error"
            title="Unable to Load Wealth Workspace"
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadOverview()}
              >
                Try Again
              </Button>
            }
          >
            <p>{loadError}</p>
          </AlertBanner>
        ) : overview ? (
          <div className="space-y-6">
            {loadError && (
              <AlertBanner
                variant="warning"
                title="Refresh Notice"
                onDismiss={() => setLoadError(null)}
              >
                <p>{loadError}</p>
              </AlertBanner>
            )}

            {/* Responsive Workspace Tab Bar */}
            <nav
              aria-label="Wealth and Digital Assets sections"
              className="border-b border-slate-200 dark:border-slate-800 -mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto"
            >
              <div
                role="tablist"
                className="flex items-center gap-1 min-w-max pb-px"
              >
                {WORKSPACE_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  const countBadge =
                    tab.id === 'watchlist' && overview.watchlist.length > 0
                      ? overview.watchlist.length
                      : null;

                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] focus-visible:ring-inset ${
                        isActive
                          ? 'border-[#0046AD] dark:border-[#FBBF24] text-[#001B40] dark:text-white'
                          : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{tab.label}</span>
                      {countBadge !== null && (
                        <span className="ml-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-mono font-bold bg-blue-50 text-[#0046AD] dark:bg-blue-950/70 dark:text-blue-300">
                          {countBadge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </nav>

            {/* Active Workspace Section */}
            <div role="tabpanel">
              {activeTab === 'overview' && (
                <WealthOverviewSection
                  overview={overview}
                  formatNgnKobo={formatKoboToNgn}
                  onNavigateTab={setActiveTab}
                />
              )}

              {activeTab === 'suitability' && (
                <WealthSuitabilitySection
                  overview={overview}
                  isSavingSuitability={isSavingSuitability}
                  isSubmittingEnrollment={isSubmittingEnrollment}
                  onSaveSuitability={handleSaveSuitability}
                  onSubmitEnrollment={handleSubmitEnrollment}
                />
              )}

              {activeTab === 'watchlist' && (
                <DigitalAssetWatchlistSection
                  overview={overview}
                  pendingInstrumentCode={pendingInstrumentCode}
                  onAddWatchlist={handleAddWatchlist}
                  onRemoveWatchlist={handleRemoveWatchlist}
                />
              )}

              {activeTab === 'risk' && (
                <WealthRiskAndCapabilitiesSection
                  kycTier={overview.kycTier}
                  suitabilityCompleted={Boolean(overview.investorProfile)}
                />
              )}

              {activeTab === 'activity' && (
                <WealthActivitySection
                  overview={overview}
                  onStartSuitability={() => setActiveTab('suitability')}
                />
              )}
            </div>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
};
