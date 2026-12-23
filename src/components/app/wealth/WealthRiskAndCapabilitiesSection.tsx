import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Link } from '../../../router/Router';
import { KycTier } from '../../../types/kyc';
import {
  WEALTH_CAPABILITY_MATRIX,
  WEALTH_CONCEPT_DISTINCTIONS,
  WEALTH_RISK_DISCLOSURES,
  WealthBadgeTone,
  formatKycTierLabel,
} from '../../../utils/wealthViewModel';
import { Badge, BadgeVariant } from '../../ui/Badge';
import { Card } from '../../ui/Card';

function toBadgeVariant(tone: WealthBadgeTone): BadgeVariant {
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

export interface WealthRiskAndCapabilitiesSectionProps {
  kycTier: KycTier;
  suitabilityCompleted: boolean;
}

export const WealthRiskAndCapabilitiesSection: React.FC<
  WealthRiskAndCapabilitiesSectionProps
> = ({ kycTier, suitabilityCompleted }) => {
  return (
    <div className="space-y-6">
      {/* Clear Boundary Distinctions */}
      <Card className="space-y-5">
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0046AD] dark:text-[#60A5FA]">
            Product Integrity & Scope
          </p>
          <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white">
            Understanding What Each Wealth Action Means
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Beyond Financials separates research tracking and compliance readiness from live asset ownership, trading, and custody.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {WEALTH_CONCEPT_DISTINCTIONS.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020] p-4 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-[#001B40] dark:text-white leading-snug">
                  {item.title}
                </h3>
                <Badge variant={toBadgeVariant(item.statusTone)} size="sm">
                  {item.scopeLabel}
                </Badge>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {item.summary}
              </p>
            </div>
          ))}
        </div>
      </Card>

      {/* Eligibility & Integration Status */}
      <Card className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0046AD] dark:text-[#60A5FA]">
              Eligibility & Integration Status
            </p>
            <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white">
              Available Capabilities vs. Future Integrations
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Current KYC level: <strong>{formatKycTierLabel(kycTier)}</strong> · Suitability:{' '}
              <strong>{suitabilityCompleted ? 'Completed' : 'Not Completed'}</strong>
            </p>
          </div>

          {kycTier !== 'TIER_3' && (
            <Link
              to="/app/kyc"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C172B] text-xs font-semibold text-[#0046AD] dark:text-[#60A5FA] hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              <span>Manage KYC Tier</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {WEALTH_CAPABILITY_MATRIX.map((cap) => {
            const isAvailable = cap.status === 'AVAILABLE';
            return (
              <li
                key={cap.id}
                className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {isAvailable ? (
                    <CheckCircle2
                      className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                  ) : (
                    <Lock
                      className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-[#001B40] dark:text-white">
                      {cap.title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {cap.description}
                    </p>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Requirement: {cap.requirement}
                    </p>
                  </div>
                </div>
                <div className="sm:shrink-0 pl-8 sm:pl-0">
                  <Badge variant={toBadgeVariant(cap.statusTone)} size="sm">
                    {cap.statusLabel}
                  </Badge>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      {/* Asset & Risk Disclosures */}
      <Card variant="muted" className="space-y-4">
        <div className="flex items-start gap-3">
          <div
            className="w-9 h-9 rounded-xl bg-amber-100/80 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-[#001B40] dark:text-white">
              Digital Asset & Cross-Border Risk Disclosures
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Review these regulatory and market risk factors before requesting compliance pre-access to future global or digital asset programs.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {WEALTH_RISK_DISCLOSURES.map((risk) => (
            <div
              key={risk.id}
              className="rounded-xl bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 p-4 space-y-1.5"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle
                  className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-semibold text-[#001B40] dark:text-white">
                  {risk.title}
                </h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {risk.summary}
              </p>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2 pt-2 text-xs text-slate-500 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-[#0046AD] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
          <span>
            Domestic NGN treasury and fixed-income products remain managed separately under Capital Markets.
          </span>
        </div>
      </Card>
    </div>
  );
};
