/**
 * Beyond Financials - External Bank Payout Queue & Signed Webhook Settlement Engine (Step 4)
 *
 * Double-Entry Accounting Flows:
 * 1. Customer Payout Request (`PENDING_REVIEW`):
 *      DEBIT  Customer NGN Wallet (amount + fee)
 *      CREDIT SYS_SUSPENSE_NGN    (amount)
 *      CREDIT SYS_FEE_INCOME_NGN  (fee, if > 0)
 * 2. Finance/Treasury Settles Payout (`SETTLED`):
 *      DEBIT  SYS_SUSPENSE_NGN        (amount)
 *      CREDIT SYS_SETTLEMENT_POOL_NGN (amount)
 * 3. Finance/Treasury Rejects & Refunds Payout (`REJECTED`):
 *      DEBIT  SYS_SUSPENSE_NGN   (amount)
 *      DEBIT  SYS_FEE_INCOME_NGN (fee, if > 0)
 *      CREDIT Customer NGN Wallet (amount + fee)
 * 4. Verified Payment Webhook Funding (`charge.success` / `dedicatedaccount.credit`):
 *      Calls `ledgerStore.creditCustomerWalletFromSettlement` with unique event idempotency.
 */

import crypto from 'crypto';
import { isDatabaseConfigured, query, withTransaction } from '../db/pool';
import { CryptoService } from './cryptoService';
import { ledgerStore, assertPositiveIntegerKobo, PostJournalResult } from './ledgerStore';
import { kycStore } from './kycStore';
import { userStore } from './userStore';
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
  EXTERNAL_PAYOUT_FEE_KOBO,
  NIGERIAN_BANKS,
  PaymentWebhookEventRecord,
  PayoutRequestEntity,
  PayoutRequestStatus,
} from '../types/savingsPayments';

interface PayoutRow {
  id: string;
  reference: string;
  user_id: string;
  wallet_account_id: string;
  wallet_account_number: string;
  owner_first_name?: string | null;
  owner_last_name?: string | null;
  owner_email?: string | null;
  bank_code: string;
  bank_name: string;
  destination_account_number: string;
  destination_account_name: string;
  currency: string;
  amount_kobo: string | number;
  fee_kobo: string | number;
  narration: string;
  status: string;
  hold_transaction_id: string;
  settlement_transaction_id: string | null;
  external_reference: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | string | null;
  rejection_reason: string | null;
  idempotency_key: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface WebhookEventRow {
  id: string;
  provider: string;
  provider_event_id: string;
  event_type: string;
  status: string;
  ledger_transaction_id: string | null;
  target_user_id: string | null;
  amount_kobo: string | number | null;
  error_message: string | null;
  received_at: Date | string;
  processed_at: Date | string | null;
}

function toIso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapPayoutRow(row: PayoutRow): PayoutRequestEntity {
  const ownerName =
    row.owner_first_name || row.owner_last_name
      ? `${row.owner_first_name || ''} ${row.owner_last_name || ''}`.trim()
      : undefined;
  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    walletAccountId: row.wallet_account_id,
    walletAccountNumber: row.wallet_account_number,
    ownerName,
    ownerEmail: row.owner_email || undefined,
    bankCode: row.bank_code,
    bankName: row.bank_name,
    destinationAccountNumber: row.destination_account_number,
    destinationAccountName: row.destination_account_name,
    currency: 'NGN',
    amountKobo: Number(row.amount_kobo),
    feeKobo: Number(row.fee_kobo),
    narration: row.narration,
    status: row.status as PayoutRequestStatus,
    holdTransactionId: row.hold_transaction_id,
    settlementTransactionId: row.settlement_transaction_id,
    externalReference: row.external_reference,
    reviewedBy: row.reviewed_by,
    reviewedAt: toIso(row.reviewed_at),
    rejectionReason: row.rejection_reason,
    idempotencyKey: row.idempotency_key,
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

function mapWebhookRow(row: WebhookEventRow): PaymentWebhookEventRecord {
  return {
    id: row.id,
    provider: row.provider,
    providerEventId: row.provider_event_id,
    eventType: row.event_type,
    status: row.status as 'PROCESSED' | 'IGNORED' | 'FAILED',
    ledgerTransactionId: row.ledger_transaction_id,
    targetUserId: row.target_user_id,
    amountKobo: row.amount_kobo !== null && row.amount_kobo !== undefined ? Number(row.amount_kobo) : null,
    errorMessage: row.error_message,
    receivedAt: toIso(row.received_at)!,
    processedAt: toIso(row.processed_at),
  };
}

function generatePayoutReference(): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `BF-OUT-${stamp}-${rand}`;
}

class PayoutStoreService {
  private memPayouts = new Map<string, PayoutRequestEntity>();
  private memWebhooks = new Map<string, PaymentWebhookEventRecord>();

