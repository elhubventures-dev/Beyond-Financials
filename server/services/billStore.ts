/**
 * Beyond Financials - Everyday Utility Bills & Payments Engine (Step 6)
 *
 * Accounting & Risk Guarantees:
 * - 100% double-entry backed:
 *     - Payment: DEBIT Customer Wallet (amount + fee) /
 *                CREDIT SYS_BILL_SETTLEMENT_NGN (amount) + CREDIT SYS_FEE_INCOME_NGN (fee)
 *     - Refund:  DEBIT SYS_BILL_SETTLEMENT_NGN (amount) + DEBIT SYS_FEE_INCOME_NGN (fee) /
 *                CREDIT Customer Wallet (amount + fee)
 * - Invariant: SUM(bill_payments.amount_kobo WHERE status = 'COMPLETED') === SYS_BILL_SETTLEMENT_NGN.balance_kobo
 * - Server-authoritative pricing: fixed data/cable bouquets ignore client amounts and enforce catalog prices.
 * - Enforces active wallet, KYC tier single & daily outgoing limits, strict borrower ownership, and idempotency.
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
  AdminBillsSummary,
  BILLER_CATALOG,
  BILLER_MAP,
  BillCategory,
  BillPaymentEntity,
  BillPaymentStatus,
  BillerDefinition,
  CustomerBillsOverviewResponse,
  SavedBillerEntity,
} from '../types/bills';

const MAX_SAVED_BILLERS_PER_USER = 20;

interface BillPaymentRow {
  id: string;
  reference: string;
  user_id: string;
  wallet_account_id: string;
  category: string;
  biller_code: string;
  biller_name: string;
  plan_code: string | null;
  plan_name: string | null;
  customer_identifier: string;
  customer_label: string | null;
  currency: string;
  amount_kobo: string | number;
  fee_kobo: string | number;
  total_debit_kobo: string | number;
  status: string;
  fulfillment_token: string | null;
  units_description: string | null;
  ledger_transaction_id: string;
  refund_transaction_id: string | null;
  refund_reason: string | null;
  refunded_by: string | null;
  refunded_at: Date | string | null;
  idempotency_key: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface SavedBillerRow {
  id: string;
  user_id: string;
  category: string;
  biller_code: string;
  biller_name: string;
  customer_identifier: string;
  nickname: string;
  created_at: Date | string;
}

function toIso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapBillRow(row: BillPaymentRow): BillPaymentEntity {
  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    walletAccountId: row.wallet_account_id,
    category: row.category as BillCategory,
    billerCode: row.biller_code,
    billerName: row.biller_name,
    planCode: row.plan_code,
    planName: row.plan_name,
    customerIdentifier: row.customer_identifier,
    customerLabel: row.customer_label,
    currency: 'NGN',
    amountKobo: Number(row.amount_kobo),
    feeKobo: Number(row.fee_kobo),
    totalDebitKobo: Number(row.total_debit_kobo),
    status: row.status as BillPaymentStatus,
    fulfillmentToken: row.fulfillment_token,
    unitsDescription: row.units_description,
    ledgerTransactionId: row.ledger_transaction_id,
    refundTransactionId: row.refund_transaction_id,
    refundReason: row.refund_reason,
    refundedBy: row.refunded_by,
    refundedAt: toIso(row.refunded_at),
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

function mapSavedBillerRow(row: SavedBillerRow): SavedBillerEntity {
  return {
    id: row.id,
    userId: row.user_id,
    category: row.category as BillCategory,
    billerCode: row.biller_code,
    billerName: row.biller_name,
    customerIdentifier: row.customer_identifier,
    nickname: row.nickname,
    createdAt: toIso(row.created_at)!,
  };
}

function generateBillReference(): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `BF-BL-${stamp}-${rand}`;
}

function generateElectricityToken(): string {
  const groups: string[] = [];
  for (let i = 0; i < 5; i++) {
    groups.push(crypto.randomInt(0, 10_000).toString().padStart(4, '0'));
  }
  return groups.join('-');
}

function validateCustomerIdentifier(biller: BillerDefinition, raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (biller.category === BillCategory.AIRTIME || biller.category === BillCategory.DATA) {
    // Nigerian 11-digit local (070/080/081/090/091) or +234 international format
    const normalized = cleaned.startsWith('+234') ? `0${cleaned.slice(4)}` : cleaned;
    if (!/^0[789][01]\d{8}$/.test(normalized)) {
      throw new BillDomainError(
        'Please provide a valid 11-digit Nigerian mobile number (e.g. 08031234567).',
        400,
        'INVALID_PHONE_NUMBER'
      );
    }
    return normalized;
  }

  if (biller.category === BillCategory.ELECTRICITY) {
    if (!/^\d{11,13}$/.test(cleaned)) {
      throw new BillDomainError(
        'Prepaid meter number must be 11 to 13 digits.',
        400,
        'INVALID_METER_NUMBER'
      );
    }
    return cleaned;
  }

  // Cable TV IUC / Smartcard
  if (!/^\d{10,12}$/.test(cleaned)) {
    throw new BillDomainError(
      'Smartcard / IUC number must be 10 to 12 digits.',
      400,
      'INVALID_SMARTCARD_NUMBER'
    );
  }
  return cleaned;
}

export class BillDomainError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

class BillStoreService {
  private memBills = new Map<string, BillPaymentEntity>();
  private memSavedBillers = new Map<string, SavedBillerEntity>();
  private memIdempotency = new Map<string, string>();

  public async findBillById(billId: string): Promise<BillPaymentEntity | null> {
    if (isDatabaseConfigured()) {
      const res = await query<BillPaymentRow>(
        `SELECT * FROM bill_payments WHERE id = $1`,
        [billId]
      );
      return res.rows[0] ? mapBillRow(res.rows[0]) : null;
    }
    const found = this.memBills.get(billId);
    return found ? { ...found } : null;
  }

  public async listUserBills(userId: string, limit = 30): Promise<BillPaymentEntity[]> {
    const safeLimit = Math.min(Math.max(1, limit), 100);
    if (isDatabaseConfigured()) {
      const res = await query<BillPaymentRow>(
        `SELECT * FROM bill_payments
          WHERE user_id = $1
          ORDER BY created_at DESC
          LIMIT $2`,
        [userId, safeLimit]
      );
      return res.rows.map(mapBillRow);
    }
    return Array.from(this.memBills.values())
      .filter((b) => b.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, safeLimit)
      .map((b) => ({ ...b }));
  }

  public async listSavedBillers(userId: string): Promise<SavedBillerEntity[]> {
    if (isDatabaseConfigured()) {
      const res = await query<SavedBillerRow>(
        `SELECT * FROM saved_billers
          WHERE user_id = $1
          ORDER BY created_at DESC`,
        [userId]
      );
      return res.rows.map(mapSavedBillerRow);
    }
    return Array.from(this.memSavedBillers.values())
      .filter((s) => s.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((s) => ({ ...s }));
  }

  public async getCustomerOverview(userId: string): Promise<CustomerBillsOverviewResponse> {
    const [wallet, kyc, savedBillers, recentBills] = await Promise.all([
      ledgerStore.findCustomerWallet(userId),
      kycStore.getOrCreateProfile(userId),
      this.listSavedBillers(userId),
      this.listUserBills(userId, 25),
    ]);

    const hasActiveWallet = Boolean(wallet && wallet.status === LedgerAccountStatus.ACTIVE);
    const walletBalanceKobo = wallet ? Math.max(0, wallet.balanceKobo - wallet.holdKobo) : 0;

    let dailyOutgoingRemainingKobo = 0;
    if (wallet) {
      const limits = KYC_TIER_LIMITS[kyc.currentTier];
      const dailyLimitKobo = limits.dailyTransactionLimitNgn * 100;
      const usedTodayKobo = await ledgerStore.getDailyOutgoingSpendKobo(wallet.id);
      dailyOutgoingRemainingKobo = Math.max(0, dailyLimitKobo - usedTodayKobo);
    }

    return {
      hasActiveWallet,
      walletBalanceKobo,
      dailyOutgoingRemainingKobo,
      catalog: [...BILLER_CATALOG],
      savedBillers,
      recentBills,
    };
  }

  public async saveBiller(
    userId: string,
    input: { billerCode: string; customerIdentifier: string; nickname: string }
  ): Promise<SavedBillerEntity> {
    const biller = BILLER_MAP[String(input.billerCode || '').trim().toUpperCase()];
    if (!biller) {
      throw new BillDomainError('Selected utility biller is invalid.', 400, 'INVALID_BILLER');
    }

    const identifier = validateCustomerIdentifier(biller, String(input.customerIdentifier || ''));
    const nickname = String(input.nickname || '').trim();
    if (nickname.length < 2 || nickname.length > 60) {
      throw new BillDomainError(
        'Nickname must be between 2 and 60 characters.',
        400,
        'INVALID_NICKNAME'
      );
    }

    const existing = await this.listSavedBillers(userId);
    const duplicate = existing.find(
      (s) => s.billerCode === biller.code && s.customerIdentifier === identifier
    );
    if (duplicate) {
      return duplicate;
    }
    if (existing.length >= MAX_SAVED_BILLERS_PER_USER) {
      throw new BillDomainError(
        `You can save up to ${MAX_SAVED_BILLERS_PER_USER} billers.`,
        400,
        'SAVED_BILLERS_LIMIT_REACHED'
      );
    }

    const id = CryptoService.generateId('sb', 10);
    const now = new Date().toISOString();

    if (isDatabaseConfigured()) {
      const res = await query<SavedBillerRow>(
        `INSERT INTO saved_billers
           (id, user_id, category, biller_code, biller_name, customer_identifier, nickname, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [id, userId, biller.category, biller.code, biller.name, identifier, nickname, now]
      );
      return mapSavedBillerRow(res.rows[0]);
    }

    const saved: SavedBillerEntity = {
      id,
      userId,
      category: biller.category,
      billerCode: biller.code,
      billerName: biller.name,
      customerIdentifier: identifier,
      nickname,
      createdAt: now,
    };
    this.memSavedBillers.set(id, saved);
    return { ...saved };
  }

  public async deleteSavedBiller(userId: string, savedId: string): Promise<void> {
    if (isDatabaseConfigured()) {
      const res = await query(
        `DELETE FROM saved_billers WHERE id = $1 AND user_id = $2`,
        [savedId, userId]
      );
      if (!res.rowCount) {
        throw new BillDomainError('Saved biller not found.', 404, 'SAVED_BILLER_NOT_FOUND');
      }
      return;
    }

    const existing = this.memSavedBillers.get(savedId);
    if (!existing || existing.userId !== userId) {
      throw new BillDomainError('Saved biller not found.', 404, 'SAVED_BILLER_NOT_FOUND');
    }
    this.memSavedBillers.delete(savedId);
  }

  /**
   * Executes a utility bill payment from the customer's NGN wallet.
   * Server enforces authoritative bundle pricing, convenience fees, KYC limits, and idempotency.
   */
  public async payBill(
    userId: string,
    input: {
      billerCode: string;
      customerIdentifier: string;
      planCode?: string;
      amountKobo?: number;
      saveAsNickname?: string;
      idempotencyKey?: string;
    }
  ): Promise<{ bill: BillPaymentEntity; idempotentReplay: boolean }> {
    const scopedKey = input.idempotencyKey?.trim()
      ? `bill_pay:${userId}:${input.idempotencyKey.trim()}`
      : null;

    if (scopedKey) {
      if (isDatabaseConfigured()) {
        const existing = await query<BillPaymentRow>(
          `SELECT * FROM bill_payments WHERE idempotency_key = $1`,
          [scopedKey]
        );
        if (existing.rows[0]) {
          return { bill: mapBillRow(existing.rows[0]), idempotentReplay: true };
        }
      } else {
        const existingId = this.memIdempotency.get(scopedKey);
        if (existingId) {
          const existing = await this.findBillById(existingId);
          if (existing) return { bill: existing, idempotentReplay: true };
        }
      }
    }

    const biller = BILLER_MAP[String(input.billerCode || '').trim().toUpperCase()];
    if (!biller) {
      throw new BillDomainError('Selected utility biller is invalid.', 400, 'INVALID_BILLER');
    }

    const identifier = validateCustomerIdentifier(biller, String(input.customerIdentifier || ''));

    // Determine authoritative amountKobo & plan
    let amountKobo = 0;
    let planCode: string | null = null;
    let planName: string | null = null;
    let unitsDescription: string | null = null;

    if (biller.hasFixedPlans) {
      const requestedPlanCode = String(input.planCode || '').trim().toUpperCase();
      const plan = biller.plans?.find((p) => p.code === requestedPlanCode);
      if (!plan) {
        throw new BillDomainError(
          `Please select a valid plan/bouquet for ${biller.name}.`,
          400,
          'INVALID_PLAN'
        );
      }
      amountKobo = plan.amountKobo;
      planCode = plan.code;
      planName = plan.name;
      unitsDescription = plan.description;
    } else {
      amountKobo = assertPositiveIntegerKobo(input.amountKobo, 'Bill amount');
      if (amountKobo < biller.minAmountKobo || amountKobo > biller.maxAmountKobo) {
        throw new BillDomainError(
          `Amount for ${biller.name} must be between ₦${(biller.minAmountKobo / 100).toLocaleString()} and ₦${(biller.maxAmountKobo / 100).toLocaleString()}.`,
          400,
          'AMOUNT_OUT_OF_RANGE'
        );
      }
      if (biller.category === BillCategory.ELECTRICITY) {
        // Indicative prepaid Band A/B tariff estimate (~₦209.50 / kWh) for clear receipt disclosure
        const estKwh = (amountKobo / 20_950).toFixed(1);
        unitsDescription = `${estKwh} kWh (est. prepaid units)`;
      } else {
        unitsDescription = `Instant airtime top-up (${identifier})`;
      }
    }

    const feeKobo = biller.feeKobo;
    const totalDebitKobo = amountKobo + feeKobo;

    const wallet = await ledgerStore.findCustomerWallet(userId);
    if (!wallet) {
      throw new BillDomainError(
        'Activate your NGN wallet before paying utility bills.',
        403,
        'WALLET_REQUIRED'
      );
    }
    if (wallet.status !== LedgerAccountStatus.ACTIVE) {
      throw new BillDomainError(
        'Your NGN wallet is currently restricted and cannot pay bills.',
        403,
        'ACCOUNT_RESTRICTED'
      );
    }

    // Enforce KYC Tier single-tx & daily outgoing caps
    const kyc = await kycStore.getOrCreateProfile(userId);
    const limits = KYC_TIER_LIMITS[kyc.currentTier];
    if (kyc.currentTier === KycTier.TIER_0 || limits.singleTransactionLimitNgn <= 0) {
      throw new BillDomainError(
        'Complete Tier 1 KYC verification before paying utility bills.',
        403,
        'KYC_TIER_INSUFFICIENT'
      );
    }
    if (totalDebitKobo > limits.singleTransactionLimitNgn * 100) {
      throw new BillDomainError(
        `Bill payment exceeds your ${kyc.currentTier.replace('_', ' ')} single-transaction limit of ₦${limits.singleTransactionLimitNgn.toLocaleString('en-NG')}.`,
        422,
        'KYC_LIMIT_EXCEEDED'
      );
    }
    const dailyLimitKobo = limits.dailyTransactionLimitNgn * 100;
    const usedTodayKobo = await ledgerStore.getDailyOutgoingSpendKobo(wallet.id);
    if (usedTodayKobo + totalDebitKobo > dailyLimitKobo) {
      const remainingNgn = Math.max(0, Math.floor((dailyLimitKobo - usedTodayKobo) / 100));
      throw new BillDomainError(
        `Bill payment exceeds your daily spending limit. Remaining today: ₦${remainingNgn.toLocaleString('en-NG')}.`,
        422,
        'KYC_LIMIT_EXCEEDED'
      );
    }

    const [billSettlement, feeIncome] = await Promise.all([
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.BILL_SETTLEMENT_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN),
    ]);

    const reference = generateBillReference();
    const lines: JournalLineInput[] = [
      {
        accountId: wallet.id,
        direction: EntryDirection.DEBIT,
        amountKobo: totalDebitKobo,
        narration: `${biller.name} (${identifier})`,
      },
      {
        accountId: billSettlement.id,
        direction: EntryDirection.CREDIT,
        amountKobo,
        narration: `Utility bill settlement payable (${biller.code} · ${reference})`,
      },
    ];
    if (feeKobo > 0) {
      lines.push({
        accountId: feeIncome.id,
        direction: EntryDirection.CREDIT,
        amountKobo: feeKobo,
        narration: `Utility bill convenience fee (${reference})`,
      });
    }

    const journal = await ledgerStore.postBalancedJournal({
      transactionType: LedgerTransactionType.BILL_PAYMENT,
      amountKobo,
      feeKobo,
      narration: `${biller.name}${planName ? ` · ${planName}` : ''} (${identifier})`,
      initiatedBy: userId,
      idempotencyKey: scopedKey || undefined,
      metadata: {
        billReference: reference,
        category: biller.category,
        billerCode: biller.code,
        planCode,
        customerIdentifier: identifier,
      },
      lines,
    });

    const fulfillmentToken =
      biller.category === BillCategory.ELECTRICITY ? generateElectricityToken() : null;
    const id = CryptoService.generateId('bl', 10);
    const now = new Date().toISOString();

    let created: BillPaymentEntity;
    if (isDatabaseConfigured()) {
      const res = await query<BillPaymentRow>(
        `INSERT INTO bill_payments (
           id, reference, user_id, wallet_account_id, category, biller_code, biller_name,
           plan_code, plan_name, customer_identifier, customer_label, currency,
           amount_kobo, fee_kobo, total_debit_kobo, status, fulfillment_token, units_description,
           ledger_transaction_id, idempotency_key, created_at, updated_at
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, $7,
           $8, $9, $10, $11, 'NGN',
           $12, $13, $14, 'COMPLETED', $15, $16,
           $17, $18, $19, $19
         )
         RETURNING *`,
        [
          id,
          reference,
          userId,
          wallet.id,
          biller.category,
          biller.code,
          biller.name,
          planCode,
          planName,
          identifier,
          input.saveAsNickname?.trim() || null,
          amountKobo,
          feeKobo,
          totalDebitKobo,
          fulfillmentToken,
          unitsDescription,
          journal.transaction.id,
          scopedKey,
          now,
        ]
      );
      created = mapBillRow(res.rows[0]);
    } else {
      created = {
        id,
        reference,
        userId,
        walletAccountId: wallet.id,
        category: biller.category,
        billerCode: biller.code,
        billerName: biller.name,
        planCode,
        planName,
        customerIdentifier: identifier,
        customerLabel: input.saveAsNickname?.trim() || null,
        currency: 'NGN',
        amountKobo,
        feeKobo,
        totalDebitKobo,
        status: BillPaymentStatus.COMPLETED,
        fulfillmentToken,
        unitsDescription,
        ledgerTransactionId: journal.transaction.id,
        refundTransactionId: null,
        refundReason: null,
        refundedBy: null,
        refundedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      this.memBills.set(id, created);
      if (scopedKey) {
        this.memIdempotency.set(scopedKey, id);
      }
    }

    // Optionally save biller for quick one-click repeat payments
    if (input.saveAsNickname && input.saveAsNickname.trim().length >= 2) {
      await this.saveBiller(userId, {
        billerCode: biller.code,
        customerIdentifier: identifier,
        nickname: input.saveAsNickname.trim().slice(0, 60),
      }).catch(() => {
        // Never fail a completed payment if saved-biller cap was hit
      });
    }

    await leadStore.recordAudit({
      action: 'UTILITY_BILL_PAID',
      actor: userId,
      targetId: id,
      details: {
        reference,
        category: biller.category,
        billerCode: biller.code,
        amountKobo,
        feeKobo,
        ledgerTransactionId: journal.transaction.id,
      },
      level: 'INFO',
    });

    return { bill: { ...created }, idempotentReplay: false };
  }

  /**
   * Treasury refund for a failed vendor dispense.
   * Double-Entry: DEBIT SYS_BILL_SETTLEMENT_NGN (+ DEBIT SYS_FEE_INCOME_NGN) / CREDIT Customer Wallet.
   */
  public async refundBillPayment(
    billId: string,
    reason: string,
    actor: string
  ): Promise<{ bill: BillPaymentEntity; refundTransactionId: string }> {
    const cleanReason = String(reason || '').trim();
    if (cleanReason.length < 5 || cleanReason.length > 240) {
      throw new BillDomainError(
        'Please provide a clear refund reason (5 to 240 characters).',
        400,
        'REFUND_REASON_REQUIRED'
      );
    }

    const bill = await this.findBillById(billId);
    if (!bill) {
      throw new BillDomainError('Utility bill payment not found.', 404, 'BILL_NOT_FOUND');
    }
    if (bill.status !== BillPaymentStatus.COMPLETED) {
      throw new BillDomainError(
        `Bill payment ${bill.reference} has already been refunded.`,
        409,
        'BILL_ALREADY_REFUNDED'
      );
    }

    const [billSettlement, feeIncome] = await Promise.all([
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.BILL_SETTLEMENT_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN),
    ]);

    const lines: JournalLineInput[] = [
      {
        accountId: billSettlement.id,
        direction: EntryDirection.DEBIT,
        amountKobo: bill.amountKobo,
        narration: `Bill refund reversal (${bill.reference})`,
      },
      {
        accountId: bill.walletAccountId,
        direction: EntryDirection.CREDIT,
        amountKobo: bill.totalDebitKobo,
        narration: `Utility bill refund — ${bill.billerName} (${bill.reference})`,
      },
    ];
    if (bill.feeKobo > 0) {
      lines.push({
        accountId: feeIncome.id,
        direction: EntryDirection.DEBIT,
        amountKobo: bill.feeKobo,
        narration: `Bill fee refund (${bill.reference})`,
      });
    }

    const journal = await ledgerStore.postBalancedJournal({
      transactionType: LedgerTransactionType.BILL_REFUND,
      amountKobo: bill.amountKobo,
      feeKobo: bill.feeKobo,
      narration: `Refund for ${bill.billerName} (${bill.reference}): ${cleanReason}`,
      initiatedBy: actor,
      idempotencyKey: `bill_refund:${bill.id}`,
      metadata: {
        billId: bill.id,
        billReference: bill.reference,
        reason: cleanReason,
      },
      lines,
      allowFrozenAccounts: true,
    });

    const now = new Date().toISOString();
    if (isDatabaseConfigured()) {
      await query(
        `UPDATE bill_payments
            SET status = 'REFUNDED',
                refund_transaction_id = $2,
                refund_reason = $3,
                refunded_by = $4,
                refunded_at = $5,
                updated_at = $5
          WHERE id = $1 AND status = 'COMPLETED'`,
        [bill.id, journal.transaction.id, cleanReason, actor, now]
      );
    } else {
      const mem = this.memBills.get(bill.id)!;
      mem.status = BillPaymentStatus.REFUNDED;
      mem.refundTransactionId = journal.transaction.id;
      mem.refundReason = cleanReason;
      mem.refundedBy = actor;
      mem.refundedAt = now;
      mem.updatedAt = now;
    }

    await leadStore.recordAudit({
      action: 'UTILITY_BILL_REFUNDED',
      actor,
      targetId: bill.id,
      details: {
        reference: bill.reference,
        totalRefundKobo: bill.totalDebitKobo,
        reason: cleanReason,
        refundTransactionId: journal.transaction.id,
      },
      level: 'SECURITY',
    });

    const updated = (await this.findBillById(bill.id))!;
    return { bill: updated, refundTransactionId: journal.transaction.id };
  }

  public async getAdminBillsSummary(): Promise<AdminBillsSummary> {
    let bills: BillPaymentEntity[];
    if (isDatabaseConfigured()) {
      const res = await query<BillPaymentRow>(
        `SELECT * FROM bill_payments ORDER BY created_at DESC LIMIT 100`
      );
      bills = res.rows.map(mapBillRow);
    } else {
      bills = Array.from(this.memBills.values())
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map((b) => ({ ...b }));
    }

    let totalCompletedCount = 0;
    let totalRefundedCount = 0;
    let totalBillVolumeKobo = 0;
    let totalFeesEarnedKobo = 0;

    for (const bill of bills) {
      if (bill.status === BillPaymentStatus.COMPLETED) {
        totalCompletedCount++;
        totalBillVolumeKobo += bill.amountKobo;
        totalFeesEarnedKobo += bill.feeKobo;
      } else {
        totalRefundedCount++;
      }
    }

    const gl = await ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.BILL_SETTLEMENT_NGN);
    return {
      totalCompletedCount,
      totalRefundedCount,
      totalBillVolumeKobo,
      totalFeesEarnedKobo,
      billSettlementGlKobo: gl.balanceKobo,
      isReconciled: gl.balanceKobo === totalBillVolumeKobo,
      bills,
    };
  }
}

export const billStore = new BillStoreService();
