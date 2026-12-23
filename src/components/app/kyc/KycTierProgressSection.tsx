import React from 'react';
import { CheckCircle2, Clock, ShieldCheck, Wallet, ArrowUpRight } from 'lucide-react';
import { Badge, BadgeVariant } from '../../ui/Badge';
import { Card } from '../../ui/Card';
import { KpiGrid, StatCard } from '../../ui/StatCard';
import { AlertBanner } from '../../ui/AlertBanner';
import {
  KycDossier,
  KycStatus,
  KycTier,
  formatKycStatusLabel,
  formatNgnAmount,
  formatTierShort,
} from '../../../types/kyc';
import {
  KYC_TIER_ORDER,
  computeKycProgress,
  getKycStatusExplanation,
} from '../../../utils/kycViewModel';

export function kycStatusBadgeVariant(status: KycStatus): BadgeVariant {
  switch (status) {
    case 'APPROVED':
      return 'emerald';
    case 'PENDING_REVIEW':
      return 'amber';
    case 'RESUBMISSION_REQUIRED':
    case 'REJECTED':
      return 'danger';
    case 'IN_PROGRESS':
      return 'blue';
    default:
      return 'slate';
  }
}

const TIER_CARDS: ReadonlyArray<{
  tier: KycTier;
  title: string;
  dailyLimit: string;
  balanceCap: string;
  summary: string;
}> = [
  {
    tier: 'TIER_1',
    title: 'Tier 1 — Basic Identity',
    dailyLimit: '₦50,000 / day',
    balanceCap: '₦300,000 max balance',
    summary: 'Date of birth (18+), residential address, occupation & source of funds',
  },
  {
    tier: 'TIER_2',
    title: 'Tier 2 — Verified Identity',
    dailyLimit: '₦500,000 / day',
    balanceCap: '₦500,000 max balance',
    summary: '11-digit BVN or NIN, Government Photo ID & portrait selfie for compliance review',
  },
  {
    tier: 'TIER_3',
    title: 'Tier 3 — Enhanced KYC',
    dailyLimit: '₦10,000,000 / day',
    balanceCap: 'Unlimited balance',
    summary: 'Proof of residential address (Utility bill or Bank statement within 3 months)',
  },
];

export interface KycOverviewKpiGridProps {
  dossier: KycDossier;
}

export const KycOverviewKpiGrid: React.FC<KycOverviewKpiGridProps> = ({ dossier }) => {
  const { profile } = dossier;
  const progress = computeKycProgress(dossier);

  return (
    <KpiGrid columns={4} label="Identity and KYC status summary">
      <StatCard
        tone="brand"
        label="Current Account Tier"
        value={formatTierShort(profile.currentTier)}
        badge={
          <Badge variant={kycStatusBadgeVariant(profile.status)} size="sm" dot>
            {formatKycStatusLabel(profile.status)}
          </Badge>
        }
        subtext={profile.limits.label}
        icon={<ShieldCheck />}
      />
      <StatCard
        label="Daily Transaction Limit"
        value={formatNgnAmount(profile.limits.dailyTransactionLimitNgn)}
        subtext={`Single transfer limit ${formatNgnAmount(
          profile.limits.singleTransactionLimitNgn
        )}`}
        icon={<ArrowUpRight />}
      />
      <StatCard
        label="Max Wallet Balance"
        value={formatNgnAmount(profile.limits.maxWalletBalanceNgn)}
        subtext={
          profile.nextTierLimits
            ? `Next tier: ${formatTierShort(profile.nextTierLimits.tier)} (${formatNgnAmount(
                profile.nextTierLimits.dailyTransactionLimitNgn
              )}/day)`
            : 'Highest tier ceiling unlocked'
        }
        icon={<Wallet />}
      />
      <StatCard
        label="Dossier Progress"
        value={`${progress.completedChecklistCount} / ${progress.totalChecklistCount}`}
        badge={
          <Badge variant={progress.progressPercent === 100 ? 'emerald' : 'blue'} size="sm">
            {progress.progressPercent}%
          </Badge>
        }
        subtext={progress.nextMilestoneLabel}
        icon={<CheckCircle2 />}
      />
    </KpiGrid>
  );
};

interface KycTierProgressSectionProps {
  dossier: KycDossier;
}

export const KycTierProgressSection: React.FC<KycTierProgressSectionProps> = ({ dossier }) => {
  const { profile } = dossier;
  const currentTierRank = KYC_TIER_ORDER[profile.currentTier];
  const progress = computeKycProgress(dossier);
  const explanation = getKycStatusExplanation(profile);

  return (
    <div className="space-y-5">
      <KycOverviewKpiGrid dossier={dossier} />

      {/* Honest Status Explanation Banner */}
      <AlertBanner variant={explanation.tone} title={explanation.heading}>
        <p>{explanation.detail}</p>
        <p className="mt-1 text-xs opacity-90">{explanation.nextStep}</p>
        {(profile.submittedAt || profile.reviewedAt) && (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs opacity-85 font-mono tabular-nums">
            {profile.submittedAt && (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                Submitted {new Date(profile.submittedAt).toLocaleString('en-NG')}
              </span>
            )}
            {profile.reviewedAt && (
              <span>
                Reviewed {new Date(profile.reviewedAt).toLocaleString('en-NG')}
              </span>
            )}
          </div>
        )}
      </AlertBanner>

      {/* Progress Bar + 3-Tier Progression Cards */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#001B40] dark:text-white">
              CBN-Aligned Verification Tiers &amp; Limits
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {progress.nextMilestoneLabel}
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
            {progress.completedChecklistCount} of {progress.totalChecklistCount} requirements submitted ({progress.progressPercent}%)
          </span>
        </div>

        <div
          className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
          role="progressbar"
          aria-valuenow={progress.progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="KYC onboarding completion progress"
        >
          <div
            className="h-full rounded-full bg-[#0046AD] dark:bg-blue-500 transition-all duration-300"
            style={{ width: `${progress.progressPercent}%` }}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch w-full min-w-0">
          {TIER_CARDS.map((card) => {
            const rank = KYC_TIER_ORDER[card.tier];
            const unlocked = currentTierRank >= rank;
            const pendingTarget =
              profile.status === 'PENDING_REVIEW' && profile.targetTier === card.tier;

            return (
              <div
                key={card.tier}
                className={`h-full min-w-0 flex flex-col rounded-xl border p-4 transition-colors ${
                  unlocked
                    ? 'bg-emerald-50/50 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/70'
                    : pendingTarget
                      ? 'bg-amber-50/60 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800/70'
                      : 'bg-[#F8FAFC] dark:bg-[#081020] border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <span className="text-xs font-bold text-[#001B40] dark:text-white leading-snug">
                    {card.title}
                  </span>
                  {unlocked ? (
                    <Badge variant="emerald" size="sm" dot>
                      Unlocked
                    </Badge>
                  ) : pendingTarget ? (
                    <Badge variant="amber" size="sm" dot>
                      In Review
                    </Badge>
                  ) : (
                    <Badge variant="slate" size="sm">
                      Locked
                    </Badge>
                  )}
                </div>
                <div className="text-sm font-display font-bold text-[#0046AD] dark:text-blue-400 tabular-nums">
                  {card.dailyLimit}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 mb-2">
                  {card.balanceCap}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed mt-auto">
                  {card.summary}
                </p>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};
