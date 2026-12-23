/**
 * Beyond Financials - Capital Markets & Internal Ledger Investments Engine (Phase 7 / 7A)
 *
 * Execution Safeguard (Phase 7A):
 * - Customer subscriptions and self-service redemptions are DISABLED BY DEFAULT unless
 *   `CAPITAL_MARKETS_EXECUTION_ENABLED === 'true'` is explicitly configured.
 * - Rejects blocked requests with HTTP 503 before any wallet debit, position creation, or
 *   ledger journal posting while preserving read-only historical portfolio views and admin
 *   Treasury reconciliation.
 *
 * Accounting & Risk Guarantees (when internal ledger records exist or testing mode is enabled):
 * - 1:1 Internal Principal Custody Invariant:
 *     SUM(investment_positions.principal_kobo WHERE status = 'ACTIVE') === SYS_INVESTMENT_CUSTODY_NGN.balance_kobo
 * - Balanced Double-Entry Postings:
 *     - Subscribe:        DEBIT Customer Wallet / CREDIT SYS_INVESTMENT_CUSTODY_NGN
 *     - Yield Payout:     DEBIT SYS_INVESTMENT_YIELD_EXPENSE_NGN / CREDIT Customer Wallet
 *     - Redeem:           DEBIT SYS_INVESTMENT_CUSTODY_NGN (+ DEBIT SYS_INVESTMENT_YIELD_EXPENSE_NGN if yield > 0) /
 *                         CREDIT Customer Wallet (+ CREDIT SYS_FEE_INCOME_NGN if earlyExitFee > 0)
 * - Enforces active NGN wallet, KYC tier eligibility, KYC daily outgoing spend limits,
 *   mandatory risk-disclosure acceptance, explicit early-exit fee confirmation, strict ownership, and idempotency.
 */

import crypto from 'crypto';
import { isDatabaseConfigured, query } from '../db/pool';
import { CryptoService } from './cryptoService';
import { ledgerStore, assertPositiveIntegerKobo } from './ledgerStore';
import { kycStore } from './kycStore';
import { leadStore } from './leadStore';
import { KYC_TIER_LIMITS, KycTier } from '../types/kyc';
import {
  EntryDirection,
  JournalLineInput,
  LedgerAccountStatus,
  LedgerTransactionType,
  SYSTEM_ACCOUNT_CODES,
} from '../types/ledger';
import {
  AdminInvestmentsSummary,
  CapitalMarketsExecutionMode,
  CapitalMarketsExecutionStatus,
  CustomerInvestmentsOverviewResponse,
  INVESTMENT_CATALOG,
  INVESTMENT_INSTRUMENT_MAP,
  InvestmentAssetClass,
  InvestmentEventEntity,
  InvestmentEventType,
  InvestmentPositionEntity,
  InvestmentPositionStatus,
  InvestmentRiskRating,
  computeEarlyExitFeeKobo,
  computeExpectedYieldKobo,
} from '../types/investments';

/**
 * Server-enforced execution-readiness safeguard.
 * Defaults strictly to FALSE so customers cannot debit wallets or create internal-ledger
 * investment positions while external broker, exchange, and regulated custody rails are unconnected.
 */
export function isCapitalMarketsExecutionEnabled(): boolean {
  return process.env.CAPITAL_MARKETS_EXECUTION_ENABLED === 'true';
}

export function getCapitalMarketsExecutionStatus(): CapitalMarketsExecutionStatus {
  const enabled = isCapitalMarketsExecutionEnabled();
  return {
    liveExecutionEnabled: enabled,
    subscriptionsEnabled: enabled,
    redemptionsEnabled: enabled,
    executionMode: enabled
      ? CapitalMarketsExecutionMode.INTERNAL_LEDGER_ENABLED
      : CapitalMarketsExecutionMode.INTERNAL_LEDGER_PRELAUNCH,
    externalBrokerConnected: false,
    ngxFmdqConnected: false,
    secCscsCustodyConnected: false,
    dmoAuctionConnected: false,
    externalSettlementConnected: false,
    statusHeadline: enabled
      ? 'Internal Ledger Mode Enabled — External Execution Disconnected'
      : 'Subscriptions Not Available Yet — External Execution Not Connected',
    statusNotice: enabled
      ? 'Internal ledger testing mode is explicitly enabled. External broker execution, NGX/FMDQ execution, SEC/CSCS depository custody, DMO auction participation, and independent external custody remain disconnected. Internal ledger entries are not proof of externally held securities.'
      : 'New investment subscriptions are disabled because external broker execution, NGX/FMDQ execution, SEC/CSCS depository custody, DMO auction participation, and independent external custody are not connected. Catalog figures are illustrative reference specifications only.',
    redemptionNotice: enabled
      ? 'Self-service internal-ledger redemption is enabled in explicit internal-ledger mode. External market settlement is not connected.'
      : 'Self-service investment redemption is currently unavailable because external settlement and custody rails are not connected. Any historical internal-ledger records remain preserved read-only; contact Treasury operations for manual reconciliation.',
  };
}

