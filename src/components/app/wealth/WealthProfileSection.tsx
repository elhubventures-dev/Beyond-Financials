import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { Link } from '../../../router/Router';
import { UnifiedWealthOverview } from '../../../types/wealth';
import {
  WealthBadgeTone,
  buildWealthProfileSummary,
} from '../../../utils/wealthViewModel';
import { Button } from '../../ui/Button';
import { CircularProgress } from '../../ui/CircularProgress';

export interface WealthProfileSectionProps {
  overview: UnifiedWealthOverview;
  /** Optional draft completion percentage when paired with the interactive suitability form. */
  formCompletionPercent?: number;
  /** Optional count of remaining required suitability fields when unassessed. */
  missingFieldsCount?: number;
  /** Optional handler to jump to or focus the suitability form (e.g. from Overview tab). */
  onEditSuitability?: () => void;
  /** Whether to show the per-program enrollment requirements matrix strip. Defaults to true. */
  showProgramMatrix?: boolean;
  /** Optional heading level for accessibility alignment across tabs. Defaults to 'h2'. */
  headingLevel?: 'h2' | 'h3';
}

function getToneTextClass(tone: WealthBadgeTone): string {
  switch (tone) {
    case 'success':
      return 'text-[var(--bf-status-success-text)]';
    case 'warning':
      return 'text-[var(--bf-status-warning-text)]';
    case 'danger':
      return 'text-[var(--bf-status-danger-text)]';
    case 'info':
      return 'text-[var(--bf-status-info-text)]';
    default:
      return 'text-[var(--bf-text-muted)]';
  }
}

function getToneSurfaceStyle(tone: WealthBadgeTone): string {
  switch (tone) {
    case 'success':
      return 'bg-[var(--bf-status-success-bg)] text-[var(--bf-status-success-text)] border-[var(--bf-status-success-border)]';
    case 'warning':
      return 'bg-[var(--bf-status-warning-bg)] text-[var(--bf-status-warning-text)] border-[var(--bf-status-warning-border)]';
    case 'danger':
      return 'bg-[var(--bf-status-danger-bg)] text-[var(--bf-status-danger-text)] border-[var(--bf-status-danger-border)]';
    case 'info':
      return 'bg-[var(--bf-status-info-bg)] text-[var(--bf-status-info-text)] border-[var(--bf-status-info-border)]';
    default:
      return 'bg-[var(--bf-surface-elevated)] text-[var(--bf-text-secondary)] border-[var(--bf-border-default)]';
  }
}

