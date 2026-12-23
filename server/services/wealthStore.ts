/**
 * Beyond Financials - Unified Wealth Portfolio & Compliance-Gated Onboarding Store (Step 8)
 *
 * Security & Compliance Controls:
 * - Parameterized SQL queries across PostgreSQL with full in-memory test fallback
 * - Strictly scoped per authenticated customer (`userId`) on all customer reads/writes
 * - Authoritative server-side KYC tier gate enforcement (Tier 2 for FX/Global; Tier 3 for Digital Assets approval)
 * - Mandatory Investor Suitability assessment & versioned risk disclosure sign-off
 * - Immutable compliance audit log on every submission and reviewer decision
 */

import { isDatabaseConfigured, query } from '../db/pool';
import { EntryDirection } from '../types/ledger';
import { InvestmentAssetClass, InvestmentEventType, InvestmentPositionStatus } from '../types/investments';
import { KycTier } from '../types/kyc';
import { KYC_TIER_ORDER } from '../types/loans';
import {
  AdminWealthQueueResponse,
  AnalyticsTimeRange,
  AnnualIncomeBand,
  CustomerWealthAnalyticsResponse,
  ExperienceLevel,
  FundingCurrencyPreference,
  INDICATIVE_FX_RATES,
  InvestmentAssetBreakdownPoint,
  InvestmentGrowthPoint,
  InvestmentHorizon,
  MonthlyVolumeBand,
  RiskTolerance,
  UnifiedWealthOverviewResponse,
  VALID_ANNUAL_INCOME_BANDS,
  VALID_FUNDING_CURRENCIES,
  VALID_VOLUME_BANDS,
  WEALTH_PROGRAMS,
  WEALTH_PROGRAM_MAP,
  WEALTH_REFERENCE_CATALOG,
  WEALTH_REFERENCE_MAP,
  WalletTimelinePoint,
  WealthAllocationSlice,
  WealthComplianceAuditLogEntity,
  WealthEnrollmentStatus,
  WealthInvestorProfileEntity,
  WealthProgramCode,
  WealthProgramEnrollmentEntity,
  WealthReviewDecision,
  WealthWatchlistItemEntity,
} from '../types/wealth';
import { CryptoService } from './cryptoService';
import { ledgerStore } from './ledgerStore';
import { savingsStore } from './savingsStore';
import { investmentStore } from './investmentStore';
import { loanStore } from './loanStore';
import { kycStore } from './kycStore';
import { userStore } from './userStore';

export class WealthDomainError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: string
  ) {
    super(message);
    this.name = 'WealthDomainError';
  }
}

interface ProfileRow {
  user_id: string;
  risk_tolerance: string;
  investment_horizon: string;
  annual_income_band: string;
  source_of_wealth: string;
  experience_level: string;
  pep_declaration: boolean;
  sanctions_attested: boolean;
  suitability_score: number;
  risk_profile_label: string;
  assessed_at: Date | string;
  updated_at: Date | string;
}