const KYC_TIER_ORDER: Record<KycTier, number> = {
  [KycTier.TIER_0]: 0,
  [KycTier.TIER_1]: 1,
  [KycTier.TIER_2]: 2,
  [KycTier.TIER_3]: 3,
};

interface InvestmentPositionRow {
  id: string;
  reference: string;
  user_id: string;
  wallet_account_id: string;
  instrument_code: string;
  instrument_name: string;
  asset_class: string;
  risk_rating: string;
  status: string;
  currency: string;
  principal_kobo: string | number;
  indicative_apy_bps: number;
  tenor_days: number;
  early_exit_fee_bps: number;
  expected_maturity_yield_kobo: string | number;
  realized_yield_kobo: string | number;
  early_exit_fee_kobo: string | number;
  net_payout_kobo: string | number | null;
  risk_disclosure_accepted_at: Date | string;
  subscription_transaction_id: string;
  redemption_transaction_id: string | null;
  maturity_date: Date | string | null;
  redeemed_at: Date | string | null;
  idempotency_key: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface InvestmentEventRow {
  id: string;
  position_id: string;
  user_id: string;
  event_type: string;
  ledger_transaction_id: string;
  amount_kobo: string | number;
  fee_kobo: string | number;
  notes: string;
  created_by: string;
  created_at: Date | string;
}

function toIso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapPositionRow(row: InvestmentPositionRow): InvestmentPositionEntity {
  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    walletAccountId: row.wallet_account_id,
    instrumentCode: row.instrument_code,
    instrumentName: row.instrument_name,
    assetClass: row.asset_class as InvestmentAssetClass,
    riskRating: row.risk_rating as InvestmentRiskRating,
    status: row.status as InvestmentPositionStatus,
    currency: 'NGN',
    principalKobo: Number(row.principal_kobo),
    indicativeApyBps: Number(row.indicative_apy_bps),
    tenorDays: Number(row.tenor_days),
    earlyExitFeeBps: Number(row.early_exit_fee_bps),
    expectedMaturityYieldKobo: Number(row.expected_maturity_yield_kobo),
    realizedYieldKobo: Number(row.realized_yield_kobo),
    earlyExitFeeKobo: Number(row.early_exit_fee_kobo),
    netPayoutKobo: row.net_payout_kobo !== null ? Number(row.net_payout_kobo) : null,
    riskDisclosureAcceptedAt: toIso(row.risk_disclosure_accepted_at)!,
    subscriptionTransactionId: row.subscription_transaction_id,
    redemptionTransactionId: row.redemption_transaction_id,
    maturityDate: toIso(row.maturity_date),
    redeemedAt: toIso(row.redeemed_at),
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

function mapEventRow(row: InvestmentEventRow): InvestmentEventEntity {
  return {
    id: row.id,
    positionId: row.position_id,
    userId: row.user_id,
    eventType: row.event_type as InvestmentEventType,
    ledgerTransactionId: row.ledger_transaction_id,
    amountKobo: Number(row.amount_kobo),
    feeKobo: Number(row.fee_kobo),
    notes: row.notes,
    createdBy: row.created_by,
    createdAt: toIso(row.created_at)!,
  };
}

function generatePositionReference(): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `BF-INV-${stamp}-${rand}`;
}

export class InvestmentDomainError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

class InvestmentStoreService {
  private memPositions = new Map<string, InvestmentPositionEntity>();
  private memEvents: InvestmentEventEntity[] = [];
  private memIdempotency = new Map<string, string>();

  public async findPositionById(positionId: string): Promise<InvestmentPositionEntity | null> {
    if (isDatabaseConfigured()) {
      const res = await query<InvestmentPositionRow>(
        `SELECT * FROM investment_positions WHERE id = $1`,
        [positionId]
      );
      return res.rows[0] ? mapPositionRow(res.rows[0]) : null;
    }
    const found = this.memPositions.get(positionId);
    return found ? { ...found } : null;
  }

