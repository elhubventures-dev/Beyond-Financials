/**
 * Beyond Financials — Phase 8 Wealth & Digital Assets View Model
 *
 * Pure, deterministic presentation helpers built strictly on top of the
 * authoritative `UnifiedWealthOverview` contract from `GET /api/wealth/overview`.
 *
 * Product-integrity invariants:
 * - Never calculates or overrides suitability score / risk classification on the client;
 *   only reflects authoritative server values from `investorProfile`.
 * - Never invents live digital asset prices, market cap, trading volume, percentage
 *   changes, FX execution quotes, crypto balances, or portfolio performance charts.
 * - Clearly distinguishes compliance pre-onboarding & watchlisting from live custody,
 *   ownership, trading, conversion, or settlement.
 */

import { KycTier } from '../types/kyc';
import {
  AnnualIncomeBand,
  ExperienceLevel,
  FundingCurrencyPreference,
  InvestmentHorizon,
  MonthlyVolumeBand,
  RiskTolerance,
  UnifiedWealthOverview,
  WealthEnrollmentStatus,
  WealthInstrumentTrack,
  WealthInvestorProfile,
  WealthProgramCode,
  WealthProgramDefinition,
  WealthProgramEnrollment,
  WealthReferenceInstrument,
  WealthWatchlistItem,
  formatIncomeBandLabel,
} from '../types/wealth';

export const WEALTH_WORKSPACE_COPY = {
  pageTitle: 'Wealth & Digital Assets',
  pageSubtitle:
    'A transparent overview of your wealth profile, suitability status, and digital asset interests.',
  livePricingNotice: 'Live digital asset market pricing is not currently connected.',
  nonExecutionDisclosure:
    'Watchlisting an asset or completing a suitability profile does not create ownership, custody holdings, live market execution, or currency conversion.',
} as const;

export const WEALTH_KYC_TIER_RANK: Record<KycTier, number> = {
  TIER_0: 0,
  TIER_1: 1,
  TIER_2: 2,
  TIER_3: 3,
};

export type WealthBadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'slate';

export interface WealthSuitabilityFormDraft {
  riskTolerance: RiskTolerance;
  investmentHorizon: InvestmentHorizon;
  annualIncomeBand: AnnualIncomeBand;
  sourceOfWealth: string;
  experienceLevel: ExperienceLevel;
  pepDeclaration: boolean;
  sanctionsAttested: boolean;
}

export interface WealthSuitabilityValidation {
  isValid: boolean;
  completionPercent: number;
  missingFields: string[];
  errors: {
    sourceOfWealth?: string;
    sanctionsAttested?: string;
  };
}

export interface WealthEnrollmentSubmissionDraft {
  intendedMonthlyVolumeBand: MonthlyVolumeBand;
  fundingCurrencyPreference: FundingCurrencyPreference;
  objectives: string;
  riskDisclosureAccepted: boolean;
}

export interface WealthEnrollmentValidation {
  isValid: boolean;
  errors: {
    objectives?: string;
    riskDisclosureAccepted?: string;
  };
}

export interface WealthOverviewKpiSummary {
  suitabilityCompleted: boolean;
  suitabilityStatusLabel: string;
  suitabilitySubtext: string;
  suitabilityTone: WealthBadgeTone;
  riskProfileLabel: string;
  riskProfileScore: number | null;
  riskProfileSubtext: string;
  enrollmentHeadline: string;
  enrollmentSubtext: string;
  enrollmentTone: WealthBadgeTone;
  approvedProgramCount: number;
  pendingProgramCount: number;
  resubmissionProgramCount: number;
  declinedProgramCount: number;
  totalProgramCount: number;
  watchlistCount: number;
  digitalAssetWatchlistCount: number;
  catalogCount: number;
  watchlistSubtext: string;
}

export interface WealthProgramEligibilityState {
  program: WealthProgramDefinition;
  enrollment: WealthProgramEnrollment | null;
  meetsApplyTier: boolean;
  meetsApprovalTier: boolean;
  hasSuitability: boolean;
  isApproved: boolean;
  isPending: boolean;
  isResubmissionRequired: boolean;
  isDeclined: boolean;
  canSubmit: boolean;
  statusLabel: string;
  statusTone: WealthBadgeTone;
  blockingReason: string | null;
  requiresKycUpgrade: boolean;
  nextRequiredTier: KycTier | null;
  actionLabel: string;
}

export type WatchlistCategoryFilter = 'ALL' | WealthInstrumentTrack;

export interface EnrichedWatchlistAsset {
  instrument: WealthReferenceInstrument;
  isWatchlisted: boolean;
  watchlistItem: WealthWatchlistItem | null;
  categoryLabel: string;
  riskBadgeLabel: string;
  riskBadgeTone: WealthBadgeTone;
  requiredProgramName: string;
  requiredMinApplyTier: KycTier;
  requiredMinApprovalTier: KycTier;
  enrollmentStatus: WealthEnrollmentStatus | null;
  enrollmentStatusLabel: string;
  enrollmentStatusTone: WealthBadgeTone;
  meetsApplyTier: boolean;
  pricingStatusLabel: 'Reference only — no live feed';
}

export type WealthActivityCategory = 'ALL' | 'SUITABILITY' | 'ENROLLMENT' | 'WATCHLIST';

export interface WealthActivityEvent {
  id: string;
  category: Exclude<WealthActivityCategory, 'ALL'>;
  title: string;
  detail: string;
  statusLabel: string;
  statusTone: WealthBadgeTone;
  timestamp: string;
  reference?: string;
}

