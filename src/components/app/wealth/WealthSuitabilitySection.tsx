import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileCheck2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { Link } from '../../../router/Router';
import {
  AnnualIncomeBand,
  ExperienceLevel,
  FundingCurrencyPreference,
  InvestmentHorizon,
  MonthlyVolumeBand,
  RiskTolerance,
  UnifiedWealthOverview,
  WealthProgramCode,
  formatIncomeBandLabel,
  formatVolumeBandLabel,
} from '../../../types/wealth';
import {
  WealthBadgeTone,
  WealthEnrollmentSubmissionDraft,
  WealthProgramEligibilityState,
  WealthSuitabilityFormDraft,
  buildProgramEligibilityList,
  createInitialSuitabilityDraft,
  formatKycTierLabel,
  formatWealthDateTime,
  hasSuitabilityDraftChanges,
  validateEnrollmentDraft,
  validateSuitabilityDraft,
} from '../../../utils/wealthViewModel';
import { AlertBanner } from '../../ui/AlertBanner';
import { Badge, BadgeVariant } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Input } from '../../ui/Input';
import { Modal } from '../../ui/Modal';
import { Select } from '../../ui/Select';
import { WealthProfileSection } from './WealthProfileSection';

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

const INCOME_BAND_OPTIONS: Array<{ value: AnnualIncomeBand; label: string }> = [
  { value: 'UNDER_5M_NGN', label: formatIncomeBandLabel('UNDER_5M_NGN') },
  { value: '5M_TO_20M_NGN', label: formatIncomeBandLabel('5M_TO_20M_NGN') },
  { value: '20M_TO_50M_NGN', label: formatIncomeBandLabel('20M_TO_50M_NGN') },
  { value: 'ABOVE_50M_NGN', label: formatIncomeBandLabel('ABOVE_50M_NGN') },
];

const MONTHLY_VOLUME_OPTIONS: Array<{ value: MonthlyVolumeBand; label: string }> = [
  { value: 'UNDER_1M_NGN', label: formatVolumeBandLabel('UNDER_1M_NGN') },
  { value: '1M_TO_5M_NGN', label: formatVolumeBandLabel('1M_TO_5M_NGN') },
  { value: '5M_TO_25M_NGN', label: formatVolumeBandLabel('5M_TO_25M_NGN') },
  { value: 'ABOVE_25M_NGN', label: formatVolumeBandLabel('ABOVE_25M_NGN') },
];

const FUNDING_CURRENCY_OPTIONS: Array<{
  value: FundingCurrencyPreference;
  label: string;
}> = [
  { value: 'NGN', label: 'NGN (Domestic Naira Rail)' },
  { value: 'USD', label: 'USD (Future Multi-Currency Rail)' },
  { value: 'GBP', label: 'GBP (Future Multi-Currency Rail)' },
  { value: 'EUR', label: 'EUR (Future Multi-Currency Rail)' },
];

export interface WealthSuitabilitySectionProps {
  overview: UnifiedWealthOverview;
  isSavingSuitability: boolean;
  isSubmittingEnrollment: boolean;
  onSaveSuitability: (draft: WealthSuitabilityFormDraft) => Promise<boolean>;
  onSubmitEnrollment: (
    programCode: WealthProgramCode,
    draft: WealthEnrollmentSubmissionDraft
  ) => Promise<boolean>;
}