  public async listUserPositions(userId: string): Promise<InvestmentPositionEntity[]> {
    if (isDatabaseConfigured()) {
      const res = await query<InvestmentPositionRow>(
        `SELECT * FROM investment_positions
          WHERE user_id = $1
          ORDER BY created_at DESC`,
        [userId]
      );
      return res.rows.map(mapPositionRow);
    }
    return Array.from(this.memPositions.values())
      .filter((p) => p.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((p) => ({ ...p }));
  }

  public async listPositionEvents(positionId: string): Promise<InvestmentEventEntity[]> {
    if (isDatabaseConfigured()) {
      const res = await query<InvestmentEventRow>(
        `SELECT * FROM investment_events
          WHERE position_id = $1
          ORDER BY created_at DESC`,
        [positionId]
      );
      return res.rows.map(mapEventRow);
    }
    return this.memEvents
      .filter((e) => e.positionId === positionId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((e) => ({ ...e }));
  }

  public async listUserEvents(userId: string, limit = 25): Promise<InvestmentEventEntity[]> {
    const safeLimit = Math.min(Math.max(1, limit), 100);
    if (isDatabaseConfigured()) {
      const res = await query<InvestmentEventRow>(
        `SELECT * FROM investment_events
          WHERE user_id = $1
          ORDER BY created_at DESC
          LIMIT $2`,
        [userId, safeLimit]
      );
      return res.rows.map(mapEventRow);
    }
    return this.memEvents
      .filter((e) => e.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, safeLimit)
      .map((e) => ({ ...e }));
  }

  public async getCustomerOverview(userId: string): Promise<CustomerInvestmentsOverviewResponse> {
    const [wallet, kyc, positions, recentEvents] = await Promise.all([
      ledgerStore.findCustomerWallet(userId),
      kycStore.getOrCreateProfile(userId),
      this.listUserPositions(userId),
      this.listUserEvents(userId, 20),
    ]);

    const tierLimits = KYC_TIER_LIMITS[kyc.currentTier];
    const dailyUsedKobo = wallet ? await ledgerStore.getDailyOutgoingSpendKobo(wallet.id) : 0;
    const dailyCapKobo = tierLimits.dailyTransactionLimitNgn * 100;

    const allocationByAssetClassKobo: Record<InvestmentAssetClass, number> = {
      [InvestmentAssetClass.TREASURY_BILL]: 0,
      [InvestmentAssetClass.MONEY_MARKET]: 0,
      [InvestmentAssetClass.SOVEREIGN_BOND]: 0,
      [InvestmentAssetClass.COMMERCIAL_PAPER]: 0,
    };

    let totalActivePrincipalKobo = 0;
    let totalRealizedYieldKobo = 0;
    let totalExpectedMaturityYieldKobo = 0;

    for (const pos of positions) {
      totalRealizedYieldKobo += pos.realizedYieldKobo;
      if (pos.status === InvestmentPositionStatus.ACTIVE) {
        totalActivePrincipalKobo += pos.principalKobo;
        totalExpectedMaturityYieldKobo += pos.expectedMaturityYieldKobo;
        allocationByAssetClassKobo[pos.assetClass] += pos.principalKobo;
      }
    }

    return {
      executionStatus: getCapitalMarketsExecutionStatus(),
      hasActiveWallet: Boolean(wallet && wallet.status === LedgerAccountStatus.ACTIVE),
      kycTier: kyc.currentTier,
      walletBalanceKobo: wallet ? Math.max(0, wallet.balanceKobo - wallet.holdKobo) : 0,
      dailyOutgoingRemainingKobo: Math.max(0, dailyCapKobo - dailyUsedKobo),
      totalActivePrincipalKobo,
      totalRealizedYieldKobo,
      totalExpectedMaturityYieldKobo,
      allocationByAssetClassKobo,
      catalog: [...INVESTMENT_CATALOG],
      positions,
      recentEvents,
    };
  }

  public async subscribe(
    userId: string,
    input: {
      instrumentCode: string;
      principalKobo: number;
      riskDisclosureAccepted: boolean;
      idempotencyKey?: string;
    }
  ): Promise<{ position: InvestmentPositionEntity; idempotentReplay: boolean }> {
    if (!isCapitalMarketsExecutionEnabled()) {
      throw new InvestmentDomainError(
        'Investment subscriptions are currently unavailable because external broker execution, settlement, and independent custody arrangements are not yet connected. Your NGN wallet was not debited.',
        503,
        'INVESTMENT_EXECUTION_UNAVAILABLE'
      );
    }

    const instrument = INVESTMENT_INSTRUMENT_MAP[input.instrumentCode.trim().toUpperCase()];
    if (!instrument) {
      throw new InvestmentDomainError(
        'Selected capital markets instrument is not available.',
        400,
        'UNKNOWN_INSTRUMENT'
      );
    }

    if (input.riskDisclosureAccepted !== true) {
      throw new InvestmentDomainError(
        'You must acknowledge the instrument risk disclosure before subscribing.',
        400,
        'RISK_DISCLOSURE_REQUIRED'
      );
    }

    const principalKobo = assertPositiveIntegerKobo(input.principalKobo, 'Investment amount');

    // Scoped idempotency replay check
    const scopedIdemKey = input.idempotencyKey?.trim()
      ? `inv_sub:${userId}:${input.idempotencyKey.trim().slice(0, 120)}`
      : undefined;

    if (scopedIdemKey) {
      const existing = await this.findPositionByIdempotencyKey(scopedIdemKey);
      if (existing) {
        return { position: existing, idempotentReplay: true };
      }
    }

    // Verify KYC tier eligibility and active NGN wallet
    const [wallet, kyc] = await Promise.all([
      ledgerStore.findCustomerWallet(userId),
      kycStore.getOrCreateProfile(userId),
    ]);

    if (!wallet || wallet.status !== LedgerAccountStatus.ACTIVE) {
      throw new InvestmentDomainError(
        'Activate your NGN wallet before subscribing to capital market instruments.',
        403,
        'WALLET_REQUIRED'
      );
    }

    if (KYC_TIER_ORDER[kyc.currentTier] < KYC_TIER_ORDER[instrument.minKycTier]) {
      throw new InvestmentDomainError(
        `${instrument.name} requires ${instrument.minKycTier.replace('_', ' ')} KYC verification.`,
        403,
        'KYC_TIER_INSUFFICIENT'
      );
    }

    if (principalKobo < instrument.minInvestmentKobo) {
      throw new InvestmentDomainError(
        `Minimum subscription for ${instrument.name} is ₦${(instrument.minInvestmentKobo / 100).toLocaleString('en-NG')}.`,
        400,
        'AMOUNT_BELOW_MINIMUM'
      );
    }
    if (principalKobo > instrument.maxInvestmentKobo) {
      throw new InvestmentDomainError(
        `Maximum subscription for ${instrument.name} is ₦${(instrument.maxInvestmentKobo / 100).toLocaleString('en-NG')}.`,
        400,
        'AMOUNT_ABOVE_MAXIMUM'
      );
    }

    // Enforce KYC tier single & daily outgoing spend caps
    const tierLimits = KYC_TIER_LIMITS[kyc.currentTier];
    const singleLimitKobo = tierLimits.singleTransactionLimitNgn * 100;
    const dailyLimitKobo = tierLimits.dailyTransactionLimitNgn * 100;
    if (principalKobo > singleLimitKobo) {
      throw new InvestmentDomainError(
        `Subscription exceeds your ${kyc.currentTier.replace('_', ' ')} single-transaction limit of ₦${tierLimits.singleTransactionLimitNgn.toLocaleString('en-NG')}.`,
        422,
        'KYC_LIMIT_EXCEEDED'
      );
    }

    const dailyUsedKobo = await ledgerStore.getDailyOutgoingSpendKobo(wallet.id);
    if (dailyUsedKobo + principalKobo > dailyLimitKobo) {
      throw new InvestmentDomainError(
        `Subscription would exceed your ${kyc.currentTier.replace('_', ' ')} daily outgoing limit of ₦${tierLimits.dailyTransactionLimitNgn.toLocaleString('en-NG')}.`,
        422,
        'KYC_LIMIT_EXCEEDED'
      );
    }

    const availableKobo = Math.max(0, wallet.balanceKobo - wallet.holdKobo);
    if (availableKobo < principalKobo) {
      throw new InvestmentDomainError(
        'Insufficient available NGN wallet balance for this investment subscription.',
        422,
        'INSUFFICIENT_FUNDS'
      );
    }

    const custodyAccount = await ledgerStore.getSystemAccountByCode(
      SYSTEM_ACCOUNT_CODES.INVESTMENT_CUSTODY_NGN
    );

    const positionId = CryptoService.generateId('inv');
    const reference = generatePositionReference();
    const now = new Date();
    const nowIso = now.toISOString();
    const maturityDate =
      instrument.tenorDays > 0
        ? new Date(now.getTime() + instrument.tenorDays * 24 * 60 * 60 * 1000).toISOString()
        : null;
    const expectedMaturityYieldKobo = computeExpectedYieldKobo(
      principalKobo,
      instrument.indicativeApyBps,
      instrument.tenorDays
    );

    const journal = await ledgerStore.postBalancedJournal({
      transactionType: LedgerTransactionType.INVESTMENT_SUBSCRIPTION,
      amountKobo: principalKobo,
      feeKobo: 0,
      narration: `${instrument.name} subscription (${reference})`,
      initiatedBy: userId,
      idempotencyKey: scopedIdemKey ? `led:${scopedIdemKey}` : undefined,
      metadata: {
        positionId,
        reference,
        instrumentCode: instrument.code,
        assetClass: instrument.assetClass,
      },
      lines: [
        {
          accountId: wallet.id,
          direction: EntryDirection.DEBIT,
          amountKobo: principalKobo,
          narration: `Invested in ${instrument.name} (${reference})`,
        },
        {
          accountId: custodyAccount.id,
          direction: EntryDirection.CREDIT,
          amountKobo: principalKobo,
          narration: `Capital markets custody allocation for ${reference}`,
        },
      ],
    });

    const entity: InvestmentPositionEntity = {
      id: positionId,
      reference,
      userId,
      walletAccountId: wallet.id,
      instrumentCode: instrument.code,
      instrumentName: instrument.name,
      assetClass: instrument.assetClass,
      riskRating: instrument.riskRating,
      status: InvestmentPositionStatus.ACTIVE,
      currency: 'NGN',
      principalKobo,
      indicativeApyBps: instrument.indicativeApyBps,
      tenorDays: instrument.tenorDays,
      earlyExitFeeBps: instrument.earlyExitFeeBps,
      expectedMaturityYieldKobo,
      realizedYieldKobo: 0,
      earlyExitFeeKobo: 0,
      netPayoutKobo: null,
      riskDisclosureAcceptedAt: nowIso,
      subscriptionTransactionId: journal.transaction.id,
      redemptionTransactionId: null,
      maturityDate,
      redeemedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const eventEntity: InvestmentEventEntity = {
      id: CryptoService.generateId('ive'),
      positionId,
      userId,
      eventType: InvestmentEventType.SUBSCRIPTION,
      ledgerTransactionId: journal.transaction.id,
      amountKobo: principalKobo,
      feeKobo: 0,
      notes: `Subscribed to ${instrument.name} (${(instrument.indicativeApyBps / 100).toFixed(2)}% p.a. indicative)`,
      createdBy: userId,
      createdAt: nowIso,
    };

    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO investment_positions (
          id, reference, user_id, wallet_account_id, instrument_code, instrument_name,
          asset_class, risk_rating, status, currency, principal_kobo, indicative_apy_bps,
          tenor_days, early_exit_fee_bps, expected_maturity_yield_kobo, realized_yield_kobo,
          early_exit_fee_kobo, net_payout_kobo, risk_disclosure_accepted_at,
          subscription_transaction_id, maturity_date, idempotency_key, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, 'NGN', $10, $11,
          $12, $13, $14, 0,
          0, NULL, $15,
          $16, $17, $18, $19, $19
        )`,
        [
          entity.id,
          entity.reference,
          entity.userId,
          entity.walletAccountId,
          entity.instrumentCode,
          entity.instrumentName,
          entity.assetClass,
          entity.riskRating,
          entity.status,
          entity.principalKobo,
          entity.indicativeApyBps,
          entity.tenorDays,
          entity.earlyExitFeeBps,
          entity.expectedMaturityYieldKobo,
          entity.riskDisclosureAcceptedAt,
          entity.subscriptionTransactionId,
          entity.maturityDate,
          scopedIdemKey || null,
          entity.createdAt,
        ]
      );

      await query(
        `INSERT INTO investment_events (
          id, position_id, user_id, event_type, ledger_transaction_id,
          amount_kobo, fee_kobo, notes, created_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8, $9)`,
        [
          eventEntity.id,
          eventEntity.positionId,
          eventEntity.userId,
          eventEntity.eventType,
          eventEntity.ledgerTransactionId,
          eventEntity.amountKobo,
          eventEntity.notes,
          eventEntity.createdBy,
          eventEntity.createdAt,
        ]
      );
    } else {
      this.memPositions.set(entity.id, entity);
      this.memEvents.push(eventEntity);
      if (scopedIdemKey) {
        this.memIdempotency.set(scopedIdemKey, entity.id);
      }
    }

    await leadStore.recordAudit({
      level: 'INFO',
      action: 'INVESTMENT_SUBSCRIBED',
      actor: userId,
      targetId: positionId,
      details: {
        reference,
        instrumentCode: instrument.code,
        instrumentName: instrument.name,
        principalKobo,
      },
    });

    return { position: entity, idempotentReplay: false };
  }

  public async redeemPosition(
    userId: string,
    positionId: string,
    input: { confirmEarlyExit?: boolean; idempotencyKey?: string }
  ): Promise<{ position: InvestmentPositionEntity; idempotentReplay: boolean }> {
    const position = await this.findPositionById(positionId);
    if (!position || position.userId !== userId) {
      throw new InvestmentDomainError('Investment position not found.', 404, 'POSITION_NOT_FOUND');
    }

    if (!isCapitalMarketsExecutionEnabled()) {
      throw new InvestmentDomainError(
        'Self-service investment redemption is currently unavailable because external settlement and custody rails are not connected. Your historical internal-ledger record remains preserved read-only; contact Treasury operations for reconciliation.',
        503,
        'INVESTMENT_REDEMPTION_UNAVAILABLE'
      );
    }

    const scopedIdemKey = input.idempotencyKey?.trim()
      ? `inv_red:${userId}:${positionId}:${input.idempotencyKey.trim().slice(0, 120)}`
      : undefined;

    if (position.status === InvestmentPositionStatus.REDEEMED) {
      if (scopedIdemKey && (await this.isRedemptionIdempotentMatch(positionId, scopedIdemKey))) {
        return { position, idempotentReplay: true };
      }
      throw new InvestmentDomainError(
        `Position ${position.reference} has already been redeemed.`,
        409,
        'POSITION_ALREADY_REDEEMED'
      );
    }

    const now = new Date();
    const isLockedAndUnmatured =
      Boolean(position.maturityDate) &&
      new Date(position.maturityDate!).getTime() > now.getTime() &&
      position.earlyExitFeeBps > 0;

    const earlyExitFeeKobo = isLockedAndUnmatured
      ? computeEarlyExitFeeKobo(position.principalKobo, position.earlyExitFeeBps)
      : 0;

    if (isLockedAndUnmatured && input.confirmEarlyExit !== true) {
      const feePct = (position.earlyExitFeeBps / 100).toFixed(2);
      const maturityLabel = new Date(position.maturityDate!).toLocaleDateString('en-GB');
      throw new InvestmentDomainError(
        `This position matures on ${maturityLabel}. Confirm early liquidation to proceed with the ${feePct}% early-exit fee (₦${(earlyExitFeeKobo / 100).toLocaleString('en-NG')}).`,
        409,
        'EARLY_EXIT_CONFIRMATION_REQUIRED'
      );
    }

    // Matured fixed-term positions earn any remaining expected maturity yield not yet distributed
    const isMatured =
      Boolean(position.maturityDate) && new Date(position.maturityDate!).getTime() <= now.getTime();
    const maturityYieldKobo = isMatured
      ? Math.max(0, position.expectedMaturityYieldKobo - position.realizedYieldKobo)
      : 0;

    const netPayoutKobo = position.principalKobo + maturityYieldKobo - earlyExitFeeKobo;
    if (netPayoutKobo <= 0) {
      throw new InvestmentDomainError(
        'Net redemption payout must be greater than zero.',
        400,
        'INVALID_REDEMPTION_AMOUNT'
      );
    }

    const [custodyAccount, yieldExpenseAccount, feeAccount] = await Promise.all([
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.INVESTMENT_CUSTODY_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.INVESTMENT_YIELD_EXPENSE_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN),
    ]);

    const lines: JournalLineInput[] = [
      {
        accountId: custodyAccount.id,
        direction: EntryDirection.DEBIT,
        amountKobo: position.principalKobo,
        narration: `Release capital markets custody for ${position.reference}`,
      },
    ];

    if (maturityYieldKobo > 0) {
      lines.push({
        accountId: yieldExpenseAccount.id,
        direction: EntryDirection.DEBIT,
        amountKobo: maturityYieldKobo,
        narration: `Maturity yield payout for ${position.reference}`,
      });
    }

    lines.push({
      accountId: position.walletAccountId,
      direction: EntryDirection.CREDIT,
      amountKobo: netPayoutKobo,
      narration: `${position.instrumentName} redemption payout (${position.reference})`,
    });

    if (earlyExitFeeKobo > 0) {
      lines.push({
        accountId: feeAccount.id,
        direction: EntryDirection.CREDIT,
        amountKobo: earlyExitFeeKobo,
        narration: `Early liquidation fee for ${position.reference}`,
      });
    }

    const journal = await ledgerStore.postBalancedJournal({
      transactionType: LedgerTransactionType.INVESTMENT_REDEMPTION,
      amountKobo: netPayoutKobo,
      feeKobo: earlyExitFeeKobo,
      narration: `${position.instrumentName} redemption (${position.reference})`,
      initiatedBy: userId,
      idempotencyKey: scopedIdemKey ? `led:${scopedIdemKey}` : undefined,
      metadata: {
        positionId: position.id,
        reference: position.reference,
        principalKobo: position.principalKobo,
        maturityYieldKobo,
        earlyExitFeeKobo,
        netPayoutKobo,
      },
      lines,
    });

    const nowIso = now.toISOString();
    const updated: InvestmentPositionEntity = {
      ...position,
      status: InvestmentPositionStatus.REDEEMED,
      realizedYieldKobo: position.realizedYieldKobo + maturityYieldKobo,
      earlyExitFeeKobo,
      netPayoutKobo,
      redemptionTransactionId: journal.transaction.id,
      redeemedAt: nowIso,
      updatedAt: nowIso,
    };

    const eventEntity: InvestmentEventEntity = {
      id: CryptoService.generateId('ive'),
      positionId: position.id,
      userId,
      eventType: InvestmentEventType.REDEMPTION,
      ledgerTransactionId: journal.transaction.id,
      amountKobo: netPayoutKobo,
      feeKobo: earlyExitFeeKobo,
      notes: isLockedAndUnmatured
        ? `Early liquidation settled to wallet (fee ₦${(earlyExitFeeKobo / 100).toLocaleString('en-NG')})`
        : 'Position redeemed to NGN wallet',
      createdBy: userId,
      createdAt: nowIso,
    };

    if (isDatabaseConfigured()) {
      await query(
        `UPDATE investment_positions
            SET status = 'REDEEMED',
                realized_yield_kobo = $2,
                early_exit_fee_kobo = $3,
                net_payout_kobo = $4,
                redemption_transaction_id = $5,
                redeemed_at = $6,
                updated_at = $6
          WHERE id = $1`,
        [
          updated.id,
          updated.realizedYieldKobo,
          updated.earlyExitFeeKobo,
          updated.netPayoutKobo,
          updated.redemptionTransactionId,
          nowIso,
        ]
      );

      await query(
        `INSERT INTO investment_events (
          id, position_id, user_id, event_type, ledger_transaction_id,
          amount_kobo, fee_kobo, notes, created_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          eventEntity.id,
          eventEntity.positionId,
          eventEntity.userId,
          eventEntity.eventType,
          eventEntity.ledgerTransactionId,
          eventEntity.amountKobo,
          eventEntity.feeKobo,
          eventEntity.notes,
          eventEntity.createdBy,
          eventEntity.createdAt,
        ]
      );
    } else {
      this.memPositions.set(updated.id, updated);
      this.memEvents.push(eventEntity);
      if (scopedIdemKey) {
        this.memIdempotency.set(scopedIdemKey, updated.id);
      }
    }

    await leadStore.recordAudit({
      level: 'INFO',
      action: 'INVESTMENT_REDEEMED',
      actor: userId,
      targetId: position.id,
      details: {
        reference: position.reference,
        netPayoutKobo,
        earlyExitFeeKobo,
      },
    });

    return { position: updated, idempotentReplay: false };
  }

  public async distributeYield(
    positionId: string,
    amountKobo: number,
    notes: string,
    actor: string
  ): Promise<{ position: InvestmentPositionEntity; event: InvestmentEventEntity }> {
    const cleanNotes = notes.trim();
    if (cleanNotes.length < 4) {
      throw new InvestmentDomainError(
        'A distribution memo (min 4 characters) is required.',
        400,
        'DISTRIBUTION_MEMO_REQUIRED'
      );
    }

    const yieldKobo = assertPositiveIntegerKobo(amountKobo, 'Yield distribution amount');
    const position = await this.findPositionById(positionId);
    if (!position) {
      throw new InvestmentDomainError('Investment position not found.', 404, 'POSITION_NOT_FOUND');
    }
    if (position.status !== InvestmentPositionStatus.ACTIVE) {
      throw new InvestmentDomainError(
        `Cannot distribute yield to ${position.status} position ${position.reference}.`,
        409,
        'POSITION_NOT_ACTIVE'
      );
    }

    const yieldExpenseAccount = await ledgerStore.getSystemAccountByCode(
      SYSTEM_ACCOUNT_CODES.INVESTMENT_YIELD_EXPENSE_NGN
    );

    const journal = await ledgerStore.postBalancedJournal({
      transactionType: LedgerTransactionType.INVESTMENT_YIELD,
      amountKobo: yieldKobo,
      feeKobo: 0,
      narration: `Investment yield distribution (${position.reference}): ${cleanNotes}`,
      initiatedBy: actor,
      metadata: {
        positionId: position.id,
        reference: position.reference,
        instrumentCode: position.instrumentCode,
      },
      lines: [
        {
          accountId: yieldExpenseAccount.id,
          direction: EntryDirection.DEBIT,
          amountKobo: yieldKobo,
          narration: `Yield payout expense for ${position.reference}`,
        },
        {
          accountId: position.walletAccountId,
          direction: EntryDirection.CREDIT,
          amountKobo: yieldKobo,
          narration: `Coupon / yield distribution for ${position.instrumentName} (${position.reference})`,
        },
      ],
    });

    const nowIso = new Date().toISOString();
    const updated: InvestmentPositionEntity = {
      ...position,
      realizedYieldKobo: position.realizedYieldKobo + yieldKobo,
      updatedAt: nowIso,
    };

    const eventEntity: InvestmentEventEntity = {
      id: CryptoService.generateId('ive'),
      positionId: position.id,
      userId: position.userId,
      eventType: InvestmentEventType.YIELD_DISTRIBUTION,
      ledgerTransactionId: journal.transaction.id,
      amountKobo: yieldKobo,
      feeKobo: 0,
      notes: cleanNotes,
      createdBy: actor,
      createdAt: nowIso,
    };

    if (isDatabaseConfigured()) {
      await query(
        `UPDATE investment_positions
            SET realized_yield_kobo = $2,
                updated_at = $3
          WHERE id = $1`,
        [updated.id, updated.realizedYieldKobo, nowIso]
      );

      await query(
        `INSERT INTO investment_events (
          id, position_id, user_id, event_type, ledger_transaction_id,
          amount_kobo, fee_kobo, notes, created_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8, $9)`,
        [
          eventEntity.id,
          eventEntity.positionId,
          eventEntity.userId,
          eventEntity.eventType,
          eventEntity.ledgerTransactionId,
          eventEntity.amountKobo,
          eventEntity.notes,
          eventEntity.createdBy,
          eventEntity.createdAt,
        ]
      );
    } else {
      this.memPositions.set(updated.id, updated);
      this.memEvents.push(eventEntity);
    }

    await leadStore.recordAudit({
      level: 'INFO',
      action: 'INVESTMENT_YIELD_DISTRIBUTED',
      actor,
      targetId: position.id,
      details: {
        reference: position.reference,
        yieldKobo,
        notes: cleanNotes,
      },
    });

    return { position: updated, event: eventEntity };
  }

  public async getAdminInvestmentsSummary(): Promise<AdminInvestmentsSummary> {
    let positions: InvestmentPositionEntity[];
    if (isDatabaseConfigured()) {
      const res = await query<InvestmentPositionRow>(
        `SELECT * FROM investment_positions ORDER BY created_at DESC LIMIT 100`
      );
      positions = res.rows.map(mapPositionRow);
    } else {
      positions = Array.from(this.memPositions.values())
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 100)
        .map((p) => ({ ...p }));
    }

    const [custodyGl, yieldExpenseGl] = await Promise.all([
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.INVESTMENT_CUSTODY_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.INVESTMENT_YIELD_EXPENSE_NGN),
    ]);