export interface WealthCapabilityItem {
  id: string;
  title: string;
  status: 'AVAILABLE' | 'COMPLIANCE_GATED' | 'NOT_CONNECTED';
  statusLabel: string;
  statusTone: WealthBadgeTone;
  description: string;
  requirement: string;
}

export interface WealthConceptDistinction {
  id: string;
  title: string;
  scopeLabel: string;
  statusTone: WealthBadgeTone;
  summary: string;
}

export interface WealthRiskDisclosureItem {
  id: string;
  title: string;
  summary: string;
}

export const WEALTH_CONCEPT_DISTINCTIONS: readonly WealthConceptDistinction[] = [
  {
    id: 'watchlisting',
    title: 'Watchlisting & Reference Discovery',
    scopeLabel: 'Available now',
    statusTone: 'info',
    summary:
      'Saving an asset to your watchlist records your research interest only. It does not lock a price, allocate funds, or establish ownership.',
  },
  {
    id: 'suitability',
    title: 'Suitability & Compliance Pre-Onboarding',
    scopeLabel: 'Available now',
    statusTone: 'info',
    summary:
      'Your suitability profile and pre-access requests let Beyond Financials assess regulatory eligibility and KYC tier readiness before future access opens.',
  },
  {
    id: 'ownership',
    title: 'Asset Ownership & Balances',
    scopeLabel: 'Not active on Wealth rails',
    statusTone: 'slate',
    summary:
      'No digital asset balances, global brokerage positions, or foreign-currency custody holdings are created or held within this workspace.',
  },
  {
    id: 'trading',
    title: 'Trading, Buying, Selling & FX Conversion',
    scopeLabel: 'Not connected',
    statusTone: 'warning',
    summary:
      'Order routing, crypto execution, foreign brokerage trades, and live FX conversion are disabled until licensed provider integrations are activated.',
  },
  {
    id: 'custody',
    title: 'External Custody & Settlement',
    scopeLabel: 'Not connected',
    statusTone: 'warning',
    summary:
      'External wallet addresses, digital asset custody vaults, and international settlement rails require separate regulatory sign-off and integration.',
  },
];

export const WEALTH_RISK_DISCLOSURES: readonly WealthRiskDisclosureItem[] = [
  {
    id: 'volatility',
    title: 'Market Volatility & Price Gaps',
    summary:
      'Digital assets and global market instruments can experience rapid, substantial price fluctuations with no guarantee of capital preservation.',
  },
  {
    id: 'liquidity',
    title: 'Liquidity & Settlement Constraints',
    summary:
      'Access to certain international or tokenized instruments may be constrained by market hours, counterparty liquidity, or cross-border clearing windows.',
  },
  {
    id: 'regulatory',
    title: 'Regulatory & KYC Tier Eligibility',
    summary:
      'Access to regulated digital assets requires Tier 3 KYC approval and explicit compliance clearance. Regulatory frameworks may change eligibility criteria.',
  },
  {
    id: 'custody-counterparty',
    title: 'Custody & Counterparty Risk',
    summary:
      'Future custody and settlement depend on qualified institutional custodians and licensed partners. Beyond Financials does not self-custody customer digital assets.',
  },
  {
    id: 'capital-loss',
    title: 'Potential Loss of Capital',
    summary:
      'Past performance or reference classifications are not indicative of future results. Investors should only consider allocations aligned with their verified risk profile.',
  },
];

export const WEALTH_CAPABILITY_MATRIX: readonly WealthCapabilityItem[] = [
  {
    id: 'suitability-assessment',
    title: 'Investor Suitability & Risk Profiling',
    status: 'AVAILABLE',
    statusLabel: 'Available',
    statusTone: 'success',
    description:
      'Complete and update your regulated investor profile with server-computed risk classification and AML/sanctions attestation.',
    requirement: 'Authenticated account',
  },
  {
    id: 'compliance-enrollment',
    title: 'Compliance Pre-Access Requests',
    status: 'AVAILABLE',
    statusLabel: 'Available',
    statusTone: 'success',
    description:
      'Submit pre-onboarding requests for Multi-Currency FX, Global Markets, and Regulated Digital Assets for compliance review.',
    requirement: 'Completed suitability + Tier 2 KYC (Tier 3 for Digital Assets approval)',
  },
  {
    id: 'reference-watchlist',
    title: 'Digital Asset & Global Reference Watchlist',
    status: 'AVAILABLE',
    statusLabel: 'Available',
    statusTone: 'success',
    description:
      'Track curated digital asset, FX, and global market reference instruments with optional personal research notes.',
    requirement: 'Authenticated account',
  },
  {
    id: 'live-market-pricing',
    title: 'Live Digital Asset Market Pricing',
    status: 'NOT_CONNECTED',
    statusLabel: 'Not Connected',
    statusTone: 'slate',
    description:
      'Live digital asset market pricing is not currently connected. Displayed items are curated reference classifications only.',
    requirement: 'Future regulated market-data feed integration',
  },
  {
    id: 'crypto-execution-custody',
    title: 'Digital Asset Buy/Sell, Wallets & Custody',
    status: 'NOT_CONNECTED',
    statusLabel: 'Future Integration',
    statusTone: 'warning',
    description:
      'Live cryptocurrency purchasing, selling, external crypto wallet transfers, and institutional digital asset custody are not enabled.',
    requirement: 'Licensed VASP/custody integration + Tier 3 KYC approval',
  },
  {
    id: 'fx-brokerage-settlement',
    title: 'Live FX Conversion & External Brokerage Settlement',
    status: 'NOT_CONNECTED',
    statusLabel: 'Future Integration',
    statusTone: 'warning',
    description:
      'Real-time FX conversion, global equities/ETF brokerage execution, and external investment settlement are not connected.',
    requirement: 'Licensed FX & global brokerage partner integration',
  },
];