  public async findPayoutById(payoutId: string): Promise<PayoutRequestEntity | null> {
    if (isDatabaseConfigured()) {
      const res = await query<PayoutRow>(
        `SELECT p.*, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.email AS owner_email
           FROM payout_requests p
           LEFT JOIN users u ON u.id = p.user_id
          WHERE p.id = $1 LIMIT 1`,
        [payoutId]
      );
      return res.rows[0] ? mapPayoutRow(res.rows[0]) : null;
    }
    const found = this.memPayouts.get(payoutId);
    return found ? { ...found } : null;
  }

  public async findPayoutByIdempotencyKey(key: string): Promise<PayoutRequestEntity | null> {
    if (isDatabaseConfigured()) {
      const res = await query<PayoutRow>(
        `SELECT p.*, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.email AS owner_email
           FROM payout_requests p
           LEFT JOIN users u ON u.id = p.user_id
          WHERE p.idempotency_key = $1 LIMIT 1`,
        [key]
      );
      return res.rows[0] ? mapPayoutRow(res.rows[0]) : null;
    }
    const found = Array.from(this.memPayouts.values()).find((p) => p.idempotencyKey === key);
    return found ? { ...found } : null;
  }

  public async listCustomerPayouts(userId: string, limit = 25): Promise<PayoutRequestEntity[]> {
    const safeLimit = Math.min(Math.max(Math.trunc(limit) || 25, 1), 100);
    if (isDatabaseConfigured()) {
      const res = await query<PayoutRow>(
        `SELECT * FROM payout_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
        [userId, safeLimit]
      );
      return res.rows.map(mapPayoutRow);
    }
    return Array.from(this.memPayouts.values())
      .filter((p) => p.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, safeLimit)
      .map((p) => ({ ...p }));
  }

  public async listAllPayouts(options?: {
    status?: PayoutRequestStatus | 'ALL';
    limit?: number;
  }): Promise<PayoutRequestEntity[]> {
    const safeLimit = Math.min(Math.max(Math.trunc(options?.limit || 40), 1), 150);
    const status = options?.status || 'ALL';

    if (isDatabaseConfigured()) {
      const params: unknown[] = [];
      let where = '';
      if (status !== 'ALL') {
        params.push(status);
        where = `WHERE p.status = $${params.length}`;
      }
      params.push(safeLimit);
      const res = await query<PayoutRow>(
        `SELECT p.*, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.email AS owner_email
           FROM payout_requests p
           LEFT JOIN users u ON u.id = p.user_id
          ${where}
          ORDER BY CASE WHEN p.status = 'PENDING_REVIEW' THEN 0 ELSE 1 END, p.created_at DESC
          LIMIT $${params.length}`,
        params
      );
      return res.rows.map(mapPayoutRow);
    }

    const list: PayoutRequestEntity[] = [];
    for (const p of this.memPayouts.values()) {
      if (status !== 'ALL' && p.status !== status) continue;
      const user = await userStore.findById(p.userId);
      list.push({
        ...p,
        ownerName: user ? `${user.firstName} ${user.lastName}` : p.ownerName,
        ownerEmail: user?.email || p.ownerEmail,
      });
    }
    return list
      .sort((a, b) => {
        if (a.status !== b.status) {
          if (a.status === PayoutRequestStatus.PENDING_REVIEW) return -1;
          if (b.status === PayoutRequestStatus.PENDING_REVIEW) return 1;
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      })
      .slice(0, safeLimit);
  }

  /**
   * Customer submits an External Bank Payout request.
   * Places principal in SYS_SUSPENSE_NGN and fee in SYS_FEE_INCOME_NGN immediately so funds cannot be double-spent.
   */
  public async createPayoutRequest(
    userId: string,
    input: {
      bankCode: string;
      destinationAccountNumber: string;
      destinationAccountName: string;
      amountKobo: number;
      narration?: string;
      idempotencyKey?: string;
    }
  ): Promise<{ payout: PayoutRequestEntity; journal?: PostJournalResult; idempotentReplay: boolean }> {
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, 'Payout amount');
    const cleanNuban = input.destinationAccountNumber.replace(/\D/g, '');
    if (!/^\d{10}$/.test(cleanNuban)) {
      throw new Error('Destination bank account number must be a valid 10-digit NUBAN.');
    }

    const bank = NIGERIAN_BANKS.find((b) => b.code === input.bankCode.trim());
    if (!bank) {
      throw new Error('Selected Nigerian bank is not in the supported settlement directory.');
    }

    const cleanAcctName = input.destinationAccountName.trim().slice(0, 100);
    if (cleanAcctName.length < 3) {
      throw new Error('Destination account holder name is required (min 3 characters).');
    }

    const scopedIdempotency = input.idempotencyKey?.trim()
      ? `payout_req:${userId}:${input.idempotencyKey.trim()}`
      : undefined;

    if (scopedIdempotency) {
      const existing = await this.findPayoutByIdempotencyKey(scopedIdempotency);
      if (existing) {
        return { payout: existing, idempotentReplay: true };
      }
    }

    const wallet = await ledgerStore.findCustomerWallet(userId);
    if (!wallet) {
      throw new Error('Activate your NGN wallet before requesting an external bank payout.');
    }
    if (wallet.status !== LedgerAccountStatus.ACTIVE) {
      throw new Error('Your wallet is currently restricted and cannot initiate payouts.');
    }

    // Enforce KYC single & daily limits
    const kyc = await kycStore.getOrCreateProfile(userId);
    const limits = KYC_TIER_LIMITS[kyc.currentTier];
    if (kyc.currentTier === KycTier.TIER_0 || limits.singleTransactionLimitNgn <= 0) {
      throw new Error('Complete Tier 1 KYC verification before requesting external bank payouts.');
    }

    const feeKobo = EXTERNAL_PAYOUT_FEE_KOBO;
    const totalDebitKobo = amountKobo + feeKobo;

    if (amountKobo > limits.singleTransactionLimitNgn * 100) {
      throw new Error(
        `Payout exceeds your ${kyc.currentTier.replace('_', ' ')} single-transaction limit of ₦${limits.singleTransactionLimitNgn.toLocaleString('en-NG')}.`
      );
    }

    const dailyLimitKobo = limits.dailyTransactionLimitNgn * 100;
    const usedTodayKobo = await ledgerStore.getDailyOutgoingSpendKobo(wallet.id);
    if (usedTodayKobo + totalDebitKobo > dailyLimitKobo) {
      const remainingNgn = Math.max(0, Math.floor((dailyLimitKobo - usedTodayKobo) / 100));
      throw new Error(
        `Payout (including ₦${(feeKobo / 100).toFixed(2)} settlement fee) exceeds your daily limit. Remaining today: ₦${remainingNgn.toLocaleString('en-NG')}.`
      );
    }

    const suspense = await ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.SUSPENSE_NGN);
    const feeIncome = await ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN);
    const cleanNarration = (
      input.narration?.trim() || `Bank payout to ${cleanAcctName} (${bank.name})`
    ).slice(0, 180);

    const lines: JournalLineInput[] = [
      {
        accountId: wallet.id,
        direction: EntryDirection.DEBIT,
        amountKobo: totalDebitKobo,
        narration: `External payout hold -> ${cleanAcctName} (${bank.name} ${cleanNuban})`,
      },
      {
        accountId: suspense.id,
        direction: EntryDirection.CREDIT,
        amountKobo,
        narration: `Payout suspense hold for ${wallet.accountNumber} -> ${bank.name} ${cleanNuban}`,
      },
    ];

    if (feeKobo > 0) {
      lines.push({
        accountId: feeIncome.id,
        direction: EntryDirection.CREDIT,
        amountKobo: feeKobo,
        narration: `External payout settlement fee (${wallet.accountNumber})`,
      });
    }

    const journal = await ledgerStore.postBalancedJournal({
      transactionType: LedgerTransactionType.PAYOUT_HOLD,
      amountKobo,
      feeKobo,
      narration: cleanNarration,
      initiatedBy: userId,
      idempotencyKey: scopedIdempotency,
      metadata: {
        bankCode: bank.code,
        bankName: bank.name,
        destinationAccountNumber: cleanNuban,
        destinationAccountName: cleanAcctName,
      },
      lines,
    });

    const payoutId = CryptoService.generateId('po', 10);
    const reference = generatePayoutReference();
    const now = new Date().toISOString();

    if (isDatabaseConfigured()) {
      const inserted = await query<PayoutRow>(
        `INSERT INTO payout_requests
           (id, reference, user_id, wallet_account_id, wallet_account_number, bank_code, bank_name,
            destination_account_number, destination_account_name, currency, amount_kobo, fee_kobo,
            narration, status, hold_transaction_id, settlement_transaction_id, external_reference,
            reviewed_by, reviewed_at, rejection_reason, idempotency_key, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'NGN', $10, $11, $12, 'PENDING_REVIEW', $13, NULL, NULL, NULL, NULL, NULL, $14, $15, $15)
         RETURNING *`,
        [
          payoutId,
          reference,
          userId,
          wallet.id,
          wallet.accountNumber,
          bank.code,
          bank.name,
          cleanNuban,
          cleanAcctName,
          amountKobo,
          feeKobo,
          cleanNarration,
          journal.transaction.id,
          scopedIdempotency || null,
          now,
        ]
      );
      await leadStore.recordAudit({
        action: 'PAYOUT_REQUEST_CREATED',
        actor: userId,
        targetId: payoutId,
        details: { reference, bankName: bank.name, amountKobo, feeKobo },
        level: 'INFO',
      });
      return { payout: mapPayoutRow(inserted.rows[0]), journal, idempotentReplay: false };
    }

    const payout: PayoutRequestEntity = {
      id: payoutId,
      reference,
      userId,
      walletAccountId: wallet.id,
      walletAccountNumber: wallet.accountNumber,
      bankCode: bank.code,
      bankName: bank.name,
      destinationAccountNumber: cleanNuban,
      destinationAccountName: cleanAcctName,
      currency: 'NGN',
      amountKobo,
      feeKobo,
      narration: cleanNarration,
      status: PayoutRequestStatus.PENDING_REVIEW,
      holdTransactionId: journal.transaction.id,
      settlementTransactionId: null,
      externalReference: null,
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: null,
      idempotencyKey: scopedIdempotency || null,
      createdAt: now,
      updatedAt: now,
    };
    this.memPayouts.set(payoutId, payout);
    await leadStore.recordAudit({
      action: 'PAYOUT_REQUEST_CREATED',
      actor: userId,
      targetId: payoutId,
      details: { reference, bankName: bank.name, amountKobo, feeKobo },
      level: 'INFO',
    });
    return { payout: { ...payout }, journal, idempotentReplay: false };
  }

  /**
   * Finance/Treasury Action: Approve & Settle a pending external payout.
   * Double-Entry: DEBIT SYS_SUSPENSE_NGN / CREDIT SYS_SETTLEMENT_POOL_NGN.
   */
  public async settlePayoutRequest(
    payoutId: string,
    input: { externalReference: string },
    actor: string
  ): Promise<{ payout: PayoutRequestEntity; journal: PostJournalResult }> {
    const cleanExtRef = input.externalReference.trim().slice(0, 120);
    if (cleanExtRef.length < 4) {
      throw new Error('An external bank or NIP settlement reference (min 4 characters) is required.');
    }

    const payout = await this.findPayoutById(payoutId);
    if (!payout) {
      throw new Error('Payout request not found.');
    }
    if (payout.status !== PayoutRequestStatus.PENDING_REVIEW) {
      throw new Error(`Payout request is already ${payout.status}.`);
    }

    const suspense = await ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.SUSPENSE_NGN);
    const settlementPool = await ledgerStore.getSystemAccountByCode(
      SYSTEM_ACCOUNT_CODES.SETTLEMENT_POOL_NGN
    );

    const journal = await ledgerStore.postBalancedJournal({
      transactionType: LedgerTransactionType.PAYOUT_SETTLEMENT,
      amountKobo: payout.amountKobo,
      feeKobo: 0,
      narration: `External payout settled (${payout.reference} · Ref ${cleanExtRef})`,
      initiatedBy: actor,
      idempotencyKey: `payout_settle:${payout.id}`,
      metadata: {
        payoutId: payout.id,
        payoutReference: payout.reference,
        externalReference: cleanExtRef,
        bankName: payout.bankName,
        destinationAccountNumber: payout.destinationAccountNumber,
      },
      lines: [
        {
          accountId: suspense.id,
          direction: EntryDirection.DEBIT,
          amountKobo: payout.amountKobo,
          narration: `Release payout suspense (${payout.reference})`,
        },
        {
          accountId: settlementPool.id,
          direction: EntryDirection.CREDIT,
          amountKobo: payout.amountKobo,
          narration: `External bank settlement outflow (${payout.bankName} · ${cleanExtRef})`,
        },
      ],
    });

    const now = new Date().toISOString();
    let updated: PayoutRequestEntity;

    if (isDatabaseConfigured()) {
      updated = await withTransaction(async (client) => {
        const lock = await client.query<PayoutRow>(
          'SELECT * FROM payout_requests WHERE id = $1 FOR UPDATE',
          [payoutId]
        );
        if (!lock.rows[0]) throw new Error('Payout request not found.');
        if (lock.rows[0].status !== PayoutRequestStatus.PENDING_REVIEW) {
          return mapPayoutRow(lock.rows[0]);
        }
        const res = await client.query<PayoutRow>(
          `UPDATE payout_requests
              SET status = 'SETTLED',
                  settlement_transaction_id = $2,
                  external_reference = $3,
                  reviewed_by = $4,
                  reviewed_at = $5,
                  updated_at = $5
            WHERE id = $1
            RETURNING *`,
          [payoutId, journal.transaction.id, cleanExtRef, actor, now]
        );
        return mapPayoutRow(res.rows[0]);
      });
    } else {
      const mem = this.memPayouts.get(payoutId)!;
      mem.status = PayoutRequestStatus.SETTLED;
      mem.settlementTransactionId = journal.transaction.id;
      mem.externalReference = cleanExtRef;
      mem.reviewedBy = actor;
      mem.reviewedAt = now;
      mem.updatedAt = now;
      updated = { ...mem };
    }

    await leadStore.recordAudit({
      action: 'PAYOUT_REQUEST_SETTLED',
      actor,
      targetId: payoutId,
      details: {
        reference: payout.reference,
        externalReference: cleanExtRef,
        settlementTransactionId: journal.transaction.id,
        amountKobo: payout.amountKobo,
      },
      level: 'INFO',
    });

    return { payout: updated, journal };
  }

  /**
   * Finance/Treasury Action: Reject a pending external payout and refund principal + fee back to customer wallet.
   */
  public async rejectPayoutRequest(
    payoutId: string,
    input: { reason: string },
    actor: string
  ): Promise<{ payout: PayoutRequestEntity; journal: PostJournalResult }> {
    const cleanReason = input.reason.trim().slice(0, 240);
    if (cleanReason.length < 5) {
      throw new Error('A rejection reason (min 5 characters) is required.');
    }

    const payout = await this.findPayoutById(payoutId);
    if (!payout) {
      throw new Error('Payout request not found.');
    }
    if (payout.status !== PayoutRequestStatus.PENDING_REVIEW) {
      throw new Error(`Payout request is already ${payout.status}.`);
    }

    const suspense = await ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.SUSPENSE_NGN);
    const feeIncome = await ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN);
    const totalRefundKobo = payout.amountKobo + payout.feeKobo;

    const lines: JournalLineInput[] = [
      {
        accountId: suspense.id,
        direction: EntryDirection.DEBIT,
        amountKobo: payout.amountKobo,
        narration: `Refund payout suspense (${payout.reference})`,
      },
      {
        accountId: payout.walletAccountId,
        direction: EntryDirection.CREDIT,
        amountKobo: totalRefundKobo,
        narration: `Refund of rejected payout (${payout.reference}): ${cleanReason}`,
      },
    ];

    if (payout.feeKobo > 0) {
      lines.push({
        accountId: feeIncome.id,
        direction: EntryDirection.DEBIT,
        amountKobo: payout.feeKobo,
        narration: `Refund external payout fee (${payout.reference})`,
      });
    }

    const journal = await ledgerStore.postBalancedJournal({
      transactionType: LedgerTransactionType.PAYOUT_REFUND,
      amountKobo: payout.amountKobo,
      feeKobo: payout.feeKobo,
      narration: `Payout refund (${payout.reference}): ${cleanReason}`,
      initiatedBy: actor,
      idempotencyKey: `payout_refund:${payout.id}`,
      allowFrozenAccounts: true,
      metadata: {
        payoutId: payout.id,
        payoutReference: payout.reference,
        reason: cleanReason,
      },
      lines,
    });

    const now = new Date().toISOString();
    let updated: PayoutRequestEntity;

    if (isDatabaseConfigured()) {
      updated = await withTransaction(async (client) => {
        const lock = await client.query<PayoutRow>(
          'SELECT * FROM payout_requests WHERE id = $1 FOR UPDATE',
          [payoutId]
        );
        if (!lock.rows[0]) throw new Error('Payout request not found.');
        if (lock.rows[0].status !== PayoutRequestStatus.PENDING_REVIEW) {
          return mapPayoutRow(lock.rows[0]);
        }
        const res = await client.query<PayoutRow>(
          `UPDATE payout_requests
              SET status = 'REJECTED',
                  settlement_transaction_id = $2,
                  rejection_reason = $3,
                  reviewed_by = $4,
                  reviewed_at = $5,
                  updated_at = $5
            WHERE id = $1
            RETURNING *`,
          [payoutId, journal.transaction.id, cleanReason, actor, now]
        );
        return mapPayoutRow(res.rows[0]);
      });
    } else {
      const mem = this.memPayouts.get(payoutId)!;
      mem.status = PayoutRequestStatus.REJECTED;
      mem.settlementTransactionId = journal.transaction.id;
      mem.rejectionReason = cleanReason;
      mem.reviewedBy = actor;
      mem.reviewedAt = now;
      mem.updatedAt = now;
      updated = { ...mem };
    }

    await leadStore.recordAudit({
      action: 'PAYOUT_REQUEST_REJECTED',
      actor,
      targetId: payoutId,
      details: {
        reference: payout.reference,
        reason: cleanReason,
        refundTransactionId: journal.transaction.id,
        refundedKobo: totalRefundKobo,
      },
      level: 'WARN',
    });

    return { payout: updated, journal };
  }

  /**
   * Processes a signature-verified incoming payment provider webhook with strict replay deduplication.
   */
  public async processVerifiedFundingWebhook(input: {
    provider: string;
    providerEventId: string;
    eventType: string;
    rawBodyHash: string;
    targetWalletAccountNumber?: string;
    targetEmail?: string;
    amountKobo?: number;
    externalReference?: string;
  }): Promise<{
    event: PaymentWebhookEventRecord;
    duplicate: boolean;
    creditedTransactionId: string | null;
  }> {
    const cleanProvider = input.provider.trim().toLowerCase().slice(0, 40);
    const cleanEventId = input.providerEventId.trim().slice(0, 140);
    const cleanEventType = input.eventType.trim().slice(0, 80);

    // 1. Replay check
    const existing = await this.findWebhookEvent(cleanProvider, cleanEventId);
    if (existing) {
      return {
        event: existing,
        duplicate: true,
        creditedTransactionId: existing.ledgerTransactionId,
      };
    }

    const supportedCreditEvents = new Set(['charge.success', 'dedicatedaccount.credit', 'wallet.funding.settled']);
    const eventRowId = CryptoService.generateId('wh', 10);
    const now = new Date().toISOString();

    if (!supportedCreditEvents.has(cleanEventType)) {
      const ignored = await this.saveWebhookEvent({
        id: eventRowId,
        provider: cleanProvider,
        providerEventId: cleanEventId,
        eventType: cleanEventType,
        status: 'IGNORED',
        ledgerTransactionId: null,
        targetUserId: null,
        amountKobo: input.amountKobo ?? null,
        errorMessage: null,
        payloadHash: input.rawBodyHash,
        receivedAt: now,
        processedAt: now,
      });
      return { event: ignored, duplicate: false, creditedTransactionId: null };
    }

    // 2. Resolve target customer wallet
    let wallet = input.targetWalletAccountNumber
      ? await ledgerStore.findAccountByNumber(input.targetWalletAccountNumber)
      : null;

    if (!wallet && input.targetEmail) {
      const user = await userStore.findByEmail(input.targetEmail);
      if (user) {
        wallet = await ledgerStore.findCustomerWallet(user.id);
      }
    }

    if (!wallet || wallet.isSystem || !wallet.userId) {
      const failed = await this.saveWebhookEvent({
        id: eventRowId,
        provider: cleanProvider,
        providerEventId: cleanEventId,
        eventType: cleanEventType,
        status: 'FAILED',
        ledgerTransactionId: null,
        targetUserId: null,
        amountKobo: input.amountKobo ?? null,
        errorMessage: 'Target customer NGN wallet not found.',
        payloadHash: input.rawBodyHash,
        receivedAt: now,
        processedAt: now,
      });
      return { event: failed, duplicate: false, creditedTransactionId: null };
    }

    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, 'Webhook settlement amount');

    try {
      const posted = await ledgerStore.creditCustomerWalletFromSettlement(
        wallet.id,
        {
          amountKobo,
          narration: `Verified ${cleanProvider.toUpperCase()} funding (${input.externalReference || cleanEventId})`,
          idempotencyKey: `wh:${cleanProvider}:${cleanEventId}`,
          externalReference: input.externalReference || cleanEventId,
        },
        `WEBHOOK:${cleanProvider.toUpperCase()}`
      );

      const processed = await this.saveWebhookEvent({
        id: eventRowId,
        provider: cleanProvider,
        providerEventId: cleanEventId,
        eventType: cleanEventType,
        status: 'PROCESSED',
        ledgerTransactionId: posted.transaction.id,
        targetUserId: wallet.userId,
        amountKobo,
        errorMessage: null,
        payloadHash: input.rawBodyHash,
        receivedAt: now,
        processedAt: new Date().toISOString(),
      });

      return {
        event: processed,
        duplicate: false,
        creditedTransactionId: posted.transaction.id,
      };
    } catch (err) {
      const failed = await this.saveWebhookEvent({
        id: eventRowId,
        provider: cleanProvider,
        providerEventId: cleanEventId,
        eventType: cleanEventType,
        status: 'FAILED',
        ledgerTransactionId: null,
        targetUserId: wallet.userId,
        amountKobo,
        errorMessage: err instanceof Error ? err.message : 'Settlement posting failed.',
        payloadHash: input.rawBodyHash,
        receivedAt: now,
        processedAt: new Date().toISOString(),
      });
      return { event: failed, duplicate: false, creditedTransactionId: null };
    }
  }

  public async listRecentWebhooks(limit = 20): Promise<PaymentWebhookEventRecord[]> {
    const safeLimit = Math.min(Math.max(Math.trunc(limit) || 20, 1), 100);
    if (isDatabaseConfigured()) {
      const res = await query<WebhookEventRow>(
        'SELECT * FROM payment_webhook_events ORDER BY received_at DESC LIMIT $1',
        [safeLimit]
      );
      return res.rows.map(mapWebhookRow);
    }
    return Array.from(this.memWebhooks.values())
      .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime())
      .slice(0, safeLimit);
  }

  private async findWebhookEvent(
    provider: string,
    providerEventId: string
  ): Promise<PaymentWebhookEventRecord | null> {
    if (isDatabaseConfigured()) {
      const res = await query<WebhookEventRow>(
        `SELECT * FROM payment_webhook_events
          WHERE provider = $1 AND provider_event_id = $2 LIMIT 1`,
        [provider, providerEventId]
      );
      return res.rows[0] ? mapWebhookRow(res.rows[0]) : null;
    }
    const key = `${provider}:${providerEventId}`;
    const found = this.memWebhooks.get(key);
    return found ? { ...found } : null;
  }

  private async saveWebhookEvent(
    record: PaymentWebhookEventRecord & { payloadHash: string }
  ): Promise<PaymentWebhookEventRecord> {
    if (isDatabaseConfigured()) {
      const res = await query<WebhookEventRow>(
        `INSERT INTO payment_webhook_events
           (id, provider, provider_event_id, event_type, status, ledger_transaction_id,
            target_user_id, amount_kobo, error_message, payload_hash, received_at, processed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (provider, provider_event_id) DO UPDATE SET provider_event_id = EXCLUDED.provider_event_id
         RETURNING *`,
        [
          record.id,
          record.provider,
          record.providerEventId,
          record.eventType,
          record.status,
          record.ledgerTransactionId,
          record.targetUserId,
          record.amountKobo,
          record.errorMessage,
          record.payloadHash,
          record.receivedAt,
          record.processedAt,
        ]
      );
      return mapWebhookRow(res.rows[0]);
    }

    const { payloadHash: _ignored, ...clean } = record;
    this.memWebhooks.set(`${clean.provider}:${clean.providerEventId}`, clean);
    return { ...clean };
  }
}

export const payoutStore = new PayoutStoreService();