export const WealthProfileSection: React.FC<WealthProfileSectionProps> = ({
  overview,
  formCompletionPercent,
  missingFieldsCount,
  onEditSuitability,
  showProgramMatrix = true,
  headingLevel = 'h2',
}) => {
  const summary = buildWealthProfileSummary(overview);
  const { suitability, riskClassification, enrollmentRequirements } = summary;
  const HeadingTag = headingLevel;

  const progressValue = riskClassification.isAssessed
    ? riskClassification.score ?? 0
    : typeof formCompletionPercent === 'number'
      ? formCompletionPercent
      : Math.round(
          (enrollmentRequirements.metCount / enrollmentRequirements.totalCount) * 100
        );

  const progressLabel = riskClassification.isAssessed
    ? `${riskClassification.score ?? 0}`
    : typeof formCompletionPercent === 'number'
      ? `${formCompletionPercent}%`
      : `${enrollmentRequirements.metCount}/${enrollmentRequirements.totalCount}`;

  const progressAriaLabel = riskClassification.isAssessed
    ? `Server suitability score ${riskClassification.score} out of 100`
    : typeof formCompletionPercent === 'number'
      ? `Suitability form ${formCompletionPercent}% complete`
      : `${enrollmentRequirements.metCount} of ${enrollmentRequirements.totalCount} enrollment requirements met`;

  const meterPercent =
    riskClassification.score !== null
      ? Math.max(0, Math.min(100, Math.round(riskClassification.score)))
      : 0;

  return (
    <section
      aria-label="Wealth profile summary"
      className="w-full min-w-0 rounded-[var(--bf-radius-surface)] border border-[var(--bf-border-default)] bg-[var(--bf-surface-card)] shadow-xs overflow-hidden transition-colors duration-200"
    >
      {/* Top Institutional Banner Strip */}
      <div
        className={`p-[var(--bf-space-card)] border-b transition-colors ${
          suitability.isCompleted
            ? 'bg-[#001B40] text-white border-white/10'
            : 'bg-[var(--bf-surface-subtle)] text-[var(--bf-text-primary)] border-[var(--bf-border-default)]'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium">
              <span
                className={
                  suitability.isCompleted
                    ? 'text-[#FBBF24] font-semibold'
                    : 'text-[var(--bf-accent-royal)] font-semibold'
                }
              >
                Wealth Profile & Compliance Standing
              </span>
              <span
                aria-hidden="true"
                className={
                  suitability.isCompleted
                    ? 'text-white/35'
                    : 'text-[var(--bf-text-muted)]'
                }
              >
                ·
              </span>
              <span
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  suitability.isCompleted
                    ? 'text-emerald-300'
                    : 'text-[var(--bf-status-warning-text)]'
                }`}
              >
                {suitability.isCompleted ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {suitability.isCompleted ? 'Suitability On File' : 'Assessment Required'}
                </span>
              </span>
            </div>

            <HeadingTag
              className={`font-display text-xl sm:text-2xl font-bold tracking-tight text-balance leading-snug ${
                suitability.isCompleted
                  ? 'text-white'
                  : 'text-[var(--bf-text-primary)]'
              }`}
            >
              {suitability.isCompleted
                ? riskClassification.profileLabel
                : 'Investor Suitability Not Yet Completed'}
            </HeadingTag>

            <p
              className={`text-xs sm:text-sm leading-relaxed flex flex-wrap items-center gap-x-2 gap-y-1 ${
                suitability.isCompleted
                  ? 'text-slate-300'
                  : 'text-[var(--bf-text-secondary)]'
              }`}
            >
              <span>KYC Level: {suitability.kycTierLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-amount">
                Enrollment Gates: {enrollmentRequirements.metCount} of{' '}
                {enrollmentRequirements.totalCount} met
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-amount">
                {suitability.isCompleted
                  ? `Updated ${suitability.updatedAtLabel}`
                  : 'Awaiting server risk classification'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-4 shrink-0">
            <div className="flex items-center gap-3.5">
              <CircularProgress
                value={progressValue}
                size={64}
                strokeWidth={5}
                tone={suitability.isCompleted ? 'gold' : 'royal'}
                onDark={suitability.isCompleted}
                label={progressLabel}
                ariaLabel={progressAriaLabel}
              />
              <div className="text-xs space-y-0.5 min-w-0">
                <p
                  className={`font-semibold ${
                    suitability.isCompleted
                      ? 'text-white'
                      : 'text-[var(--bf-text-primary)]'
                  }`}
                >
                  {suitability.isCompleted
                    ? 'Server Score'
                    : typeof formCompletionPercent === 'number'
                      ? 'Form Readiness'
                      : 'Gate Readiness'}
                </p>
                <p
                  className={`tabular-amount ${
                    suitability.isCompleted
                      ? 'text-slate-300'
                      : 'text-[var(--bf-text-muted)]'
                  }`}
                >
                  {suitability.isCompleted
                    ? `${riskClassification.score} out of 100`
                    : typeof missingFieldsCount === 'number'
                      ? `${missingFieldsCount} required left`
                      : enrollmentRequirements.readinessLabel}
                </p>
              </div>
            </div>

            {onEditSuitability && (
              <Button
                type="button"
                variant={suitability.isCompleted ? 'secondary' : 'primary'}
                size="sm"
                onClick={onEditSuitability}
                rightIcon={<ArrowRight className="w-4 h-4" />}
                className="whitespace-nowrap shrink-0"
              >
                {suitability.isCompleted ? 'Update Profile' : 'Complete Assessment'}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Three-Pillar Responsive Compliance Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--bf-border-default)]">
        {/* Pillar 1: Suitability Status */}
        <div className="lg:col-span-4 p-[var(--bf-space-card)] flex flex-col gap-4 min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <ClipboardCheck
                className="w-4 h-4 text-[var(--bf-accent-royal)] shrink-0"
                aria-hidden="true"
              />
              <h3 className="font-display text-sm sm:text-base font-bold text-[var(--bf-text-primary)]">
                Suitability Status
              </h3>
            </div>
            <span
              className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 ${getToneTextClass(
                suitability.statusTone
              )}`}
            >
              {suitability.isCompleted ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{suitability.statusLabel}</span>
            </span>
          </div>

          <p className="text-xs sm:text-sm text-[var(--bf-text-secondary)] leading-relaxed">
            {suitability.summaryText}
          </p>

          <dl className="mt-auto divide-y divide-[var(--bf-border-subtle)] text-xs sm:text-[13px]">
            <div className="py-2.5 first:pt-0 flex items-center justify-between gap-3">
              <dt className="text-[var(--bf-text-muted)]">AML & Sanctions</dt>
              <dd
                className={`font-semibold text-right ${
                  suitability.sanctionsAttested
                    ? 'text-[var(--bf-status-success-text)]'
                    : 'text-[var(--bf-status-warning-text)]'
                }`}
              >
                {suitability.sanctionsAttested ? 'Attested on file' : 'Pending attestation'}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-[var(--bf-text-muted)]">PEP Disclosure</dt>
              <dd className="font-semibold text-[var(--bf-text-primary)] text-right">
                {suitability.isCompleted
                  ? suitability.pepDeclared
                    ? 'Declared (EDD)'
                    : 'Not a PEP'
                  : 'Not recorded'}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-3">
              <dt className="text-[var(--bf-text-muted)] shrink-0">Source of Wealth</dt>
              <dd className="font-medium text-[var(--bf-text-primary)] text-right break-words min-w-0">
                {suitability.sourceOfWealth ?? 'Not provided yet'}
              </dd>
            </div>
            <div className="py-2.5 last:pb-0 flex items-center justify-between gap-3">
              <dt className="text-[var(--bf-text-muted)]">Last Recorded</dt>
              <dd className="font-mono tabular-nums text-[var(--bf-text-secondary)] text-right">
                {suitability.updatedAtLabel}
              </dd>
            </div>
          </dl>
        </div>

        {/* Pillar 2: Risk Classification */}
        <div className="lg:col-span-4 p-[var(--bf-space-card)] flex flex-col gap-4 min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal
                className="w-4 h-4 text-[var(--bf-accent-royal)] shrink-0"
                aria-hidden="true"
              />
              <h3 className="font-display text-sm sm:text-base font-bold text-[var(--bf-text-primary)]">
                Risk Classification
              </h3>
            </div>
            <span className="text-xs font-semibold text-[var(--bf-text-muted)] whitespace-nowrap shrink-0">
              {riskClassification.isAssessed ? 'Server-Assigned' : 'Pending'}
            </span>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-display text-lg font-bold text-[var(--bf-text-primary)] leading-snug min-w-0 break-words">
                {riskClassification.profileLabel}
              </p>
              <span className="font-mono text-sm font-bold tabular-nums text-[var(--bf-accent-royal)] whitespace-nowrap shrink-0">
                {riskClassification.scoreDisplay}
              </span>
            </div>

            {/* Visual Server Score Scale (reflects authoritative backend score only) */}
            <div className="space-y-1.5">
              <div
                role="meter"
                aria-label="Authoritative server suitability score"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={riskClassification.score ?? 0}
                className="h-2 w-full rounded-full bg-[var(--bf-surface-elevated)] overflow-hidden"
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ease-out ${
                    riskClassification.isAssessed
                      ? 'bg-[#0046AD] dark:bg-[#FBBF24]'
                      : 'bg-transparent'
                  }`}
                  style={{ width: `${meterPercent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--bf-text-muted)] tabular-amount">
                <span>Conservative</span>
                <span>Balanced</span>
                <span>Growth</span>
              </div>
            </div>
          </div>

          <dl className="divide-y divide-[var(--bf-border-subtle)] text-xs sm:text-[13px]">
            <div className="py-2.5 first:pt-0 flex items-center justify-between gap-3">
              <dt className="text-[var(--bf-text-muted)]">Risk Tolerance</dt>
              <dd className="font-semibold text-[var(--bf-text-primary)] text-right">
                {riskClassification.riskToleranceLabel ?? 'Not declared'}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-[var(--bf-text-muted)]">Investment Horizon</dt>
              <dd className="font-semibold text-[var(--bf-text-primary)] text-right">
                {riskClassification.investmentHorizonLabel ?? 'Not declared'}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-[var(--bf-text-muted)]">Experience Level</dt>
              <dd className="font-semibold text-[var(--bf-text-primary)] text-right">
                {riskClassification.experienceLevelLabel ?? 'Not declared'}
              </dd>
            </div>
            <div className="py-2.5 last:pb-0 flex items-center justify-between gap-3">
              <dt className="text-[var(--bf-text-muted)]">Annual Income Band</dt>
              <dd className="font-semibold tabular-amount text-[var(--bf-text-primary)] text-right">
                {riskClassification.annualIncomeBandLabel ?? 'Not declared'}
              </dd>
            </div>
          </dl>

          <p className="mt-auto text-[11px] text-[var(--bf-text-muted)] leading-relaxed">
            {riskClassification.attributionNote}
          </p>
        </div>

        {/* Pillar 3: Enrollment Requirements */}
        <div className="lg:col-span-4 p-[var(--bf-space-card)] flex flex-col gap-4 min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck
                className="w-4 h-4 text-[var(--bf-accent-royal)] shrink-0"
                aria-hidden="true"
              />
              <h3 className="font-display text-sm sm:text-base font-bold text-[var(--bf-text-primary)]">
                Enrollment Requirements
              </h3>
            </div>
            <span
              className={`font-mono text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${getToneTextClass(
                enrollmentRequirements.readinessTone
              )}`}
            >
              {enrollmentRequirements.metCount}/{enrollmentRequirements.totalCount} Met
            </span>
          </div>

          <ul className="divide-y divide-[var(--bf-border-subtle)] flex-1">
            {enrollmentRequirements.gates.map((gate) => (
              <li
                key={gate.id}
                className="py-3 first:pt-0 last:pb-0 flex items-start gap-2.5"
              >
                {gate.met ? (
                  <CheckCircle2
                    className="w-4 h-4 text-[var(--bf-status-success-text)] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertCircle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${getToneTextClass(
                      gate.statusTone
                    )}`}
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xs sm:text-[13px] font-semibold text-[var(--bf-text-primary)]">
                      {gate.title}
                    </p>
                    <span
                      className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${getToneTextClass(
                        gate.statusTone
                      )}`}
                    >
                      {gate.statusLabel}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--bf-text-muted)] leading-relaxed">
                    {gate.requirement}
                  </p>
                  {gate.actionType === 'UPGRADE_KYC' && (
                    <Link
                      to="/app/kyc"
                      className="inline-flex items-center gap-1 pt-0.5 min-h-[44px] sm:min-h-[36px] text-xs font-semibold text-[var(--bf-accent-royal)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bf-focus-ring)] rounded"
                    >
                      <span>Upgrade KYC Tier</span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </Link>
                  )}
                  {gate.actionType === 'COMPLETE_SUITABILITY' && onEditSuitability && (
                    <button
                      type="button"
                      onClick={onEditSuitability}
                      className="inline-flex items-center gap-1 pt-0.5 min-h-[44px] sm:min-h-[36px] text-xs font-semibold text-[var(--bf-accent-royal)] hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bf-focus-ring)] rounded"
                    >
                      <span>Start suitability assessment</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <div
            className={`mt-auto rounded-[var(--bf-radius-inner)] border px-3 py-2.5 text-xs leading-relaxed ${getToneSurfaceStyle(
              enrollmentRequirements.readinessTone
            )}`}
          >
            <span className="font-semibold">{enrollmentRequirements.readinessLabel}:</span>{' '}
            {enrollmentRequirements.metCount === enrollmentRequirements.totalCount
              ? 'Your account meets the KYC and suitability prerequisites for all compliance-gated wealth programs.'
              : suitability.isCompleted && enrollmentRequirements.gates[1]?.met
                ? 'You can submit pre-access requests now. Tier 3 KYC is required before final Digital Assets approval.'
                : 'Complete all unmet prerequisites above to submit regulated program pre-access requests.'}
          </div>
        </div>
      </div>

      {/* Program-Specific Enrollment Requirements Strip */}
      {showProgramMatrix && enrollmentRequirements.programs.length > 0 && (
        <div className="border-t border-[var(--bf-border-default)] bg-[var(--bf-surface-subtle)] p-[var(--bf-space-card)] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
            <h3 className="font-display text-sm font-bold text-[var(--bf-text-primary)]">
              Program Eligibility & KYC Gate Matrix
            </h3>
            <p className="text-xs text-[var(--bf-text-muted)]">
              Pre-access clearance is compliance-gated and does not activate live trading or external custody.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--bf-border-default)] pt-1">
            {enrollmentRequirements.programs.map((program) => (
              <div
                key={program.code}
                className="min-w-0 space-y-2 py-3 md:py-0 md:px-4 first:pt-0 last:pb-0 first:md:pl-0 last:md:pr-0"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-xs sm:text-sm font-semibold text-[var(--bf-text-primary)] truncate">
                    {program.name}
                  </p>
                  <span
                    className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${getToneTextClass(
                      program.statusTone
                    )}`}
                  >
                    {program.statusLabel}
                  </span>
                </div>

                <p className="text-xs text-[var(--bf-text-secondary)] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-amount">
                  <span>
                    Apply:{' '}
                    <strong className="font-semibold text-[var(--bf-text-primary)]">
                      {program.applyTierLabel}
                    </strong>
                  </span>
                  <span aria-hidden="true" className="text-[var(--bf-text-muted)]">
                    ·
                  </span>
                  <span>
                    Approval:{' '}
                    <strong className="font-semibold text-[var(--bf-text-primary)]">
                      {program.approvalTierLabel}
                    </strong>
                  </span>
                </p>

                {program.eligibilityChecklist.length > 0 && (
                  <p className="text-[11px] text-[var(--bf-text-muted)] leading-relaxed">
                    {program.eligibilityChecklist.join(' · ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