export function formatKycTierLabel(tier: KycTier): string {
  switch (tier) {
    case 'TIER_0':
      return 'Tier 0 (Unverified)';
    case 'TIER_1':
      return 'Tier 1';
    case 'TIER_2':
      return 'Tier 2';
    case 'TIER_3':
      return 'Tier 3';
    default:
      return tier;
  }
}

export function meetsKycTier(currentTier: KycTier, requiredTier: KycTier): boolean {
  return (WEALTH_KYC_TIER_RANK[currentTier] ?? 0) >= (WEALTH_KYC_TIER_RANK[requiredTier] ?? 0);
}

export function formatWealthTimestamp(iso?: string | null): string {
  if (!iso) return 'Not recorded';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Not recorded';
  return parsed.toLocaleDateString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatWealthDateTime(iso?: string | null): string {
  if (!iso) return 'Not recorded';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Not recorded';
  return parsed.toLocaleString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getTrackLabel(track: WealthInstrumentTrack): string {
  switch (track) {
    case 'REGULATED_DIGITAL_ASSETS':
      return 'Digital Assets';
    case 'MULTI_CURRENCY_FX':
      return 'Multi-Currency FX';
    case 'GLOBAL_CAPITAL_MARKETS':
      return 'Global Markets';
    default:
      return track;
  }
}

export function getEnrollmentStatusMeta(status: WealthEnrollmentStatus | null): {
  label: string;
  tone: WealthBadgeTone;
} {
  switch (status) {
    case 'APPROVED_PRE_ACCESS':
      return { label: 'Pre-Access Approved', tone: 'success' };
    case 'PENDING_COMPLIANCE':
      return { label: 'Pending Review', tone: 'warning' };
    case 'RESUBMISSION_REQUIRED':
      return { label: 'Resubmission Required', tone: 'danger' };
    case 'DECLINED':
      return { label: 'Declined', tone: 'danger' };
    default:
      return { label: 'Not Requested', tone: 'slate' };
  }
}

export function getRiskProfileTone(
  riskProfile: WealthReferenceInstrument['riskProfile']
): WealthBadgeTone {
  switch (riskProfile) {
    case 'LOW':
      return 'success';
    case 'MODERATE':
      return 'info';
    case 'ELEVATED':
      return 'warning';
    default:
      return 'slate';
  }
}

export function getRiskProfileLabel(
  riskProfile: WealthReferenceInstrument['riskProfile']
): string {
  switch (riskProfile) {
    case 'LOW':
      return 'Low Risk';
    case 'MODERATE':
      return 'Moderate Risk';
    case 'ELEVATED':
      return 'Elevated Risk';
    default:
      return riskProfile;
  }
}

export function createInitialSuitabilityDraft(
  profile: WealthInvestorProfile | null
): WealthSuitabilityFormDraft {
  if (!profile) {
    return {
      riskTolerance: 'BALANCED',
      investmentHorizon: 'MEDIUM_TERM',
      annualIncomeBand: '5M_TO_20M_NGN',
      sourceOfWealth: '',
      experienceLevel: 'INTERMEDIATE',
      pepDeclaration: false,
      sanctionsAttested: false,
    };
  }

  return {
    riskTolerance: profile.riskTolerance,
    investmentHorizon: profile.investmentHorizon,
    annualIncomeBand: profile.annualIncomeBand,
    sourceOfWealth: profile.sourceOfWealth,
    experienceLevel: profile.experienceLevel,
    pepDeclaration: profile.pepDeclaration,
    sanctionsAttested: profile.sanctionsAttested,
  };
}

export function hasSuitabilityDraftChanges(
  draft: WealthSuitabilityFormDraft,
  savedProfile: WealthInvestorProfile | null
): boolean {
  if (!savedProfile) {
    return (
      draft.sourceOfWealth.trim().length > 0 ||
      draft.pepDeclaration ||
      draft.sanctionsAttested
    );
  }
  return (
    draft.riskTolerance !== savedProfile.riskTolerance ||
    draft.investmentHorizon !== savedProfile.investmentHorizon ||
    draft.annualIncomeBand !== savedProfile.annualIncomeBand ||
    draft.sourceOfWealth.trim() !== savedProfile.sourceOfWealth.trim() ||
    draft.experienceLevel !== savedProfile.experienceLevel ||
    draft.pepDeclaration !== savedProfile.pepDeclaration ||
    draft.sanctionsAttested !== savedProfile.sanctionsAttested
  );
}

export function validateSuitabilityDraft(
  draft: WealthSuitabilityFormDraft
): WealthSuitabilityValidation {
  const missingFields: string[] = [];
  const errors: WealthSuitabilityValidation['errors'] = {};

  const trimmedSource = draft.sourceOfWealth.trim();
  let completedChecks = 0;
  const totalChecks = 6;

  if (draft.riskTolerance) completedChecks += 1;
  else missingFields.push('Risk tolerance');

  if (draft.investmentHorizon) completedChecks += 1;
  else missingFields.push('Investment horizon');

  if (draft.annualIncomeBand) completedChecks += 1;
  else missingFields.push('Annual income band');

  if (draft.experienceLevel) completedChecks += 1;
  else missingFields.push('Experience level');

  if (trimmedSource.length >= 4 && trimmedSource.length <= 200) {
    completedChecks += 1;
  } else {
    missingFields.push('Source of wealth');
    errors.sourceOfWealth =
      trimmedSource.length > 200
        ? 'Source of wealth must be 200 characters or fewer.'
        : 'Enter your primary source of wealth (at least 4 characters).';
  }

  if (draft.sanctionsAttested) {
    completedChecks += 1;
  } else {
    missingFields.push('AML & sanctions attestation');
    errors.sanctionsAttested =
      'You must confirm the AML and sanctions attestation before saving.';
  }

  const completionPercent = Math.round((completedChecks / totalChecks) * 100);
  const isValid = Object.keys(errors).length === 0;

  return {
    isValid,
    completionPercent,
    missingFields,
    errors,
  };
}

export function validateEnrollmentDraft(
  draft: WealthEnrollmentSubmissionDraft
): WealthEnrollmentValidation {
  const errors: WealthEnrollmentValidation['errors'] = {};
  const trimmedObjectives = draft.objectives.trim();

  if (trimmedObjectives.length < 10) {
    errors.objectives =
      'Provide a concise compliance objective summary (at least 10 characters).';
  } else if (trimmedObjectives.length > 500) {
    errors.objectives = 'Objectives must be 500 characters or fewer.';
  }

  if (!draft.riskDisclosureAccepted) {
    errors.riskDisclosureAccepted =
      'You must explicitly accept the program risk disclosure before submitting.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Summarizes the four authoritative KPI cards for `/app/wealth`.
 * Strictly reflects server values — never fabricates prices, balances, or client-side risk scores.
 */
export function summarizeWealthOverviewKpis(
  overview: UnifiedWealthOverview | null
): WealthOverviewKpiSummary {
  if (!overview) {
    return {
      suitabilityCompleted: false,
      suitabilityStatusLabel: 'Not Loaded',
      suitabilitySubtext: 'Awaiting authoritative wealth profile',
      suitabilityTone: 'slate',
      riskProfileLabel: 'Not Assessed',
      riskProfileScore: null,
      riskProfileSubtext: 'Determined by server after suitability review',
      enrollmentHeadline: 'Not Started',
      enrollmentSubtext: 'Compliance pre-onboarding status unavailable',
      enrollmentTone: 'slate',
      approvedProgramCount: 0,
      pendingProgramCount: 0,
      resubmissionProgramCount: 0,
      declinedProgramCount: 0,
      totalProgramCount: 0,
      watchlistCount: 0,
      digitalAssetWatchlistCount: 0,
      catalogCount: 0,
      watchlistSubtext: 'Reference tracking only',
    };
  }

  const profile = overview.investorProfile;
  const suitabilityCompleted = Boolean(profile);
  const suitabilityStatusLabel = suitabilityCompleted ? 'Completed' : 'Not Completed';
  const suitabilitySubtext = profile
    ? `Updated ${formatWealthTimestamp(profile.updatedAt || profile.assessedAt)}`
    : 'Complete assessment to unlock compliance requests';

  const riskProfileLabel = profile ? profile.riskProfileLabel : 'Not Assessed';
  const riskProfileScore = profile ? profile.suitabilityScore : null;
  const riskProfileSubtext = profile
    ? `Server suitability score ${profile.suitabilityScore}/100`
    : 'Assigned by server upon suitability submission';

  const enrollments = overview.enrollments ?? [];
  const totalProgramCount = overview.programs?.length ?? 0;
  const approvedProgramCount = enrollments.filter(
    (e) => e.status === 'APPROVED_PRE_ACCESS'
  ).length;
  const pendingProgramCount = enrollments.filter(
    (e) => e.status === 'PENDING_COMPLIANCE'
  ).length;
  const resubmissionProgramCount = enrollments.filter(
    (e) => e.status === 'RESUBMISSION_REQUIRED'
  ).length;
  const declinedProgramCount = enrollments.filter((e) => e.status === 'DECLINED').length;

  let enrollmentHeadline = 'Not Started';
  let enrollmentTone: WealthBadgeTone = 'slate';
  let enrollmentSubtext = `${totalProgramCount} compliance-gated programs available to request`;

  if (approvedProgramCount > 0) {
    enrollmentHeadline = `${approvedProgramCount} of ${totalProgramCount} Cleared`;
    enrollmentTone = 'success';
    enrollmentSubtext =
      pendingProgramCount > 0
        ? `${pendingProgramCount} additional request pending compliance review`
        : 'Pre-access cleared (execution remains gated)';
  } else if (resubmissionProgramCount > 0) {
    enrollmentHeadline = 'Action Required';
    enrollmentTone = 'danger';
    enrollmentSubtext = `${resubmissionProgramCount} request requires updated compliance details`;
  } else if (pendingProgramCount > 0) {
    enrollmentHeadline = 'Pending Review';
    enrollmentTone = 'warning';
    enrollmentSubtext = `${pendingProgramCount} pre-access ${
      pendingProgramCount === 1 ? 'request' : 'requests'
    } awaiting compliance decision`;
  } else if (declinedProgramCount > 0) {
    enrollmentHeadline = 'Review Declined';
    enrollmentTone = 'danger';
    enrollmentSubtext = 'Review compliance notes before submitting a new request';
  }

  const catalogByCode = new Map(
    (overview.referenceCatalog ?? []).map((item) => [item.code, item])
  );
  const watchlist = overview.watchlist ?? [];
  const watchlistCount = watchlist.length;
  const catalogCount = overview.referenceCatalog?.length ?? 0;
  const digitalAssetWatchlistCount = watchlist.filter(
    (item) => catalogByCode.get(item.instrumentCode)?.track === 'REGULATED_DIGITAL_ASSETS'
  ).length;

  const watchlistSubtext =
    watchlistCount === 0
      ? `0 of ${catalogCount} reference instruments tracked`
      : `${digitalAssetWatchlistCount} digital ${
          digitalAssetWatchlistCount === 1 ? 'asset' : 'assets'
        } · No live market pricing`;

  return {
    suitabilityCompleted,
    suitabilityStatusLabel,
    suitabilitySubtext,
    suitabilityTone: suitabilityCompleted ? 'success' : 'warning',
    riskProfileLabel,
    riskProfileScore,
    riskProfileSubtext,
    enrollmentHeadline,
    enrollmentSubtext,
    enrollmentTone,
    approvedProgramCount,
    pendingProgramCount,
    resubmissionProgramCount,
    declinedProgramCount,
    totalProgramCount,
    watchlistCount,
    digitalAssetWatchlistCount,
    catalogCount,
    watchlistSubtext,
  };
}

/**
 * Evaluates authoritative eligibility & action state for every compliance-gated wealth program.
 * Mirrors backend enforcement in `server/services/wealthStore.ts`:
 * - Requires saved suitability profile
 * - Requires `kycTier >= minKycTierToApply` to submit
 * - Digital Assets requires Tier 3 KYC before compliance can approve
 * - Prevents duplicate requests while `PENDING_COMPLIANCE` or `APPROVED_PRE_ACCESS`
 */
export function buildProgramEligibilityList(
  overview: UnifiedWealthOverview | null
): WealthProgramEligibilityState[] {
  if (!overview) return [];

  const enrollmentByProgram = new Map<WealthProgramCode, WealthProgramEnrollment>(
    (overview.enrollments ?? []).map((enrollment) => [enrollment.programCode, enrollment])
  );
  const hasSuitability = Boolean(overview.investorProfile);

  return (overview.programs ?? []).map((program) => {
    const enrollment = enrollmentByProgram.get(program.code) ?? null;
    const meetsApplyTier = meetsKycTier(overview.kycTier, program.minKycTierToApply);
    const meetsApprovalTier = meetsKycTier(overview.kycTier, program.minKycTierForApproval);

    const isApproved = enrollment?.status === 'APPROVED_PRE_ACCESS';
    const isPending = enrollment?.status === 'PENDING_COMPLIANCE';
    const isResubmissionRequired = enrollment?.status === 'RESUBMISSION_REQUIRED';
    const isDeclined = enrollment?.status === 'DECLINED';

    const statusMeta = getEnrollmentStatusMeta(enrollment?.status ?? null);

    let blockingReason: string | null = null;
    let requiresKycUpgrade = false;
    let nextRequiredTier: KycTier | null = null;

    if (!isApproved && !isPending) {
      if (!hasSuitability) {
        blockingReason =
          'Complete and save your Suitability Assessment before requesting pre-access.';
      } else if (!meetsApplyTier) {
        blockingReason = `Requires at least ${formatKycTierLabel(
          program.minKycTierToApply
        )} KYC to submit a compliance request.`;
        requiresKycUpgrade = true;
        nextRequiredTier = program.minKycTierToApply;
      }
    } else if (isPending && !meetsApprovalTier) {
      blockingReason = `Submitted under ${formatKycTierLabel(
        overview.kycTier
      )}. Upgrade to ${formatKycTierLabel(
        program.minKycTierForApproval
      )} KYC so compliance can grant final pre-access approval.`;
      requiresKycUpgrade = true;
      nextRequiredTier = program.minKycTierForApproval;
    }

    const canSubmit = !isApproved && !isPending && hasSuitability && meetsApplyTier;

    let actionLabel = 'Request Pre-Access';
    if (isApproved) {
      actionLabel = 'Pre-Access Cleared';
    } else if (isPending) {
      actionLabel = 'Awaiting Compliance Review';
    } else if (isResubmissionRequired) {
      actionLabel = 'Update & Resubmit';
    } else if (isDeclined) {
      actionLabel = 'Submit Revised Request';
    }

    return {
      program,
      enrollment,
      meetsApplyTier,
      meetsApprovalTier,
      hasSuitability,
      isApproved,
      isPending,
      isResubmissionRequired,
      isDeclined,
      canSubmit,
      statusLabel: statusMeta.label,
      statusTone: statusMeta.tone,
      blockingReason,
      requiresKycUpgrade,
      nextRequiredTier,
      actionLabel,
    };
  });
}

/**
 * Enriches and filters the curated reference catalog & digital asset watchlist.
 * Never attaches fabricated prices, market cap, volume, or percentage changes.
 */
export function filterAndEnrichWatchlistAssets(
  overview: UnifiedWealthOverview | null,
  options: {
    searchQuery?: string;
    category?: WatchlistCategoryFilter;
    watchlistOnly?: boolean;
  } = {}
): EnrichedWatchlistAsset[] {
  if (!overview) return [];

  const watchlistByCode = new Map<string, WealthWatchlistItem>(
    (overview.watchlist ?? []).map((item) => [item.instrumentCode, item])
  );
  const programByCode = new Map<WealthProgramCode, WealthProgramDefinition>(
    (overview.programs ?? []).map((program) => [program.code, program])
  );
  const enrollmentByProgram = new Map<WealthProgramCode, WealthProgramEnrollment>(
    (overview.enrollments ?? []).map((enrollment) => [enrollment.programCode, enrollment])
  );

  const normalizedQuery = (options.searchQuery ?? '').trim().toLowerCase();
  const category = options.category ?? 'ALL';
  const watchlistOnly = Boolean(options.watchlistOnly);

  const enriched: EnrichedWatchlistAsset[] = (overview.referenceCatalog ?? []).map(
    (instrument) => {
      const watchlistItem = watchlistByCode.get(instrument.code) ?? null;
      const program = programByCode.get(instrument.requiredProgram);
      const enrollment = enrollmentByProgram.get(instrument.requiredProgram) ?? null;
      const enrollmentMeta = getEnrollmentStatusMeta(enrollment?.status ?? null);
      const requiredMinApplyTier: KycTier = program?.minKycTierToApply ?? 'TIER_2';
      const requiredMinApprovalTier: KycTier = program?.minKycTierForApproval ?? 'TIER_2';

      return {
        instrument,
        isWatchlisted: Boolean(watchlistItem),
        watchlistItem,
        categoryLabel: getTrackLabel(instrument.track),
        riskBadgeLabel: getRiskProfileLabel(instrument.riskProfile),
        riskBadgeTone: getRiskProfileTone(instrument.riskProfile),
        requiredProgramName: program?.name ?? instrument.requiredProgram,
        requiredMinApplyTier,
        requiredMinApprovalTier,
        enrollmentStatus: enrollment?.status ?? null,
        enrollmentStatusLabel: enrollmentMeta.label,
        enrollmentStatusTone: enrollmentMeta.tone,
        meetsApplyTier: meetsKycTier(overview.kycTier, requiredMinApplyTier),
        pricingStatusLabel: 'Reference only — no live feed',
      };
    }
  );

  return enriched
    .filter((entry) => {
      if (category !== 'ALL' && entry.instrument.track !== category) {
        return false;
      }
      if (watchlistOnly && !entry.isWatchlisted) {
        return false;
      }
      if (normalizedQuery) {
        const haystack = [
          entry.instrument.symbol,
          entry.instrument.name,
          entry.instrument.code,
          entry.categoryLabel,
          entry.instrument.summary,
          entry.instrument.custodyNote,
          entry.watchlistItem?.note ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(normalizedQuery)) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      // Watchlisted assets surface first, then Digital Assets track, then alphabetical
      if (a.isWatchlisted !== b.isWatchlisted) {
        return a.isWatchlisted ? -1 : 1;
      }
      if (
        a.instrument.track === 'REGULATED_DIGITAL_ASSETS' &&
        b.instrument.track !== 'REGULATED_DIGITAL_ASSETS'
      ) {
        return -1;
      }
      if (
        b.instrument.track === 'REGULATED_DIGITAL_ASSETS' &&
        a.instrument.track !== 'REGULATED_DIGITAL_ASSETS'
      ) {
        return 1;
      }
      return a.instrument.name.localeCompare(b.instrument.name);
    });
}

/**
 * Derives authoritative Wealth Activity records exclusively from server timestamps
 * returned by `GET /api/wealth/overview`.
 * Never invents synthetic trades, orders, deposits, or transfers.
 */
export function buildWealthActivityFeed(
  overview: UnifiedWealthOverview | null
): WealthActivityEvent[] {
  if (!overview) return [];

  const events: WealthActivityEvent[] = [];

  if (overview.investorProfile) {
    const profile = overview.investorProfile;
    events.push({
      id: `suitability-${profile.updatedAt || profile.assessedAt}`,
      category: 'SUITABILITY',
      title: 'Suitability Profile Recorded',
      detail: `Server classification: ${profile.riskProfileLabel} (${profile.suitabilityScore}/100) · Horizon: ${profile.investmentHorizon.replace(
        '_',
        ' '
      )}`,
      statusLabel: 'Verified',
      statusTone: 'success',
      timestamp: profile.updatedAt || profile.assessedAt,
    });
  }

  for (const enrollment of overview.enrollments ?? []) {
    const meta = getEnrollmentStatusMeta(enrollment.status);
    events.push({
      id: `enrollment-submit-${enrollment.id}`,
      category: 'ENROLLMENT',
      title: `${enrollment.programName} Pre-Access Request`,
      detail: `Submitted at ${formatKycTierLabel(
        enrollment.kycTierAtSubmission
      )} · Funding preference: ${enrollment.fundingCurrencyPreference}`,
      statusLabel: meta.label,
      statusTone: meta.tone,
      timestamp: enrollment.createdAt,
      reference: enrollment.reference,
    });

    if (enrollment.reviewedAt) {
      events.push({
        id: `enrollment-review-${enrollment.id}-${enrollment.reviewedAt}`,
        category: 'ENROLLMENT',
        title: `Compliance Review: ${enrollment.programName}`,
        detail: enrollment.reviewNotes
          ? enrollment.reviewNotes
          : `Compliance status updated to ${meta.label}.`,
        statusLabel: meta.label,
        statusTone: meta.tone,
        timestamp: enrollment.reviewedAt,
        reference: enrollment.reference,
      });
    }
  }

  const catalogByCode = new Map(
    (overview.referenceCatalog ?? []).map((item) => [item.code, item])
  );

  for (const item of overview.watchlist ?? []) {
    const instrument = catalogByCode.get(item.instrumentCode);
    const label = instrument
      ? `${instrument.symbol} — ${instrument.name}`
      : item.instrumentCode;
    events.push({
      id: `watchlist-${item.instrumentCode}-${item.createdAt}`,
      category: 'WATCHLIST',
      title: `Added to Watchlist: ${label}`,
      detail: item.note
        ? `Personal note: "${item.note}" · Reference tracking only`
        : 'Saved for reference tracking only (no order or custody holding created).',
      statusLabel: 'Watchlisted',
      statusTone: 'info',
      timestamp: item.createdAt,
    });
  }

  return events.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}

export function filterWealthActivityFeed(
  events: WealthActivityEvent[],
  options: {
    category?: WealthActivityCategory;
    searchQuery?: string;
  } = {}
): WealthActivityEvent[] {
  const category = options.category ?? 'ALL';
  const query = (options.searchQuery ?? '').trim().toLowerCase();

  return events.filter((event) => {
    if (category !== 'ALL' && event.category !== category) {
      return false;
    }
    if (query) {
      const haystack = `${event.title} ${event.detail} ${event.statusLabel} ${
        event.reference ?? ''
      }`.toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }
    return true;
  });
}

export function getWealthReadinessProgress(overview: UnifiedWealthOverview | null): {
  completedSteps: number;
  totalSteps: number;
  percent: number;
  steps: Array<{
    id: string;
    label: string;
    completed: boolean;
    detail: string;
  }>;
} {
  const hasSuitability = Boolean(overview?.investorProfile);
  const hasTier2 = overview ? meetsKycTier(overview.kycTier, 'TIER_2') : false;
  const hasEnrollmentRequest = Boolean(overview && overview.enrollments.length > 0);
  const hasWatchlistItem = Boolean(overview && overview.watchlist.length > 0);

  const steps = [
    {
      id: 'suitability',
      label: 'Investor suitability profile',
      completed: hasSuitability,
      detail: hasSuitability
        ? `Classified as ${overview!.investorProfile!.riskProfileLabel}`
        : 'Complete profile & AML attestation',
    },
    {
      id: 'kyc-tier',
      label: 'Tier 2+ KYC readiness',
      completed: hasTier2,
      detail: overview
        ? `Current level: ${formatKycTierLabel(overview.kycTier)}`
        : 'Requires identity verification',
    },
    {
      id: 'enrollment',
      label: 'Program pre-access request',
      completed: hasEnrollmentRequest,
      detail: hasEnrollmentRequest
        ? `${overview!.enrollments.length} compliance ${
            overview!.enrollments.length === 1 ? 'request' : 'requests'
          } on file`
        : 'Request compliance review for gated programs',
    },
    {
      id: 'watchlist',
      label: 'Reference asset watchlist',
      completed: hasWatchlistItem,
      detail: hasWatchlistItem
        ? `${overview!.watchlist.length} reference ${
            overview!.watchlist.length === 1 ? 'asset' : 'assets'
          } tracked`
        : 'Save digital or global reference assets to follow',
    },
  ];

  const completedSteps = steps.filter((s) => s.completed).length;
  const totalSteps = steps.length;
  const percent = Math.round((completedSteps / totalSteps) * 100);

  return { completedSteps, totalSteps, percent, steps };
}

export function formatRiskToleranceLabel(tolerance: RiskTolerance): string {
  switch (tolerance) {
    case 'CONSERVATIVE':
      return 'Conservative';
    case 'BALANCED':
      return 'Balanced';
    case 'GROWTH':
      return 'Growth';
    default:
      return tolerance;
  }
}

export function formatInvestmentHorizonLabel(horizon: InvestmentHorizon): string {
  switch (horizon) {
    case 'SHORT_TERM':
      return 'Short Term (Under 1 yr)';
    case 'MEDIUM_TERM':
      return 'Medium Term (1 – 3 yrs)';
    case 'LONG_TERM':
      return 'Long Term (3+ yrs)';
    default:
      return horizon;
  }
}

export function formatExperienceLevelLabel(level: ExperienceLevel): string {
  switch (level) {
    case 'BEGINNER':
      return 'Beginner';
    case 'INTERMEDIATE':
      return 'Intermediate';
    case 'EXPERIENCED':
      return 'Experienced';
    default:
      return level;
  }
}

export interface WealthEnrollmentGateItem {
  id: 'suitability' | 'kyc-apply' | 'kyc-digital-approval';
  title: string;
  requirement: string;
  met: boolean;
  statusLabel: string;
  statusTone: WealthBadgeTone;
  actionType: 'NONE' | 'COMPLETE_SUITABILITY' | 'UPGRADE_KYC';
  nextRequiredTier?: KycTier;
}

export interface WealthProgramRequirementRow {
  code: WealthProgramCode;
  name: string;
  applyTierLabel: string;
  approvalTierLabel: string;
  meetsApplyTier: boolean;
  meetsApprovalTier: boolean;
  statusLabel: string;
  statusTone: WealthBadgeTone;
  canSubmit: boolean;
  eligibilityChecklist: string[];
  blockingReason: string | null;
}

export interface WealthProfileSummary {
  suitability: {
    isCompleted: boolean;
    statusLabel: 'Completed' | 'Assessment Required';
    statusTone: WealthBadgeTone;
    assessedAtLabel: string;
    updatedAtLabel: string;
    sanctionsAttested: boolean;
    pepDeclared: boolean;
    sourceOfWealth: string | null;
    kycTier: KycTier;
    kycTierLabel: string;
    summaryText: string;
  };
  riskClassification: {
    isAssessed: boolean;
    profileLabel: string;
    score: number | null;
    scoreDisplay: string;
    riskToleranceLabel: string | null;
    investmentHorizonLabel: string | null;
    experienceLevelLabel: string | null;
    annualIncomeBandLabel: string | null;
    attributionNote: string;
  };
  enrollmentRequirements: {
    metCount: number;
    totalCount: number;
    readinessLabel: string;
    readinessTone: WealthBadgeTone;
    gates: WealthEnrollmentGateItem[];
    programs: WealthProgramRequirementRow[];
  };
}

/**
 * Builds a structured, deterministic Wealth Profile summary for the three
 * compliance pillars: Suitability Status, Authoritative Risk Classification,
 * and Enrollment Requirements.
 *
 * Strictly reflects server-provided values without computing client-side scores.
 */
export function buildWealthProfileSummary(
  overview: UnifiedWealthOverview | null
): WealthProfileSummary {
  const kycTier: KycTier = overview?.kycTier ?? 'TIER_0';
  const kycTierLabel = formatKycTierLabel(kycTier);
  const profile = overview?.investorProfile ?? null;
  const isCompleted = Boolean(profile);

  const eligibilityList = buildProgramEligibilityList(overview);
  const meetsApplyGate = meetsKycTier(kycTier, 'TIER_2');
  const meetsDigitalApprovalGate = meetsKycTier(kycTier, 'TIER_3');

  const gates: WealthEnrollmentGateItem[] = [
    {
      id: 'suitability',
      title: 'Investor Suitability Assessment',
      requirement: 'Completed investor profile with AML & sanctions attestation.',
      met: isCompleted,
      statusLabel: isCompleted ? 'Met' : 'Required',
      statusTone: isCompleted ? 'success' : 'warning',
      actionType: isCompleted ? 'NONE' : 'COMPLETE_SUITABILITY',
    },
    {
      id: 'kyc-apply',
      title: 'Program Application KYC Tier',
      requirement: `Tier 2 KYC minimum required to submit compliance pre-access requests (current: ${kycTierLabel}).`,
      met: meetsApplyGate,
      statusLabel: meetsApplyGate ? 'Met' : 'Tier 2 Required',
      statusTone: meetsApplyGate ? 'success' : 'warning',
      actionType: meetsApplyGate ? 'NONE' : 'UPGRADE_KYC',
      nextRequiredTier: meetsApplyGate ? undefined : 'TIER_2',
    },
    {
      id: 'kyc-digital-approval',
      title: 'Digital Assets Approval KYC Tier',
      requirement: `Tier 3 KYC required before compliance can approve Regulated Digital Assets pre-access (current: ${kycTierLabel}).`,
      met: meetsDigitalApprovalGate,
      statusLabel: meetsDigitalApprovalGate ? 'Met' : 'Tier 3 for Approval',
      statusTone: meetsDigitalApprovalGate ? 'success' : 'info',
      actionType: meetsDigitalApprovalGate ? 'NONE' : 'UPGRADE_KYC',
      nextRequiredTier: meetsDigitalApprovalGate ? undefined : 'TIER_3',
    },
  ];

  const metCount = gates.filter((g) => g.met).length;
  const totalCount = gates.length;

  let readinessLabel = 'Action Required';
  let readinessTone: WealthBadgeTone = 'warning';
  if (metCount === totalCount) {
    readinessLabel = 'All Requirements Met';
    readinessTone = 'success';
  } else if (isCompleted && meetsApplyGate) {
    readinessLabel = 'Eligible to Apply';
    readinessTone = 'info';
  }

  const programs: WealthProgramRequirementRow[] = eligibilityList.map((item) => ({
    code: item.program.code,
    name: item.program.name,
    applyTierLabel: formatKycTierLabel(item.program.minKycTierToApply),
    approvalTierLabel: formatKycTierLabel(item.program.minKycTierForApproval),
    meetsApplyTier: item.meetsApplyTier,
    meetsApprovalTier: item.meetsApprovalTier,
    statusLabel: item.statusLabel,
    statusTone: item.statusTone,
    canSubmit: item.canSubmit,
    eligibilityChecklist: item.program.eligibilityChecklist,
    blockingReason: item.blockingReason,
  }));

  return {
    suitability: {
      isCompleted,
      statusLabel: isCompleted ? 'Completed' : 'Assessment Required',
      statusTone: isCompleted ? 'success' : 'warning',
      assessedAtLabel: profile
        ? formatWealthDateTime(profile.assessedAt)
        : 'Not yet assessed',
      updatedAtLabel: profile
        ? formatWealthDateTime(profile.updatedAt || profile.assessedAt)
        : 'Not recorded',
      sanctionsAttested: Boolean(profile?.sanctionsAttested),
      pepDeclared: Boolean(profile?.pepDeclaration),
      sourceOfWealth: profile?.sourceOfWealth?.trim() || null,
      kycTier,
      kycTierLabel,
      summaryText: isCompleted
        ? 'Your investor suitability profile and AML attestation are on file for regulatory screening.'
        : 'Complete and save the suitability assessment below to receive a server-assigned risk classification and unlock program requests.',
    },
    riskClassification: {
      isAssessed: isCompleted,
      profileLabel: profile ? profile.riskProfileLabel : 'Not Yet Classified',
      score: profile ? profile.suitabilityScore : null,
      scoreDisplay: profile ? `${profile.suitabilityScore} / 100` : 'Pending',
      riskToleranceLabel: profile
        ? formatRiskToleranceLabel(profile.riskTolerance)
        : null,
      investmentHorizonLabel: profile
        ? formatInvestmentHorizonLabel(profile.investmentHorizon)
        : null,
      experienceLevelLabel: profile
        ? formatExperienceLevelLabel(profile.experienceLevel)
        : null,
      annualIncomeBandLabel: profile
        ? formatIncomeBandLabel(profile.annualIncomeBand)
        : null,
      attributionNote:
        'Calculated exclusively by the Beyond Financials server upon submission. Does not execute trades or create holdings.',
    },
    enrollmentRequirements: {
      metCount,
      totalCount,
      readinessLabel,
      readinessTone,
      gates,
      programs,
    },
  };
}