export const WealthSuitabilitySection: React.FC<WealthSuitabilitySectionProps> = ({
  overview,
  isSavingSuitability,
  isSubmittingEnrollment,
  onSaveSuitability,
  onSubmitEnrollment,
}) => {
  const savedProfile = overview.investorProfile;
  const [draft, setDraft] = useState<WealthSuitabilityFormDraft>(() =>
    createInitialSuitabilityDraft(savedProfile)
  );
  const [showValidationErrors, setShowValidationErrors] = useState(false);

  // Compliance Pre-Access Request Modal state
  const [activeProgram, setActiveProgram] =
    useState<WealthProgramEligibilityState | null>(null);
  const [enrollmentDraft, setEnrollmentDraft] =
    useState<WealthEnrollmentSubmissionDraft>({
      intendedMonthlyVolumeBand: '1M_TO_5M_NGN',
      fundingCurrencyPreference: 'NGN',
      objectives: '',
      riskDisclosureAccepted: false,
    });
  const [showEnrollmentErrors, setShowEnrollmentErrors] = useState(false);

  // Sync draft when server profile updates
  useEffect(() => {
    setDraft(createInitialSuitabilityDraft(savedProfile));
    setShowValidationErrors(false);
  }, [savedProfile]);

  const validation = validateSuitabilityDraft(draft);
  const isDirty = hasSuitabilityDraftChanges(draft, savedProfile);
  const programEligibility = buildProgramEligibilityList(overview);
  const enrollmentValidation = validateEnrollmentDraft(enrollmentDraft);

  const handleSuitabilitySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setShowValidationErrors(true);
    if (!validation.isValid) return;

    const ok = await onSaveSuitability({
      ...draft,
      sourceOfWealth: draft.sourceOfWealth.trim(),
    });
    if (ok) {
      setShowValidationErrors(false);
    }
  };

  const openEnrollmentModal = (item: WealthProgramEligibilityState) => {
    setActiveProgram(item);
    setEnrollmentDraft({
      intendedMonthlyVolumeBand:
        item.enrollment?.intendedMonthlyVolumeBand || '1M_TO_5M_NGN',
      fundingCurrencyPreference:
        item.enrollment?.fundingCurrencyPreference || 'NGN',
      objectives: item.enrollment?.objectives || '',
      riskDisclosureAccepted: false,
    });
    setShowEnrollmentErrors(false);
  };

  const handleEnrollmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProgram) return;
    setShowEnrollmentErrors(true);
    if (!enrollmentValidation.isValid) return;

    const ok = await onSubmitEnrollment(activeProgram.program.code, {
      ...enrollmentDraft,
      objectives: enrollmentDraft.objectives.trim(),
    });
    if (ok) {
      setActiveProgram(null);
      setShowEnrollmentErrors(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Upgraded Wealth Profile: Suitability Status, Risk Classification & Enrollment Requirements */}
      <WealthProfileSection
        overview={overview}
        formCompletionPercent={validation.completionPercent}
        missingFieldsCount={validation.missingFields.length}
        showProgramMatrix
      />

      {/* Guided Suitability Form */}
      <Card>
        <form onSubmit={handleSuitabilitySubmit} noValidate className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="space-y-1">
              <h3 className="font-display text-lg font-bold text-[#001B40] dark:text-white">
                {savedProfile
                  ? 'Update Investor Suitability Profile'
                  : 'Complete Investor Suitability Assessment'}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Provide accurate profile disclosures for regulatory suitability and AML/sanctions screening.
              </p>
            </div>
            {isDirty && (
              <Badge variant="warning" size="sm">
                Unsaved changes
              </Badge>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <Select
              label="Risk Tolerance"
              required
              value={draft.riskTolerance}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  riskTolerance: e.target.value as RiskTolerance,
                }))
              }
              helperText="How much fluctuation in value you are prepared to tolerate."
              options={[
                { value: 'CONSERVATIVE', label: 'Conservative — Capital preservation focus' },
                { value: 'BALANCED', label: 'Balanced — Moderate growth & stability' },
                { value: 'GROWTH', label: 'Growth — Higher volatility tolerance' },
              ]}
            />

            <Select
              label="Investment Horizon"
              required
              value={draft.investmentHorizon}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  investmentHorizon: e.target.value as InvestmentHorizon,
                }))
              }
              helperText="Expected time horizon for future wealth allocations."
              options={[
                { value: 'SHORT_TERM', label: 'Short Term (Under 1 year)' },
                { value: 'MEDIUM_TERM', label: 'Medium Term (1 – 3 years)' },
                { value: 'LONG_TERM', label: 'Long Term (3+ years)' },
              ]}
            />

            <Select
              label="Annual Income Band"
              required
              value={draft.annualIncomeBand}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  annualIncomeBand: e.target.value as AnnualIncomeBand,
                }))
              }
              options={INCOME_BAND_OPTIONS}
            />

            <Select
              label="Investing Experience Level"
              required
              value={draft.experienceLevel}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  experienceLevel: e.target.value as ExperienceLevel,
                }))
              }
              options={[
                { value: 'BEGINNER', label: 'Beginner — Limited prior market exposure' },
                { value: 'INTERMEDIATE', label: 'Intermediate — Familiar with fixed income / funds' },
                { value: 'EXPERIENCED', label: 'Experienced — Active multi-asset investor' },
              ]}
            />
          </div>

          <Input
            label="Primary Source of Wealth"
            required
            value={draft.sourceOfWealth}
            maxLength={200}
            placeholder="e.g., Executive salary, audited business income, professional consulting"
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                sourceOfWealth: e.target.value,
              }))
            }
            error={
              showValidationErrors ? validation.errors.sourceOfWealth : undefined
            }
            helperText="Required for AML compliance (4–200 characters)."
          />

          {/* Explicit Compliance Declarations */}
          <div className="space-y-3 pt-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Regulatory Declarations
            </p>

            <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020] cursor-pointer min-h-[44px]">
              <input
                type="checkbox"
                checked={draft.pepDeclaration}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    pepDeclaration: e.target.checked,
                  }))
                }
                className="mt-0.5 h-5 w-5 rounded border-slate-300 text-[#0046AD] focus:ring-[#0046AD] shrink-0"
              />
              <span className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                <strong className="font-semibold text-[#001B40] dark:text-white">
                  Politically Exposed Person (PEP) Disclosure:
                </strong>{' '}
                Check this box if you or an immediate family member currently holds or has held a prominent public office. (Enhanced compliance due diligence applies.)
              </span>
            </label>

            <label
              className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer min-h-[44px] ${
                showValidationErrors && validation.errors.sanctionsAttested
                  ? 'border-rose-400 bg-rose-50/60 dark:bg-rose-950/25 dark:border-rose-700'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020]'
              }`}
            >
              <input
                type="checkbox"
                required
                checked={draft.sanctionsAttested}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    sanctionsAttested: e.target.checked,
                  }))
                }
                className="mt-0.5 h-5 w-5 rounded border-slate-300 text-[#0046AD] focus:ring-[#0046AD] shrink-0"
              />
              <span className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                <strong className="font-semibold text-[#001B40] dark:text-white">
                  AML & Sanctions Attestation (Required):
                </strong>{' '}
                I confirm that the information above is truthful, my declared source of wealth is lawful, I am not subject to international financial sanctions, and I understand that submitting this profile updates my server-assigned risk classification only.
              </span>
            </label>
            {showValidationErrors && validation.errors.sanctionsAttested && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {validation.errors.sanctionsAttested}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Your saved risk profile only changes when you click save and the server recalculates your assessment.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              {savedProfile && isDirty && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setDraft(createInitialSuitabilityDraft(savedProfile));
                    setShowValidationErrors(false);
                  }}
                >
                  Reset Changes
                </Button>
              )}
              <Button
                type="submit"
                variant="primary"
                isLoading={isSavingSuitability}
                leftIcon={<FileCheck2 className="w-4 h-4" />}
              >
                {savedProfile
                  ? 'Save Suitability Updates'
                  : 'Submit Suitability Assessment'}
              </Button>
            </div>
          </div>
        </form>
      </Card>

      {/* Compliance-Gated Program Pre-Access */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0046AD] dark:text-[#60A5FA]">
              Compliance Pre-Onboarding
            </p>
            <h3 className="font-display text-lg font-bold text-[#001B40] dark:text-white">
              Regulated Wealth Programs
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Pending review is distinct from compliance approval. Pre-access clearance prepares your account for future partner rails without enabling live trading or custody today.
            </p>
          </div>
          <Badge variant="slate" size="md">
            Your KYC: {formatKycTierLabel(overview.kycTier)}
          </Badge>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {programEligibility.map((item) => {
            const { program, enrollment } = item;
            return (
              <Card key={program.code} className="flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-display text-base font-bold text-[#001B40] dark:text-white leading-snug">
                      {program.name}
                    </h4>
                    <Badge variant={toBadgeVariant(item.statusTone)} size="sm">
                      {item.statusLabel}
                    </Badge>
                  </div>

                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Apply: {formatKycTierLabel(program.minKycTierToApply)} · Approval:{' '}
                    {formatKycTierLabel(program.minKycTierForApproval)}
                  </p>

                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {program.summary}
                  </p>

                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {program.regulatoryFramework} · {program.custodyModel}
                  </p>

                  {program.eligibilityChecklist.length > 0 && (
                    <div className="pt-2 border-t border-[var(--bf-border-subtle)] space-y-1">
                      <p className="text-[11px] font-semibold text-[var(--bf-text-muted)]">
                        Enrollment Requirements
                      </p>
                      <p className="text-xs text-[var(--bf-text-secondary)] leading-relaxed">
                        {program.eligibilityChecklist.join(' · ')}
                      </p>
                    </div>
                  )}

                  {enrollment && (
                    <div className="rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Reference</span>
                        <span className="font-mono font-semibold text-[#001B40] dark:text-white">
                          {enrollment.reference}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Submitted</span>
                        <span className="text-slate-700 dark:text-slate-300">
                          {formatWealthDateTime(enrollment.createdAt)}
                        </span>
                      </div>
                      {enrollment.reviewNotes && (
                        <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-800">
                          <p className="font-semibold text-slate-700 dark:text-slate-200">
                            Compliance Note:
                          </p>
                          <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                            {enrollment.reviewNotes}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {item.blockingReason && (
                    <div className="flex items-start gap-2 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 p-3 text-xs text-amber-900 dark:text-amber-200">
                      <AlertTriangle
                        className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400"
                        aria-hidden="true"
                      />
                      <span>{item.blockingReason}</span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2">
                  {item.isApproved ? (
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 min-h-[36px]">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Pre-access approved · External rails remain gated</span>
                    </div>
                  ) : item.isPending ? (
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400 min-h-[36px]">
                      <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Under compliance review · Not yet approved</span>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant={item.canSubmit ? 'primary' : 'outline'}
                      size="sm"
                      fullWidth
                      disabled={!item.canSubmit}
                      leftIcon={
                        item.canSubmit ? (
                          <ShieldCheck className="w-4 h-4" />
                        ) : (
                          <Lock className="w-4 h-4" />
                        )
                      }
                      onClick={() => openEnrollmentModal(item)}
                    >
                      {item.actionLabel}
                    </Button>
                  )}

                  {item.requiresKycUpgrade && (
                    <Link
                      to="/app/kyc"
                      className="inline-flex items-center justify-center gap-1 min-h-[36px] text-xs font-semibold text-[#0046AD] dark:text-[#60A5FA] hover:underline"
                    >
                      <span>
                        Upgrade to {formatKycTierLabel(item.nextRequiredTier || 'TIER_2')} KYC
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Compliance Pre-Access Enrollment Modal */}
      <Modal
        isOpen={Boolean(activeProgram)}
        onClose={() => !isSubmittingEnrollment && setActiveProgram(null)}
        title={
          activeProgram
            ? `Pre-Access Request: ${activeProgram.program.name}`
            : 'Pre-Access Request'
        }
        subtitle="Submit compliance onboarding details for manual review. This request does not enable immediate trading, custody, or FX conversion."
        maxWidth="md"
      >
        {activeProgram && (
          <form onSubmit={handleEnrollmentSubmit} noValidate className="space-y-4">
            <AlertBanner variant="warning" title="Program Risk Disclosure">
              <p>{activeProgram.program.riskDisclosure}</p>
            </AlertBanner>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Intended Monthly Volume Band"
                required
                value={enrollmentDraft.intendedMonthlyVolumeBand}
                onChange={(e) =>
                  setEnrollmentDraft((prev) => ({
                    ...prev,
                    intendedMonthlyVolumeBand: e.target.value as MonthlyVolumeBand,
                  }))
                }
                options={MONTHLY_VOLUME_OPTIONS}
              />

              <Select
                label="Preferred Funding Currency"
                required
                value={enrollmentDraft.fundingCurrencyPreference}
                onChange={(e) =>
                  setEnrollmentDraft((prev) => ({
                    ...prev,
                    fundingCurrencyPreference: e.target
                      .value as FundingCurrencyPreference,
                  }))
                }
                options={FUNDING_CURRENCY_OPTIONS}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="wealth-enrollment-objectives"
                className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200"
              >
                Intended Objectives & Compliance Context{' '}
                <span className="text-amber-600 dark:text-amber-400 font-bold">*</span>
              </label>
              <textarea
                id="wealth-enrollment-objectives"
                rows={4}
                maxLength={500}
                required
                value={enrollmentDraft.objectives}
                onChange={(e) =>
                  setEnrollmentDraft((prev) => ({
                    ...prev,
                    objectives: e.target.value,
                  }))
                }
                placeholder="Describe your intended long-term objectives and expected use of this regulated program (minimum 10 characters)."
                className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-[#091224] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                  showEnrollmentErrors && enrollmentValidation.errors.objectives
                    ? 'border-rose-500 focus:ring-rose-500/30'
                    : 'border-slate-300 dark:border-slate-700 focus:border-[#0046AD] focus:ring-[#0046AD]/30'
                }`}
              />
              {showEnrollmentErrors && enrollmentValidation.errors.objectives ? (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {enrollmentValidation.errors.objectives}
                </p>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {enrollmentDraft.objectives.trim().length}/500 characters
                </p>
              )}
            </div>

            <label
              className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer min-h-[44px] ${
                showEnrollmentErrors &&
                enrollmentValidation.errors.riskDisclosureAccepted
                  ? 'border-rose-400 bg-rose-50/60 dark:bg-rose-950/25 dark:border-rose-700'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020]'
              }`}
            >
              <input
                type="checkbox"
                required
                checked={enrollmentDraft.riskDisclosureAccepted}
                onChange={(e) =>
                  setEnrollmentDraft((prev) => ({
                    ...prev,
                    riskDisclosureAccepted: e.target.checked,
                  }))
                }
                className="mt-0.5 h-5 w-5 rounded border-slate-300 text-[#0046AD] focus:ring-[#0046AD] shrink-0"
              />
              <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                I acknowledge that submitting this pre-access request initiates compliance review only ({activeProgram.program.disclosureVersion}) and does not execute trades, open a foreign account, or create digital asset custody.
              </span>
            </label>
            {showEnrollmentErrors &&
              enrollmentValidation.errors.riskDisclosureAccepted && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {enrollmentValidation.errors.riskDisclosureAccepted}
                </p>
              )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setActiveProgram(null)}
                disabled={isSubmittingEnrollment}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isSubmittingEnrollment}
              >
                Submit Compliance Request
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