interface EnrollmentRow {
  id: string;
  reference: string;
  user_id: string;
  program_code: string;
  status: string;
  kyc_tier_at_submission: string;
  intended_monthly_volume_band: string;
  funding_currency_preference: string;
  objectives: string;
  disclosure_version: string;
  risk_disclosure_accepted_at: Date | string;
  reviewed_by: string | null;
  reviewed_at: Date | string | null;
  review_notes: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface WatchlistRow {
  user_id: string;
  instrument_code: string;
  note: string | null;
  created_at: Date | string;
}

function toIso(val: Date | string): string {
  return val instanceof Date ? val.toISOString() : String(val);
}

function toIsoOrNull(val: Date | string | null | undefined): string | null {
  return val ? toIso(val) : null;
}

function mapProfileRow(row: ProfileRow): WealthInvestorProfileEntity {
  return {
    userId: row.user_id,
    riskTolerance: row.risk_tolerance as RiskTolerance,
    investmentHorizon: row.investment_horizon as InvestmentHorizon,
    annualIncomeBand: row.annual_income_band as AnnualIncomeBand,
    sourceOfWealth: row.source_of_wealth,
    experienceLevel: row.experience_level as ExperienceLevel,
    pepDeclaration: Boolean(row.pep_declaration),
    sanctionsAttested: Boolean(row.sanctions_attested),
    suitabilityScore: Number(row.suitability_score),
    riskProfileLabel: row.risk_profile_label,
    assessedAt: toIso(row.assessed_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapEnrollmentRow(row: EnrollmentRow): WealthProgramEnrollmentEntity {
  const code = row.program_code as WealthProgramCode;
  const def = WEALTH_PROGRAM_MAP[code];
  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    programCode: code,
    programName: def ? def.name : code,
    status: row.status as WealthEnrollmentStatus,
    kycTierAtSubmission: row.kyc_tier_at_submission as KycTier,
    intendedMonthlyVolumeBand: row.intended_monthly_volume_band as MonthlyVolumeBand,
    fundingCurrencyPreference: row.funding_currency_preference as FundingCurrencyPreference,
    objectives: row.objectives,
    disclosureVersion: row.disclosure_version,
    riskDisclosureAcceptedAt: toIso(row.risk_disclosure_accepted_at),
    reviewedBy: row.reviewed_by,
    reviewedAt: toIsoOrNull(row.reviewed_at),
    reviewNotes: row.review_notes,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapWatchlistRow(row: WatchlistRow): WealthWatchlistItemEntity {
  return {
    userId: row.user_id,
    instrumentCode: row.instrument_code,
    note: row.note,
    createdAt: toIso(row.created_at),
  };
}

function computeSuitabilityProfile(input: {
  riskTolerance: RiskTolerance;
  investmentHorizon: InvestmentHorizon;
  experienceLevel: ExperienceLevel;
}): { score: number; label: string } {
  const riskPoints =
    input.riskTolerance === RiskTolerance.GROWTH
      ? 50
      : input.riskTolerance === RiskTolerance.BALANCED
        ? 35
        : 20;
  const horizonPoints =
    input.investmentHorizon === InvestmentHorizon.LONG_TERM
      ? 30
      : input.investmentHorizon === InvestmentHorizon.MEDIUM_TERM
        ? 20
        : 10;
  const expPoints =
    input.experienceLevel === ExperienceLevel.EXPERIENCED
      ? 20
      : input.experienceLevel === ExperienceLevel.INTERMEDIATE
        ? 12
        : 5;

  const score = riskPoints + horizonPoints + expPoints;
  const label =
    score >= 76
      ? 'Growth & Global Diversified'
      : score >= 48
        ? 'Balanced Multi-Asset'
        : 'Conservative Capital Preservation';

  return { score, label };
}

function formatIndicativeForeign(kobo: number, ngnPerUnit: number, symbol: string): string {
  const naira = kobo / 100;
  const foreign = ngnPerUnit > 0 ? naira / ngnPerUnit : 0;
  const abs = Math.abs(foreign);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return foreign < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export interface UpsertSuitabilityInput {
  riskTolerance: RiskTolerance;
  investmentHorizon: InvestmentHorizon;
  annualIncomeBand: AnnualIncomeBand;
  sourceOfWealth: string;
  experienceLevel: ExperienceLevel;
  pepDeclaration: boolean;
  sanctionsAttested: boolean;
}

export interface SubmitEnrollmentInput {
  programCode: WealthProgramCode;
  intendedMonthlyVolumeBand: MonthlyVolumeBand;
  fundingCurrencyPreference: FundingCurrencyPreference;
  objectives: string;
  riskDisclosureAccepted: boolean;
}

class WealthStoreService {
  private memProfiles = new Map<string, WealthInvestorProfileEntity>();
  private memEnrollments = new Map<string, WealthProgramEnrollmentEntity>();
  private memWatchlist = new Map<string, WealthWatchlistItemEntity>(); // key: `${userId}:${instrumentCode}`
  private memAuditLogs: WealthComplianceAuditLogEntity[] = [];

  public async getInvestorProfile(userId: string): Promise<WealthInvestorProfileEntity | null> {
    if (isDatabaseConfigured()) {
      const res = await query<ProfileRow>(
        'SELECT * FROM wealth_investor_profiles WHERE user_id = $1 LIMIT 1',
        [userId]
      );
      return res.rows[0] ? mapProfileRow(res.rows[0]) : null;
    }
    const existing = this.memProfiles.get(userId);
    return existing ? { ...existing } : null;
  }

  public async upsertInvestorProfile(
    userId: string,
    input: UpsertSuitabilityInput
  ): Promise<WealthInvestorProfileEntity> {
    if (!Object.values(RiskTolerance).includes(input.riskTolerance)) {
      throw new WealthDomainError('Select a valid risk tolerance level.', 400, 'VALIDATION_ERROR');
    }
    if (!Object.values(InvestmentHorizon).includes(input.investmentHorizon)) {
      throw new WealthDomainError('Select a valid investment time horizon.', 400, 'VALIDATION_ERROR');
    }
    if (!VALID_ANNUAL_INCOME_BANDS.includes(input.annualIncomeBand)) {
      throw new WealthDomainError('Select a valid annual income band.', 400, 'VALIDATION_ERROR');
    }
    if (!Object.values(ExperienceLevel).includes(input.experienceLevel)) {
      throw new WealthDomainError('Select a valid investment experience level.', 400, 'VALIDATION_ERROR');
    }
    const cleanWealthSource = (input.sourceOfWealth || '').trim();
    if (cleanWealthSource.length < 4 || cleanWealthSource.length > 200) {
      throw new WealthDomainError(
        'Source of wealth must be between 4 and 200 characters.',
        400,
        'VALIDATION_ERROR'
      );
    }
    if (input.sanctionsAttested !== true) {
      throw new WealthDomainError(
        'You must confirm the AML/sanctions self-certification to save your suitability profile.',
        400,
        'SANCTIONS_ATTESTATION_REQUIRED'
      );
    }

    const { score, label } = computeSuitabilityProfile({
      riskTolerance: input.riskTolerance,
      investmentHorizon: input.investmentHorizon,
      experienceLevel: input.experienceLevel,
    });

    const now = new Date().toISOString();
    const record: WealthInvestorProfileEntity = {
      userId,
      riskTolerance: input.riskTolerance,
      investmentHorizon: input.investmentHorizon,
      annualIncomeBand: input.annualIncomeBand,
      sourceOfWealth: cleanWealthSource,
      experienceLevel: input.experienceLevel,
      pepDeclaration: Boolean(input.pepDeclaration),
      sanctionsAttested: true,
      suitabilityScore: score,
      riskProfileLabel: label,
      assessedAt: now,
      updatedAt: now,
    };

    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO wealth_investor_profiles
           (user_id, risk_tolerance, investment_horizon, annual_income_band, source_of_wealth, experience_level, pep_declaration, sanctions_attested, suitability_score, risk_profile_label, assessed_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (user_id) DO UPDATE SET
           risk_tolerance = EXCLUDED.risk_tolerance,
           investment_horizon = EXCLUDED.investment_horizon,
           annual_income_band = EXCLUDED.annual_income_band,
           source_of_wealth = EXCLUDED.source_of_wealth,
           experience_level = EXCLUDED.experience_level,
           pep_declaration = EXCLUDED.pep_declaration,
           sanctions_attested = EXCLUDED.sanctions_attested,
           suitability_score = EXCLUDED.suitability_score,
           risk_profile_label = EXCLUDED.risk_profile_label,
           assessed_at = EXCLUDED.assessed_at,
           updated_at = EXCLUDED.updated_at`,
        [
          record.userId,
          record.riskTolerance,
          record.investmentHorizon,
          record.annualIncomeBand,
          record.sourceOfWealth,
          record.experienceLevel,
          record.pepDeclaration,
          record.sanctionsAttested,
          record.suitabilityScore,
          record.riskProfileLabel,
          record.assessedAt,
          record.updatedAt,
        ]
      );
      return record;
    }

    this.memProfiles.set(userId, record);
    return { ...record };
  }

  public async listUserEnrollments(userId: string): Promise<WealthProgramEnrollmentEntity[]> {
    if (isDatabaseConfigured()) {
      const res = await query<EnrollmentRow>(
        'SELECT * FROM wealth_program_enrollments WHERE user_id = $1 ORDER BY updated_at DESC',
        [userId]
      );
      return res.rows.map(mapEnrollmentRow);
    }

    return Array.from(this.memEnrollments.values())
      .filter((item) => item.userId === userId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .map((item) => ({ ...item }));
  }

  public async findEnrollmentById(id: string): Promise<WealthProgramEnrollmentEntity | null> {
    if (isDatabaseConfigured()) {
      const res = await query<EnrollmentRow>(
        'SELECT * FROM wealth_program_enrollments WHERE id = $1 LIMIT 1',
        [id]
      );
      return res.rows[0] ? mapEnrollmentRow(res.rows[0]) : null;
    }
    const found = this.memEnrollments.get(id);
    return found ? { ...found } : null;
  }

  private async appendAuditLog(entry: Omit<WealthComplianceAuditLogEntity, 'id' | 'createdAt'>): Promise<void> {
    const log: WealthComplianceAuditLogEntity = {
      id: CryptoService.generateId('wal', 10),
      ...entry,
      createdAt: new Date().toISOString(),
    };

    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO wealth_compliance_audit_logs
           (id, enrollment_id, user_id, actor, action, previous_status, next_status, notes, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          log.id,
          log.enrollmentId,
          log.userId,
          log.actor,
          log.action,
          log.previousStatus,
          log.nextStatus,
          log.notes,
          log.createdAt,
        ]
      );
      return;
    }

    this.memAuditLogs.unshift(log);
  }

  public async submitProgramEnrollment(
    userId: string,
    input: SubmitEnrollmentInput
  ): Promise<{ enrollment: WealthProgramEnrollmentEntity; isResubmission: boolean }> {
    const program = WEALTH_PROGRAM_MAP[input.programCode];
    if (!program) {
      throw new WealthDomainError('Select a valid wealth or digital assets program.', 400, 'INVALID_PROGRAM');
    }
    if (!VALID_VOLUME_BANDS.includes(input.intendedMonthlyVolumeBand)) {
      throw new WealthDomainError('Select a valid expected monthly volume band.', 400, 'VALIDATION_ERROR');
    }
    if (!VALID_FUNDING_CURRENCIES.includes(input.fundingCurrencyPreference)) {
      throw new WealthDomainError('Select a valid funding currency preference.', 400, 'VALIDATION_ERROR');
    }
    const cleanObjectives = (input.objectives || '').trim();
    if (cleanObjectives.length < 10 || cleanObjectives.length > 500) {
      throw new WealthDomainError(
        'Please describe your intended wealth or treasury objectives (10–500 characters).',
        400,
        'VALIDATION_ERROR'
      );
    }
    if (input.riskDisclosureAccepted !== true) {
      throw new WealthDomainError(
        `You must review and accept the ${program.name} risk disclosure (${program.disclosureVersion}) before applying.`,
        400,
        'RISK_DISCLOSURE_REQUIRED'
      );
    }

    const [kyc, profile, existingList] = await Promise.all([
      kycStore.getOrCreateProfile(userId),
      this.getInvestorProfile(userId),
      this.listUserEnrollments(userId),
    ]);

    if (!profile) {
      throw new WealthDomainError(
        'Complete your Investor Suitability & Risk Profile before submitting a wealth onboarding request.',
        400,
        'SUITABILITY_REQUIRED'
      );
    }

    if (KYC_TIER_ORDER[kyc.currentTier] < KYC_TIER_ORDER[program.minKycTierToApply]) {
      throw new WealthDomainError(
        `${program.name} requires ${program.minKycTierToApply.replace('_', ' ')} KYC or higher to apply. Your current tier is ${kyc.currentTier.replace('_', ' ')}.`,
        403,
        'KYC_TIER_INSUFFICIENT'
      );
    }

    const existing = existingList.find((e) => e.programCode === input.programCode) || null;
    if (
      existing &&
      (existing.status === WealthEnrollmentStatus.PENDING_COMPLIANCE ||
        existing.status === WealthEnrollmentStatus.APPROVED_PRE_ACCESS)
    ) {
      throw new WealthDomainError(
        existing.status === WealthEnrollmentStatus.APPROVED_PRE_ACCESS
          ? `You are already compliance-cleared for ${program.name}.`
          : `You already have an active compliance review pending for ${program.name}.`,
        409,
        'ENROLLMENT_ALREADY_EXISTS'
      );
    }

    const now = new Date().toISOString();
    const isResubmission = Boolean(existing);
    const record: WealthProgramEnrollmentEntity = {
      id: existing ? existing.id : CryptoService.generateId('wen', 10),
      reference: existing
        ? existing.reference
        : `BF-WLT-${CryptoService.generateId('', 4).replace(/^_/, '').toUpperCase()}`,
      userId,
      programCode: input.programCode,
      programName: program.name,
      status: WealthEnrollmentStatus.PENDING_COMPLIANCE,
      kycTierAtSubmission: kyc.currentTier,
      intendedMonthlyVolumeBand: input.intendedMonthlyVolumeBand,
      fundingCurrencyPreference: input.fundingCurrencyPreference,
      objectives: cleanObjectives,
      disclosureVersion: program.disclosureVersion,
      riskDisclosureAcceptedAt: now,
      reviewedBy: null,
      reviewedAt: null,
      reviewNotes: null,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
    };

    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO wealth_program_enrollments
           (id, reference, user_id, program_code, status, kyc_tier_at_submission, intended_monthly_volume_band, funding_currency_preference, objectives, disclosure_version, risk_disclosure_accepted_at, reviewed_by, reviewed_at, review_notes, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NULL, NULL, NULL, $12, $13)
         ON CONFLICT (user_id, program_code) DO UPDATE SET
           status = EXCLUDED.status,
           kyc_tier_at_submission = EXCLUDED.kyc_tier_at_submission,
           intended_monthly_volume_band = EXCLUDED.intended_monthly_volume_band,
           funding_currency_preference = EXCLUDED.funding_currency_preference,
           objectives = EXCLUDED.objectives,
           disclosure_version = EXCLUDED.disclosure_version,
           risk_disclosure_accepted_at = EXCLUDED.risk_disclosure_accepted_at,
           reviewed_by = NULL,
           reviewed_at = NULL,
           review_notes = NULL,
           updated_at = EXCLUDED.updated_at`,
        [
          record.id,
          record.reference,
          record.userId,
          record.programCode,
          record.status,
          record.kycTierAtSubmission,
          record.intendedMonthlyVolumeBand,
          record.fundingCurrencyPreference,
          record.objectives,
          record.disclosureVersion,
          record.riskDisclosureAcceptedAt,
          record.createdAt,
          record.updatedAt,
        ]
      );
    } else {
      this.memEnrollments.set(record.id, record);
    }

    await this.appendAuditLog({
      enrollmentId: record.id,
      userId,
      actor: `CUSTOMER:${userId}`,
      action: isResubmission ? 'RESUBMITTED' : 'SUBMITTED',
      previousStatus: existing ? existing.status : null,
      nextStatus: record.status,
      notes: `Disclosure ${record.disclosureVersion} accepted at ${kyc.currentTier}`,
    });

    return { enrollment: record, isResubmission };
  }

  public async listWatchlist(userId: string): Promise<WealthWatchlistItemEntity[]> {
    if (isDatabaseConfigured()) {
      const res = await query<WatchlistRow>(
        'SELECT * FROM wealth_watchlist_items WHERE user_id = $1 ORDER BY created_at DESC',
        [userId]
      );
      return res.rows.map(mapWatchlistRow);
    }
    return Array.from(this.memWatchlist.values())
      .filter((item) => item.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((item) => ({ ...item }));
  }

  public async addToWatchlist(
    userId: string,
    instrumentCode: string,
    rawNote?: string
  ): Promise<WealthWatchlistItemEntity> {
    const cleanCode = String(instrumentCode || '').trim().toUpperCase();
    if (!WEALTH_REFERENCE_MAP[cleanCode]) {
      throw new WealthDomainError('Reference instrument not found in catalog.', 404, 'INSTRUMENT_NOT_FOUND');
    }
    const cleanNote = rawNote && rawNote.trim() ? rawNote.trim().slice(0, 200) : null;
    const record: WealthWatchlistItemEntity = {
      userId,
      instrumentCode: cleanCode,
      note: cleanNote,
      createdAt: new Date().toISOString(),
    };

    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO wealth_watchlist_items (user_id, instrument_code, note, created_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, instrument_code) DO UPDATE SET
           note = EXCLUDED.note`,
        [record.userId, record.instrumentCode, record.note, record.createdAt]
      );
      return record;
    }

    this.memWatchlist.set(`${userId}:${cleanCode}`, record);
    return { ...record };
  }

  public async removeFromWatchlist(userId: string, instrumentCode: string): Promise<boolean> {
    const cleanCode = String(instrumentCode || '').trim().toUpperCase();
    if (isDatabaseConfigured()) {
      const res = await query(
        'DELETE FROM wealth_watchlist_items WHERE user_id = $1 AND instrument_code = $2',
        [userId, cleanCode]
      );
      return (res.rowCount || 0) > 0;
    }
    return this.memWatchlist.delete(`${userId}:${cleanCode}`);
  }

  public async getCustomerOverview(userId: string): Promise<UnifiedWealthOverviewResponse> {
    const [kyc, wallet, vaults, positions, loans, investorProfile, enrollments, watchlist] =
      await Promise.all([
        kycStore.getOrCreateProfile(userId),
        ledgerStore.findCustomerWallet(userId),
        savingsStore.listUserVaults(userId),
        investmentStore.listUserPositions(userId),
        loanStore.listUserLoans(userId),
        this.getInvestorProfile(userId),
        this.listUserEnrollments(userId),
        this.listWatchlist(userId),
      ]);

    const walletCashKobo = wallet ? wallet.balanceKobo : 0;
    const activeVaults = vaults.filter((v) => v.status === 'ACTIVE');
    const savingsVaultsKobo = activeVaults.reduce((sum, v) => sum + v.balanceKobo, 0);

    const activePositions = positions.filter((p) => p.status === 'ACTIVE');
    const fixedIncomePrincipalKobo = activePositions.reduce((sum, p) => sum + p.principalKobo, 0);
    const fixedIncomeExpectedYieldKobo = activePositions.reduce(
      (sum, p) => sum + p.expectedMaturityYieldKobo,
      0
    );
    const fixedIncomeRealizedYieldKobo = positions.reduce((sum, p) => sum + p.realizedYieldKobo, 0);

    const activeLoans = loans.filter((l) => l.status === 'ACTIVE');
    const activeLoanLiabilitiesKobo = activeLoans.reduce(
      (sum, l) => sum + l.totalOutstandingKobo,
      0
    );

    const totalAssetsKobo = walletCashKobo + savingsVaultsKobo + fixedIncomePrincipalKobo;
    const netWealthKobo = totalAssetsKobo - activeLoanLiabilitiesKobo;

    const pct = (part: number): number => {
      if (totalAssetsKobo <= 0 || part <= 0) return 0;
      return Math.round((part / totalAssetsKobo) * 1000) / 10;
    };

    const approvedGlobalFx = enrollments.some(
      (e) =>
        (e.programCode === WealthProgramCode.MULTI_CURRENCY_FX ||
          e.programCode === WealthProgramCode.GLOBAL_MARKETS) &&
        e.status === WealthEnrollmentStatus.APPROVED_PRE_ACCESS
    );
    const approvedDigital = enrollments.some(
      (e) =>
        e.programCode === WealthProgramCode.DIGITAL_ASSETS &&
        e.status === WealthEnrollmentStatus.APPROVED_PRE_ACCESS
    );

    const allocations: WealthAllocationSlice[] = [
      {
        sleeve: 'WALLET_CASH',
        label: 'NGN Wallet Liquidity',
        status: 'LIVE_NGN',
        amountKobo: walletCashKobo,
        sharePercent: pct(walletCashKobo),
        positionCount: wallet ? 1 : 0,
      },
      {
        sleeve: 'SAVINGS_VAULTS',
        label: 'NGN Savings Vaults',
        status: 'LIVE_NGN',
        amountKobo: savingsVaultsKobo,
        sharePercent: pct(savingsVaultsKobo),
        positionCount: activeVaults.length,
      },
      {
        sleeve: 'FIXED_INCOME',
        label: 'Regulated Fixed-Income Custody',
        status: 'LIVE_NGN',
        amountKobo: fixedIncomePrincipalKobo,
        sharePercent: pct(fixedIncomePrincipalKobo),
        positionCount: activePositions.length,
      },
      {
        sleeve: 'FUTURE_GLOBAL_FX',
        label: approvedGlobalFx
          ? 'Global Markets & Multi-Currency (Cleared)'
          : 'Global Markets & Multi-Currency (Gated)',
        status: 'COMPLIANCE_GATED',
        amountKobo: 0,
        sharePercent: 0,
        positionCount: 0,
      },
      {
        sleeve: 'FUTURE_DIGITAL_ASSETS',
        label: approvedDigital
          ? 'Regulated Digital Assets (Tier 3 Cleared)'
          : 'Regulated Digital Assets (Tier 3 Gated)',
        status: 'COMPLIANCE_GATED',
        amountKobo: 0,
        sharePercent: 0,
        positionCount: 0,
      },
    ];

    const indicativeEquivalents = INDICATIVE_FX_RATES.map((rate) => ({
      currency: rate.currency,
      symbol: rate.symbol,
      totalAssetsFormatted: formatIndicativeForeign(totalAssetsKobo, rate.ngnPerUnit, rate.symbol),
      netWealthFormatted: formatIndicativeForeign(netWealthKobo, rate.ngnPerUnit, rate.symbol),
      ngnPerUnit: rate.ngnPerUnit,
      asOfDate: rate.asOfDate,
      sourceLabel: rate.sourceLabel,
    }));

    return {
      kycTier: kyc.currentTier,
      hasActiveWallet: Boolean(wallet && wallet.status === 'ACTIVE'),
      portfolio: {
        walletCashKobo,
        savingsVaultsKobo,
        fixedIncomePrincipalKobo,
        fixedIncomeRealizedYieldKobo,
        fixedIncomeExpectedYieldKobo,
        totalAssetsKobo,
        activeLoanLiabilitiesKobo,
        netWealthKobo,
        allocations,
        indicativeEquivalents,
      },
      indicativeFxRates: INDICATIVE_FX_RATES,
      investorProfile,
      programs: WEALTH_PROGRAMS,
      enrollments,
      referenceCatalog: WEALTH_REFERENCE_CATALOG,
      watchlist,
    };
  }

  public async listAdminEnrollments(opts?: {
    status?: string;
    programCode?: string;
  }): Promise<AdminWealthQueueResponse> {
    let rows: WealthProgramEnrollmentEntity[];
    if (isDatabaseConfigured()) {
      const res = await query<EnrollmentRow>(
        'SELECT * FROM wealth_program_enrollments ORDER BY updated_at DESC LIMIT 200'
      );
      rows = res.rows.map(mapEnrollmentRow);
    } else {
      rows = Array.from(this.memEnrollments.values())
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .map((r) => ({ ...r }));
    }

    const enriched = await Promise.all(
      rows.map(async (item) => {
        const [user, kyc, profile] = await Promise.all([
          userStore.findById(item.userId),
          kycStore.getOrCreateProfile(item.userId),
          this.getInvestorProfile(item.userId),
        ]);
        return {
          ...item,
          customerName: user ? `${user.firstName} ${user.lastName}` : 'Unknown Customer',
          customerEmail: user?.email || '',
          currentKycTier: kyc.currentTier,
          suitabilityRiskLabel: profile?.riskProfileLabel || null,
          pepDeclaration: profile?.pepDeclaration || false,
        };
      })
    );

    const summary = {
      total: enriched.length,
      pendingCompliance: enriched.filter((e) => e.status === WealthEnrollmentStatus.PENDING_COMPLIANCE)
        .length,
      approvedPreAccess: enriched.filter((e) => e.status === WealthEnrollmentStatus.APPROVED_PRE_ACCESS)
        .length,
      resubmissionRequired: enriched.filter(
        (e) => e.status === WealthEnrollmentStatus.RESUBMISSION_REQUIRED
      ).length,
      declined: enriched.filter((e) => e.status === WealthEnrollmentStatus.DECLINED).length,
      pepFlagged: enriched.filter((e) => e.pepDeclaration).length,
    };

    const filtered = enriched.filter((item) => {
      if (opts?.status && opts.status !== 'ALL' && item.status !== opts.status) return false;
      if (opts?.programCode && opts.programCode !== 'ALL' && item.programCode !== opts.programCode) {
        return false;
      }
      return true;
    });

    return { summary, enrollments: filtered };
  }

  public async reviewEnrollment(
    enrollmentId: string,
    input: { decision: WealthReviewDecision; notes?: string },
    actor: string
  ): Promise<WealthProgramEnrollmentEntity> {
    const existing = await this.findEnrollmentById(enrollmentId);
    if (!existing) {
      throw new WealthDomainError('Wealth onboarding enrollment not found.', 404, 'ENROLLMENT_NOT_FOUND');
    }

    if (existing.status === WealthEnrollmentStatus.APPROVED_PRE_ACCESS) {
      throw new WealthDomainError(
        'This enrollment is already compliance-approved for pre-access.',
        409,
        'ALREADY_APPROVED'
      );
    }

    const cleanNotes = (input.notes || '').trim().slice(0, 800);
    if (
      (input.decision === WealthReviewDecision.REQUEST_RESUBMISSION ||
        input.decision === WealthReviewDecision.DECLINE) &&
      cleanNotes.length < 10
    ) {
      throw new WealthDomainError(
        'Compliance decision notes (at least 10 characters) are required when requesting resubmission or declining.',
        400,
        'NOTES_REQUIRED'
      );
    }

    const program = WEALTH_PROGRAM_MAP[existing.programCode];
    const kyc = await kycStore.getOrCreateProfile(existing.userId);

    if (
      input.decision === WealthReviewDecision.APPROVE_PRE_ACCESS &&
      KYC_TIER_ORDER[kyc.currentTier] < KYC_TIER_ORDER[program.minKycTierForApproval]
    ) {
      throw new WealthDomainError(
        `${program.name} requires verified ${program.minKycTierForApproval.replace('_', ' ')} KYC before final compliance approval. Customer is currently ${kyc.currentTier.replace('_', ' ')}.`,
        409,
        'KYC_TIER_3_REQUIRED_FOR_APPROVAL'
      );
    }

    const nextStatus =
      input.decision === WealthReviewDecision.APPROVE_PRE_ACCESS
        ? WealthEnrollmentStatus.APPROVED_PRE_ACCESS
        : input.decision === WealthReviewDecision.REQUEST_RESUBMISSION
          ? WealthEnrollmentStatus.RESUBMISSION_REQUIRED
          : WealthEnrollmentStatus.DECLINED;

    const now = new Date().toISOString();
    const updated: WealthProgramEnrollmentEntity = {
      ...existing,
      status: nextStatus,
      reviewedBy: actor,
      reviewedAt: now,
      reviewNotes: cleanNotes || null,
      updatedAt: now,
    };

    if (isDatabaseConfigured()) {
      await query(
        `UPDATE wealth_program_enrollments
            SET status = $2,
                reviewed_by = $3,
                reviewed_at = $4,
                review_notes = $5,
                updated_at = $6
          WHERE id = $1`,
        [
          updated.id,
          updated.status,
          updated.reviewedBy,
          updated.reviewedAt,
          updated.reviewNotes,
          updated.updatedAt,
        ]
      );
    } else {
      this.memEnrollments.set(updated.id, updated);
    }

    await this.appendAuditLog({
      enrollmentId: updated.id,
      userId: updated.userId,
      actor,
      action: input.decision,
      previousStatus: existing.status,
      nextStatus: updated.status,
      notes: cleanNotes || null,
    });

    return updated;
  }

  public async getCustomerAnalytics(
    userId: string,
    range: AnalyticsTimeRange = '30D'
  ): Promise<CustomerWealthAnalyticsResponse> {
    const now = new Date();
    const todayUtcEnd = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0)
    );

    const buildBuckets = (): Array<{ startMs: number; endMs: number; label: string; dateIso: string }> => {
      const buckets: Array<{ startMs: number; endMs: number; label: string; dateIso: string }> = [];
      const dayMs = 86_400_000;
      const fmtShort = (d: Date, withYear = false) =>
        d.toLocaleDateString('en-US', {
          month: 'short',
          day: withYear ? undefined : 'numeric',
          year: withYear ? '2-digit' : undefined,
          timeZone: 'UTC',
        });

      if (range === '7D' || range === '30D') {
        const days = range === '7D' ? 7 : 30;
        const startMs = todayUtcEnd.getTime() - days * dayMs;
        for (let i = 0; i < days; i += 1) {
          const bStart = startMs + i * dayMs;
          const bEnd = bStart + dayMs;
          const d = new Date(bStart);
          buckets.push({
            startMs: bStart,
            endMs: bEnd,
            label: fmtShort(d),
            dateIso: d.toISOString().slice(0, 10),
          });
        }
        return buckets;
      }

      if (range === '90D') {
        const count = 30; // 30 buckets x 3 days = 90 days ending today
        const spanMs = 3 * dayMs;
        const startMs = todayUtcEnd.getTime() - count * spanMs;
        for (let i = 0; i < count; i += 1) {
          const bStart = startMs + i * spanMs;
          const bEnd = bStart + spanMs;
          const labelDate = new Date(bEnd - dayMs);
          buckets.push({
            startMs: bStart,
            endMs: bEnd,
            label: fmtShort(labelDate),
            dateIso: labelDate.toISOString().slice(0, 10),
          });
        }
        return buckets;
      }

      // 1Y: 12 monthly buckets ending on current month
      for (let offset = 11; offset >= 0; offset -= 1) {
        const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
        const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset + 1, 1));
        const endMs = offset === 0 ? todayUtcEnd.getTime() : nextMonth.getTime();
        buckets.push({
          startMs: monthStart.getTime(),
          endMs,
          label: fmtShort(monthStart, true),
          dateIso: monthStart.toISOString().slice(0, 10),
        });
      }
      return buckets;
    };

    const buckets = buildBuckets();
    const periodStartIso = new Date(buckets[0].startMs).toISOString();
    const periodEndIso = new Date(buckets[buckets.length - 1].endMs).toISOString();

    const [wallet, vaults, periodLedger, positions, events] = await Promise.all([
      ledgerStore.findCustomerWallet(userId),
      savingsStore.listUserVaults(userId),
      ledgerStore.listCustomerPeriodStatement(userId, periodStartIso, periodEndIso),
      investmentStore.listUserPositions(userId),
      investmentStore.listUserEvents(userId, 100),
    ]);

    const toNgn = (kobo: number): number => Math.round(kobo) / 100;

    // 1. Build authoritative Wallet Balance & Cash Flow timeline
    const openingWalletKobo = periodLedger ? periodLedger.openingBalanceKobo : 0;
    const ledgerEntries = periodLedger ? periodLedger.entries : [];
    let runningWalletKobo = openingWalletKobo;
    let entryCursor = 0;
    let totalPeriodInflowKobo = 0;
    let totalPeriodOutflowKobo = 0;
    let totalTransactionsInPeriod = 0;

    const walletTimeline: WalletTimelinePoint[] = buckets.map((bucket, idx) => {
      let inflowKobo = 0;
      let outflowKobo = 0;
      let txCount = 0;

      while (entryCursor < ledgerEntries.length) {
        const entry = ledgerEntries[entryCursor];
        const ts = new Date(entry.postedAt).getTime();
        if (ts >= bucket.endMs) break;
        if (ts >= bucket.startMs) {
          if (entry.direction === EntryDirection.CREDIT) {
            inflowKobo += entry.amountKobo;
          } else {
            outflowKobo += entry.amountKobo;
          }
          runningWalletKobo = entry.balanceAfterKobo;
          txCount += 1;
        }
        entryCursor += 1;
      }

      if (idx === buckets.length - 1 && wallet) {
        runningWalletKobo = wallet.balanceKobo;
      }

      totalPeriodInflowKobo += inflowKobo;
      totalPeriodOutflowKobo += outflowKobo;
      totalTransactionsInPeriod += txCount;

      return {
        dateIso: bucket.dateIso,
        label: bucket.label,
        walletBalanceKobo: runningWalletKobo,
        walletBalanceNgn: toNgn(runningWalletKobo),
        inflowKobo,
        inflowNgn: toNgn(inflowKobo),
        outflowKobo,
        outflowNgn: toNgn(outflowKobo),
        txCount,
      };
    });

    // 2. Build authoritative Investment Portfolio Growth timeline
    const positionMap = new Map(positions.map((p) => [p.id, p]));
    const chronoEvents = [...events].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );

    let runningPrincipalKobo = 0;
    let runningYieldKobo = 0;
    let evCursor = 0;

    const applyInvestmentEvent = (ev: (typeof chronoEvents)[number]) => {
      if (ev.eventType === InvestmentEventType.SUBSCRIPTION) {
        runningPrincipalKobo += ev.amountKobo;
      } else if (ev.eventType === InvestmentEventType.YIELD_DISTRIBUTION) {
        runningYieldKobo += ev.amountKobo;
      } else if (ev.eventType === InvestmentEventType.REDEMPTION) {
        const pos = positionMap.get(ev.positionId);
        const principalReleased = pos ? pos.principalKobo : ev.amountKobo;
        runningPrincipalKobo = Math.max(0, runningPrincipalKobo - principalReleased);
      }
    };

    // Replay events prior to period start
    while (evCursor < chronoEvents.length) {
      const ts = new Date(chronoEvents[evCursor].createdAt).getTime();
      if (ts >= buckets[0].startMs) break;
      applyInvestmentEvent(chronoEvents[evCursor]);
      evCursor += 1;
    }

    const periodStartPortfolioKobo = runningPrincipalKobo + runningYieldKobo;

    const activePositions = positions.filter((p) => p.status === InvestmentPositionStatus.ACTIVE);
    const liveActivePrincipalKobo = activePositions.reduce((s, p) => s + p.principalKobo, 0);
    const liveRealizedYieldKobo = positions.reduce((s, p) => s + p.realizedYieldKobo, 0);
    const liveExpectedYieldKobo = activePositions.reduce(
      (s, p) => s + p.expectedMaturityYieldKobo,
      0
    );

    const investmentTimeline: InvestmentGrowthPoint[] = buckets.map((bucket, idx) => {
      while (evCursor < chronoEvents.length) {
        const ts = new Date(chronoEvents[evCursor].createdAt).getTime();
        if (ts >= bucket.endMs) break;
        applyInvestmentEvent(chronoEvents[evCursor]);
        evCursor += 1;
      }

      if (idx === buckets.length - 1) {
        runningPrincipalKobo = liveActivePrincipalKobo;
        runningYieldKobo = liveRealizedYieldKobo;
      }

      const totalPortfolioKobo = runningPrincipalKobo + runningYieldKobo;
      return {
        dateIso: bucket.dateIso,
        label: bucket.label,
        investedPrincipalKobo: runningPrincipalKobo,
        investedPrincipalNgn: toNgn(runningPrincipalKobo),
        cumulativeYieldKobo: runningYieldKobo,
        cumulativeYieldNgn: toNgn(runningYieldKobo),
        totalPortfolioKobo,
        totalPortfolioNgn: toNgn(totalPortfolioKobo),
      };
    });

    // 3. Asset class breakdown for active positions
    const classLabels: Record<InvestmentAssetClass, string> = {
      [InvestmentAssetClass.MONEY_MARKET]: 'Money Market',
      [InvestmentAssetClass.TREASURY_BILL]: 'Treasury Bills',
      [InvestmentAssetClass.SOVEREIGN_BOND]: 'Sovereign Bonds',
      [InvestmentAssetClass.COMMERCIAL_PAPER]: 'Commercial Paper',
    };

    const investmentBreakdown: InvestmentAssetBreakdownPoint[] = (
      Object.values(InvestmentAssetClass) as InvestmentAssetClass[]
    ).map((assetClass) => {
      const matchingActive = activePositions.filter((p) => p.assetClass === assetClass);
      const matchingAll = positions.filter((p) => p.assetClass === assetClass);
      const principalKobo = matchingActive.reduce((s, p) => s + p.principalKobo, 0);
      const realizedYieldKobo = matchingAll.reduce((s, p) => s + p.realizedYieldKobo, 0);
      const expectedYieldKobo = matchingActive.reduce(
        (s, p) => s + p.expectedMaturityYieldKobo,
        0
      );
      return {
        assetClass,
        label: classLabels[assetClass],
        principalKobo,
        principalNgn: toNgn(principalKobo),
        realizedYieldKobo,
        expectedYieldKobo,
        positionCount: matchingActive.length,
      };
    });

    const currentWalletKobo = wallet ? wallet.balanceKobo : 0;
    const savingsVaultsKobo = vaults
      .filter((v) => v.status === 'ACTIVE')
      .reduce((s, v) => s + v.balanceKobo, 0);
    const currentPortfolioValueKobo = liveActivePrincipalKobo + liveRealizedYieldKobo;

    return {
      range,
      generatedAt: now.toISOString(),
      hasActiveWallet: Boolean(wallet && wallet.status === 'ACTIVE'),
      summary: {
        periodStartWalletKobo: openingWalletKobo,
        currentWalletKobo,
        walletNetChangeKobo: currentWalletKobo - openingWalletKobo,
        totalPeriodInflowKobo,
        totalPeriodOutflowKobo,
        savingsVaultsKobo,
        currentInvestedPrincipalKobo: liveActivePrincipalKobo,
        totalRealizedYieldKobo: liveRealizedYieldKobo,
        expectedMaturityYieldKobo: liveExpectedYieldKobo,
        currentPortfolioValueKobo,
        portfolioPeriodChangeKobo: currentPortfolioValueKobo - periodStartPortfolioKobo,
        activePositionCount: activePositions.length,
        totalTransactionsInPeriod,
      },
      walletTimeline,
      investmentTimeline,
      investmentBreakdown,
    };
  }

  public resetForTests(): void {
    if (process.env.NODE_ENV === 'production') return;
    this.memProfiles.clear();
    this.memEnrollments.clear();
    this.memWatchlist.clear();
    this.memAuditLogs.length = 0;
  }
}

export const wealthStore = new WealthStoreService();