    let activePositionCount = 0;
    let redeemedPositionCount = 0;
    let totalActivePrincipalKobo = 0;
    let totalRealizedYieldKobo = 0;

    if (isDatabaseConfigured()) {
      const aggRes = await query<{
        active_count: string;
        redeemed_count: string;
        active_principal: string;
        total_realized_yield: string;
      }>(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'ACTIVE') AS active_count,
          COUNT(*) FILTER (WHERE status = 'REDEEMED') AS redeemed_count,
          COALESCE(SUM(principal_kobo) FILTER (WHERE status = 'ACTIVE'), 0) AS active_principal,
          COALESCE(SUM(realized_yield_kobo), 0) AS total_realized_yield
        FROM investment_positions
      `);
      const row = aggRes.rows[0];
      activePositionCount = Number(row?.active_count || 0);
      redeemedPositionCount = Number(row?.redeemed_count || 0);
      totalActivePrincipalKobo = Number(row?.active_principal || 0);
      totalRealizedYieldKobo = Number(row?.total_realized_yield || 0);
    } else {
      for (const p of this.memPositions.values()) {
        totalRealizedYieldKobo += p.realizedYieldKobo;
        if (p.status === InvestmentPositionStatus.ACTIVE) {
          activePositionCount += 1;
          totalActivePrincipalKobo += p.principalKobo;
        } else {
          redeemedPositionCount += 1;
        }
      }
    }

    return {
      activePositionCount,
      redeemedPositionCount,
      totalActivePrincipalKobo,
      totalRealizedYieldKobo,
      custodyGlKobo: custodyGl.balanceKobo,
      yieldExpenseGlKobo: yieldExpenseGl.balanceKobo,
      isReconciled: custodyGl.balanceKobo === totalActivePrincipalKobo,
      positions,
    };
  }

  private async findPositionByIdempotencyKey(
    scopedKey: string
  ): Promise<InvestmentPositionEntity | null> {
    if (isDatabaseConfigured()) {
      const res = await query<InvestmentPositionRow>(
        `SELECT * FROM investment_positions WHERE idempotency_key = $1`,
        [scopedKey]
      );
      return res.rows[0] ? mapPositionRow(res.rows[0]) : null;
    }
    const existingId = this.memIdempotency.get(scopedKey);
    if (!existingId) return null;
    const found = this.memPositions.get(existingId);
    return found ? { ...found } : null;
  }

  private async isRedemptionIdempotentMatch(
    positionId: string,
    scopedKey: string
  ): Promise<boolean> {
    if (isDatabaseConfigured()) {
      const res = await query<{ id: string }>(
        `SELECT id FROM ledger_transactions WHERE idempotency_key = $1`,
        [`led:${scopedKey}`]
      );
      return Boolean(res.rows[0]);
    }
    return this.memIdempotency.get(scopedKey) === positionId;
  }
}

export const investmentStore = new InvestmentStoreService();
