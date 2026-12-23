/**
 * Beyond Financials - Financial Core & Double-Entry Ledger Engine
 *
 * Accounting & Security Guarantees:
 * - Integer minor units (kobo) exclusively — zero floating-point arithmetic.
 * - Strict double-entry invariant: SUM(DEBIT) === SUM(CREDIT) for every journal.
 * - Deterministic `SELECT ... FOR UPDATE` row locking inside ACID PostgreSQL transactions
 *   prevents deadlocks and concurrent double-spend races.
 * - Append-only immutable journals & entries; corrections post compensating REVERSAL journals.
 * - Enforces CBN-aligned KYC tier limits (single tx, daily outgoing cap, max wallet balance).
 * - Full idempotency-key support across transfers, settlements, and reversals.
 */

import crypto from 'crypto';
import { PoolClient } from 'pg';
import { isDatabaseConfigured, query, withTransaction } from '../db/pool';
import { CryptoService } from './cryptoService';
import { kycStore } from './kycStore';
import { userStore } from './userStore';
import { leadStore } from './leadStore';
import { KYC_TIER_LIMITS, KycTier } from '../types/kyc';
import {
  BeneficiaryRecord,
  CustomerStatementEntry,
  EntryDirection,
  JournalLineInput,
  LedgerAccountEntity,
  LedgerAccountStatus,
  LedgerAccountType,
  LedgerEntryRecord,
  LedgerTransactionRecord,
  LedgerTransactionStatus,
  LedgerTransactionType,
  NORMAL_BALANCE_BY_TYPE,
  SYSTEM_ACCOUNT_CODES,
  TrialBalanceReport,
  WalletOverviewResponse,
} from '../types/ledger';

const MAX_SINGLE_JOURNAL_KOBO = 100_000_000_000; // ₦1,000,000,000.00 safety ceiling

interface LedgerAccountRow {
  id: string;
  account_number: string;
  code: string | null;
  user_id: string | null;
  account_type: string;
  normal_balance: string;
  currency: string;
  status: string;
  balance_kobo: string | number;
  hold_kobo: string | number;
  is_system: boolean;
  label: string;
  created_at: Date | string;
  updated_at: Date | string;
}

interface LedgerTransactionRow {
  id: string;
  reference: string;
  idempotency_key: string | null;
  transaction_type: string;
  status: string;
  currency: string;
  amount_kobo: string | number;
  fee_kobo: string | number;
  narration: string;
  initiated_by: string;
  reverses_transaction_id: string | null;
  metadata: Record<string, unknown> | null;
  posted_at: Date | string;
  created_at: Date | string;
}

interface LedgerEntryRow {
  id: string;
  transaction_id: string;
  account_id: string;
  account_number?: string;
  account_label?: string;
  direction: string;
  amount_kobo: string | number;
  balance_after_kobo: string | number;
  entry_index: number;
  narration: string;
  created_at: Date | string;
}

interface BeneficiaryRow {
  id: string;
  user_id: string;
  nickname: string;
  account_number: string;
  account_name: string;
  bank_name: string;
  target_account_id: string;
  created_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapAccountRow(row: LedgerAccountRow): LedgerAccountEntity {
  return {
    id: row.id,
    accountNumber: row.account_number,
    code: row.code,
    userId: row.user_id,
    accountType: row.account_type as LedgerAccountType,
    normalBalance: row.normal_balance as EntryDirection,
    currency: 'NGN',
    status: row.status as LedgerAccountStatus,
    balanceKobo: Number(row.balance_kobo),
    holdKobo: Number(row.hold_kobo),
    isSystem: Boolean(row.is_system),
    label: row.label,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapTransactionRow(row: LedgerTransactionRow): LedgerTransactionRecord {
  return {
    id: row.id,
    reference: row.reference,
    idempotencyKey: row.idempotency_key,
    transactionType: row.transaction_type as LedgerTransactionType,
    status: row.status as LedgerTransactionStatus,
    currency: 'NGN',
    amountKobo: Number(row.amount_kobo),
    feeKobo: Number(row.fee_kobo),
    narration: row.narration,
    initiatedBy: row.initiated_by,
    reversesTransactionId: row.reverses_transaction_id,
    metadata: row.metadata || {},
    postedAt: toIso(row.posted_at),
    createdAt: toIso(row.created_at),
  };
}

function mapEntryRow(row: LedgerEntryRow): LedgerEntryRecord {
  return {
    id: row.id,
    transactionId: row.transaction_id,
    accountId: row.account_id,
    accountNumber: row.account_number,
    accountLabel: row.account_label,
    direction: row.direction as EntryDirection,
    amountKobo: Number(row.amount_kobo),
    balanceAfterKobo: Number(row.balance_after_kobo),
    entryIndex: Number(row.entry_index),
    narration: row.narration,
    createdAt: toIso(row.created_at),
  };
}

function mapBeneficiaryRow(row: BeneficiaryRow): BeneficiaryRecord {
  return {
    id: row.id,
    userId: row.user_id,
    nickname: row.nickname,
    accountNumber: row.account_number,
    accountName: row.account_name,
    bankName: row.bank_name,
    targetAccountId: row.target_account_id,
    createdAt: toIso(row.created_at),
  };
}

export function assertPositiveIntegerKobo(amountKobo: unknown, label = 'Amount'): number {
  if (
    typeof amountKobo !== 'number' ||
    !Number.isSafeInteger(amountKobo) ||
    amountKobo <= 0 ||
    amountKobo > MAX_SINGLE_JOURNAL_KOBO
  ) {
    throw new Error(`${label} must be a positive whole kobo integer.`);
  }
  return amountKobo;
}

export function assertNonNegativeIntegerKobo(amountKobo: unknown, label = 'Fee'): number {
  if (
    typeof amountKobo !== 'number' ||
    !Number.isSafeInteger(amountKobo) ||
    amountKobo < 0 ||
    amountKobo > MAX_SINGLE_JOURNAL_KOBO
  ) {
    throw new Error(`${label} must be a non-negative whole kobo integer.`);
  }
  return amountKobo;
}

export function applyEntryDelta(
  account: Pick<LedgerAccountEntity, 'normalBalance' | 'balanceKobo'>,
  direction: EntryDirection,
  amountKobo: number
): number {
  return account.normalBalance === direction
    ? account.balanceKobo + amountKobo
    : account.balanceKobo - amountKobo;
}

function generateReference(prefix: string): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `BF-${prefix}-${stamp}-${rand}`;
}

function generateInternalAccountNumber(): string {
  const suffix = crypto.randomInt(0, 100_000_000).toString().padStart(8, '0');
  return `90${suffix}`;
}

function getUtcDayStartIso(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

const SYSTEM_ACCOUNTS_SEED: ReadonlyArray<{
  id: string;
  accountNumber: string;
  code: string;
  accountType: LedgerAccountType;
  label: string;
}> = [
  {
    id: 'acct_sys_settlement_ngn',
    accountNumber: '1000000001',
    code: SYSTEM_ACCOUNT_CODES.SETTLEMENT_POOL_NGN,
    accountType: LedgerAccountType.ASSET,
    label: 'Beyond Settlement Pool (NGN)',
  },
  {
    id: 'acct_sys_fee_income_ngn',
    accountNumber: '4000000001',
    code: SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN,
    accountType: LedgerAccountType.REVENUE,
    label: 'Beyond Transaction Fee Income (NGN)',
  },
  {
    id: 'acct_sys_suspense_ngn',
    accountNumber: '2000000001',
    code: SYSTEM_ACCOUNT_CODES.SUSPENSE_NGN,
    accountType: LedgerAccountType.LIABILITY,
    label: 'Beyond Settlement Suspense (NGN)',
  },
  {
    id: 'acct_sys_savings_custody_ngn',
    accountNumber: '2000000002',
    code: SYSTEM_ACCOUNT_CODES.SAVINGS_CUSTODY_NGN,
    accountType: LedgerAccountType.LIABILITY,
    label: 'Beyond Savings Vault Custody (NGN)',
  },
  {
    id: 'acct_sys_loans_receivable_ngn',
    accountNumber: '1000000002',
    code: SYSTEM_ACCOUNT_CODES.LOANS_RECEIVABLE_NGN,
    accountType: LedgerAccountType.ASSET,
    label: 'Beyond Loans Receivable Portfolio (NGN)',
  },
  {
    id: 'acct_sys_interest_income_ngn',
    accountNumber: '4000000002',
    code: SYSTEM_ACCOUNT_CODES.INTEREST_INCOME_NGN,
    accountType: LedgerAccountType.REVENUE,
    label: 'Beyond Loan Interest Income (NGN)',
  },
  {
    id: 'acct_sys_bill_settlement_ngn',
    accountNumber: '2000000003',
    code: SYSTEM_ACCOUNT_CODES.BILL_SETTLEMENT_NGN,
    accountType: LedgerAccountType.LIABILITY,
    label: 'Beyond Utility Biller Settlement Payable (NGN)',
  },
  {
    id: 'acct_sys_investment_custody_ngn',
    accountNumber: '2000000004',
    code: SYSTEM_ACCOUNT_CODES.INVESTMENT_CUSTODY_NGN,
    accountType: LedgerAccountType.LIABILITY,
    label: 'Beyond Capital Markets Custody (NGN)',
  },
  {
    id: 'acct_sys_investment_yield_expense_ngn',
    accountNumber: '5000000001',
    code: SYSTEM_ACCOUNT_CODES.INVESTMENT_YIELD_EXPENSE_NGN,
    accountType: LedgerAccountType.EXPENSE,
    label: 'Beyond Investment Yield Distribution Expense (NGN)',
  },
];

export interface PostJournalInput {
  transactionType: LedgerTransactionType;
  amountKobo: number;
  feeKobo?: number;
  narration: string;
  initiatedBy: string;
  idempotencyKey?: string;
  reversesTransactionId?: string;
  metadata?: Record<string, unknown>;
  lines: JournalLineInput[];
  allowFrozenAccounts?: boolean;
  /** Optional balance ceiling checks keyed by accountId (enforced inside lock) */
  maxBalanceByAccountKobo?: Record<string, number | null>;
}

export interface PostJournalResult {
  transaction: LedgerTransactionRecord;
  entries: LedgerEntryRecord[];
  idempotentReplay: boolean;
}

class LedgerStoreService {
  private memAccounts = new Map<string, LedgerAccountEntity>();
  private memTransactions = new Map<string, LedgerTransactionRecord>();
  private memEntries: LedgerEntryRecord[] = [];
  private memBeneficiaries = new Map<string, BeneficiaryRecord>();
  private systemAccountsInitializedDb = false;

  /**
   * Ensures core system GL accounts exist (idempotent in both PostgreSQL and memory).
   */
  public async ensureSystemAccounts(client?: PoolClient): Promise<void> {
    if (isDatabaseConfigured()) {
      if (this.systemAccountsInitializedDb && !client) return;
      const now = new Date().toISOString();
      const exec = async (qClient?: PoolClient) => {
        for (const seed of SYSTEM_ACCOUNTS_SEED) {
          const params = [
            seed.id,
            seed.accountNumber,
            seed.code,
            seed.accountType,
            NORMAL_BALANCE_BY_TYPE[seed.accountType],
            seed.label,
            now,
          ];
          const sql = `
            INSERT INTO ledger_accounts
              (id, account_number, code, user_id, account_type, normal_balance, currency, status, balance_kobo, hold_kobo, is_system, label, created_at, updated_at)
            VALUES ($1, $2, $3, NULL, $4, $5, 'NGN', 'ACTIVE', 0, 0, TRUE, $6, $7, $7)
            ON CONFLICT (id) DO NOTHING
          `;
          if (qClient) {
            await qClient.query(sql, params);
          } else {
            await query(sql, params);
          }
        }
      };
      await exec(client);
      this.systemAccountsInitializedDb = true;
      return;
    }

    const now = new Date().toISOString();
    for (const seed of SYSTEM_ACCOUNTS_SEED) {
      if (!this.memAccounts.has(seed.id)) {
        this.memAccounts.set(seed.id, {
          id: seed.id,
          accountNumber: seed.accountNumber,
          code: seed.code,
          userId: null,
          accountType: seed.accountType,
          normalBalance: NORMAL_BALANCE_BY_TYPE[seed.accountType],
          currency: 'NGN',
          status: LedgerAccountStatus.ACTIVE,
          balanceKobo: 0,
          holdKobo: 0,
          isSystem: true,
          label: seed.label,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
  }

  public async getSystemAccountByCode(code: string): Promise<LedgerAccountEntity> {
    await this.ensureSystemAccounts();
    if (isDatabaseConfigured()) {
      const res = await query<LedgerAccountRow>(
        'SELECT * FROM ledger_accounts WHERE code = $1 LIMIT 1',
        [code]
      );
      if (!res.rows[0]) throw new Error(`System ledger account ${code} not found.`);
      return mapAccountRow(res.rows[0]);
    }
    const found = Array.from(this.memAccounts.values()).find((a) => a.code === code);
    if (!found) throw new Error(`System ledger account ${code} not found.`);
    return { ...found };
  }

  public async findCustomerWallet(userId: string): Promise<LedgerAccountEntity | null> {
    await this.ensureSystemAccounts();
    if (isDatabaseConfigured()) {
      const res = await query<LedgerAccountRow>(
        `SELECT * FROM ledger_accounts
          WHERE user_id = $1 AND is_system = FALSE AND currency = 'NGN'
          LIMIT 1`,
        [userId]
      );
      return res.rows[0] ? mapAccountRow(res.rows[0]) : null;
    }
    const found = Array.from(this.memAccounts.values()).find(
      (a) => a.userId === userId && !a.isSystem && a.currency === 'NGN'
    );
    return found ? { ...found } : null;
  }

  public async findAccountById(accountId: string): Promise<LedgerAccountEntity | null> {
    await this.ensureSystemAccounts();
    if (isDatabaseConfigured()) {
      const res = await query<LedgerAccountRow>(
        'SELECT * FROM ledger_accounts WHERE id = $1 LIMIT 1',
        [accountId]
      );
      return res.rows[0] ? mapAccountRow(res.rows[0]) : null;
    }
    const found = this.memAccounts.get(accountId);
    return found ? { ...found } : null;
  }

  public async findAccountByNumber(accountNumber: string): Promise<LedgerAccountEntity | null> {
    await this.ensureSystemAccounts();
    const cleaned = accountNumber.replace(/\D/g, '');
    if (!/^\d{10}$/.test(cleaned)) return null;

    if (isDatabaseConfigured()) {
      const res = await query<LedgerAccountRow>(
        'SELECT * FROM ledger_accounts WHERE account_number = $1 LIMIT 1',
        [cleaned]
      );
      return res.rows[0] ? mapAccountRow(res.rows[0]) : null;
    }
    const found = Array.from(this.memAccounts.values()).find((a) => a.accountNumber === cleaned);
    return found ? { ...found } : null;
  }

  /**
   * Provisions an NGN customer wallet (LIABILITY account) once KYC >= TIER_1.
   * Idempotent: returns existing wallet if already provisioned.
   */
  public async provisionCustomerWallet(userId: string): Promise<LedgerAccountEntity> {
    await this.ensureSystemAccounts();

    const user = await userStore.findById(userId);
    if (!user) {
      throw new Error('Customer account not found.');
    }

    const existing = await this.findCustomerWallet(userId);
    if (existing) {
      return existing;
    }

    const kyc = await kycStore.getOrCreateProfile(userId);
    if (kyc.currentTier === KycTier.TIER_0) {
      throw new Error(
        'Complete Tier 1 KYC verification in Identity & KYC before activating your NGN wallet.'
      );
    }

    const label = `${user.firstName} ${user.lastName} — NGN Wallet`;
    const now = new Date().toISOString();

    if (isDatabaseConfigured()) {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const accountId = CryptoService.generateId('acct', 10);
        const accountNumber = generateInternalAccountNumber();
        try {
          const inserted = await query<LedgerAccountRow>(
            `INSERT INTO ledger_accounts
               (id, account_number, code, user_id, account_type, normal_balance, currency, status, balance_kobo, hold_kobo, is_system, label, created_at, updated_at)
             VALUES ($1, $2, NULL, $3, 'LIABILITY', 'CREDIT', 'NGN', 'ACTIVE', 0, 0, FALSE, $4, $5, $5)
             RETURNING *`,
            [accountId, accountNumber, userId, label, now]
          );
          await leadStore.recordAudit({
            action: 'WALLET_PROVISIONED',
            actor: userId,
            targetId: accountId,
            details: { accountNumber, kycTier: kyc.currentTier },
            level: 'INFO',
          });
          return mapAccountRow(inserted.rows[0]);
        } catch (err: any) {
          // Unique violation on user_id -> concurrent provision succeeded
          if (err?.code === '23505') {
            const raceExisting = await this.findCustomerWallet(userId);
            if (raceExisting) return raceExisting;
            // Otherwise account_number collision -> retry
            continue;
          }
          throw err;
        }
      }
      throw new Error('Could not allocate a unique wallet account number. Please try again.');
    }

    // In-memory fallback
    let accountNumber = generateInternalAccountNumber();
    while (Array.from(this.memAccounts.values()).some((a) => a.accountNumber === accountNumber)) {
      accountNumber = generateInternalAccountNumber();
    }
    const wallet: LedgerAccountEntity = {
      id: CryptoService.generateId('acct', 10),
      accountNumber,
      code: null,
      userId,
      accountType: LedgerAccountType.LIABILITY,
      normalBalance: EntryDirection.CREDIT,
      currency: 'NGN',
      status: LedgerAccountStatus.ACTIVE,
      balanceKobo: 0,
      holdKobo: 0,
      isSystem: false,
      label,
      createdAt: now,
      updatedAt: now,
    };
    this.memAccounts.set(wallet.id, wallet);
    await leadStore.recordAudit({
      action: 'WALLET_PROVISIONED',
      actor: userId,
      targetId: wallet.id,
      details: { accountNumber, kycTier: kyc.currentTier },
      level: 'INFO',
    });
    return { ...wallet };
  }

  /**
   * Computes total outgoing debit kobo for a customer wallet since UTC midnight (excluding reversals).
   */
  public async getDailyOutgoingSpendKobo(accountId: string, client?: PoolClient): Promise<number> {
    const dayStart = getUtcDayStartIso();

    if (isDatabaseConfigured()) {
      const sql = `
        SELECT COALESCE(SUM(e.amount_kobo), 0)::text AS total
          FROM ledger_entries e
          JOIN ledger_transactions t ON t.id = e.transaction_id
         WHERE e.account_id = $1
           AND e.direction = 'DEBIT'
           AND t.transaction_type IN ('P2P_TRANSFER', 'SETTLEMENT_DEBIT', 'PAYOUT_HOLD')
           AND t.status = 'POSTED'
           AND e.created_at >= $2
      `;
      const res = client
        ? await client.query<{ total: string }>(sql, [accountId, dayStart])
        : await query<{ total: string }>(sql, [accountId, dayStart]);
      return Number(res.rows[0]?.total || 0);
    }

    const startMs = new Date(dayStart).getTime();
    let total = 0;
    for (const entry of this.memEntries) {
      if (entry.accountId !== accountId || entry.direction !== EntryDirection.DEBIT) continue;
      if (new Date(entry.createdAt).getTime() < startMs) continue;
      const tx = this.memTransactions.get(entry.transactionId);
      if (!tx || tx.status !== LedgerTransactionStatus.POSTED) continue;
      if (
        tx.transactionType === LedgerTransactionType.P2P_TRANSFER ||
        tx.transactionType === LedgerTransactionType.SETTLEMENT_DEBIT ||
        tx.transactionType === LedgerTransactionType.PAYOUT_HOLD
      ) {
        total += entry.amountKobo;
      }
    }
    return total;
  }

  /**
   * Core atomic double-entry posting engine.
   * Guarantees:
   * - SUM(DEBIT) === SUM(CREDIT), at least 2 lines, positive integer kobo only
   * - Idempotency key deduplication
   * - Deterministic FOR UPDATE locking across all touched accounts in PostgreSQL
   * - Non-negative available balance for non-system (customer) wallets
   * - Optional max balance ceiling checks inside the transaction lock
   */
  public async postBalancedJournal(input: PostJournalInput): Promise<PostJournalResult> {
    await this.ensureSystemAccounts();

    if (!Array.isArray(input.lines) || input.lines.length < 2) {
      throw new Error('A double-entry journal must contain at least 2 entry lines.');
    }

    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, 'Transaction amount');
    const feeKobo = assertNonNegativeIntegerKobo(input.feeKobo ?? 0, 'Fee');

    let totalDebit = 0;
    let totalCredit = 0;
    for (const line of input.lines) {
      const lineAmount = assertPositiveIntegerKobo(line.amountKobo, 'Journal line amount');
      if (line.direction === EntryDirection.DEBIT) {
        totalDebit += lineAmount;
      } else if (line.direction === EntryDirection.CREDIT) {
        totalCredit += lineAmount;
      } else {
        throw new Error('Invalid entry direction. Must be DEBIT or CREDIT.');
      }
    }

    if (totalDebit !== totalCredit || totalDebit <= 0) {
      throw new Error(
        `Double-entry balance violation: total debits (${totalDebit}) do not equal total credits (${totalCredit}).`
      );
    }

    const cleanIdempotencyKey = input.idempotencyKey?.trim() || null;
    const cleanNarration = input.narration.trim().slice(0, 240);
    if (!cleanNarration) {
      throw new Error('Transaction narration is required.');
    }

    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        await this.ensureSystemAccounts(client);

        // 1. Idempotency check inside transaction
        if (cleanIdempotencyKey) {
          const existingTxRes = await client.query<LedgerTransactionRow>(
            'SELECT * FROM ledger_transactions WHERE idempotency_key = $1 LIMIT 1',
            [cleanIdempotencyKey]
          );
          if (existingTxRes.rows[0]) {
            const existingTx = mapTransactionRow(existingTxRes.rows[0]);
            const existingEntriesRes = await client.query<LedgerEntryRow>(
              `SELECT e.*, a.account_number, a.label AS account_label
                 FROM ledger_entries e
                 JOIN ledger_accounts a ON a.id = e.account_id
                WHERE e.transaction_id = $1
                ORDER BY e.entry_index ASC`,
              [existingTx.id]
            );
            const entries = existingEntriesRes.rows.map(mapEntryRow);
            return {
              transaction: { ...existingTx, entries },
              entries,
              idempotentReplay: true,
            };
          }
        }

        // 2. Lock all touched accounts in deterministic ascending ID order to prevent deadlocks
        const uniqueAccountIds = Array.from(new Set(input.lines.map((l) => l.accountId))).sort();
        const lockedRes = await client.query<LedgerAccountRow>(
          `SELECT * FROM ledger_accounts WHERE id = ANY($1::text[]) ORDER BY id ASC FOR UPDATE`,
          [uniqueAccountIds]
        );
        if (lockedRes.rows.length !== uniqueAccountIds.length) {
          throw new Error('One or more ledger accounts referenced in this journal do not exist.');
        }

        const accountMap = new Map<string, LedgerAccountEntity>();
        for (const row of lockedRes.rows) {
          accountMap.set(row.id, mapAccountRow(row));
        }

        // 3. Validate account states & simulate sequential balance updates
        const runningBalances = new Map<string, number>();
        for (const acct of accountMap.values()) {
          if (acct.status === LedgerAccountStatus.CLOSED) {
            throw new Error(`Account ${acct.accountNumber} is closed and cannot accept postings.`);
          }
          if (acct.status === LedgerAccountStatus.FROZEN && !input.allowFrozenAccounts) {
            throw new Error(`Account ${acct.accountNumber} is currently frozen.`);
          }
          runningBalances.set(acct.id, acct.balanceKobo);
        }

        const now = new Date().toISOString();
        const txId = CryptoService.generateId('ltx', 12);
        const refPrefix =
          input.transactionType === LedgerTransactionType.P2P_TRANSFER
            ? 'P2P'
            : input.transactionType === LedgerTransactionType.SETTLEMENT_CREDIT
              ? 'CR'
              : input.transactionType === LedgerTransactionType.SETTLEMENT_DEBIT
                ? 'DR'
                : input.transactionType === LedgerTransactionType.SAVINGS_DEPOSIT
                  ? 'SAV'
                  : input.transactionType === LedgerTransactionType.SAVINGS_WITHDRAWAL
                    ? 'SWD'
                    : input.transactionType === LedgerTransactionType.PAYOUT_HOLD
                      ? 'POH'
                      : input.transactionType === LedgerTransactionType.PAYOUT_SETTLEMENT
                        ? 'POS'
                        : input.transactionType === LedgerTransactionType.PAYOUT_REFUND
                          ? 'POR'
                          : input.transactionType === LedgerTransactionType.REVERSAL
                            ? 'REV'
                            : 'TXN';
        const reference = generateReference(refPrefix);

        const preparedEntries: Array<{
          id: string;
          accountId: string;
          accountNumber: string;
          accountLabel: string;
          direction: EntryDirection;
          amountKobo: number;
          balanceAfterKobo: number;
          entryIndex: number;
          narration: string;
        }> = [];

        input.lines.forEach((line, idx) => {
          const acct = accountMap.get(line.accountId)!;
          const currentBal = runningBalances.get(acct.id)!;
          const nextBal = applyEntryDelta(
            { normalBalance: acct.normalBalance, balanceKobo: currentBal },
            line.direction,
            line.amountKobo
          );

          // Enforce non-negative available balance for non-system customer wallets
          if (!acct.isSystem && nextBal < acct.holdKobo) {
            throw new Error('Insufficient available balance to complete this transaction.');
          }

          // Enforce optional max wallet balance cap (KYC tier limit)
          const maxCap = input.maxBalanceByAccountKobo?.[acct.id];
          if (maxCap !== undefined && maxCap !== null && nextBal > maxCap) {
            throw new Error(
              `Transaction would exceed the recipient wallet maximum balance limit (₦${(maxCap / 100).toLocaleString('en-NG')}).`
            );
          }

          runningBalances.set(acct.id, nextBal);
          preparedEntries.push({
            id: CryptoService.generateId('le', 12),
            accountId: acct.id,
            accountNumber: acct.accountNumber,
            accountLabel: acct.label,
            direction: line.direction,
            amountKobo: line.amountKobo,
            balanceAfterKobo: nextBal,
            entryIndex: idx,
            narration: (line.narration || cleanNarration).trim().slice(0, 240),
          });
        });

        // 4. Persist immutable transaction header
        await client.query(
          `INSERT INTO ledger_transactions
             (id, reference, idempotency_key, transaction_type, status, currency, amount_kobo, fee_kobo,
              narration, initiated_by, reverses_transaction_id, metadata, posted_at, created_at)
           VALUES ($1, $2, $3, $4, 'POSTED', 'NGN', $5, $6, $7, $8, $9, $10::jsonb, $11, $11)`,
          [
            txId,
            reference,
            cleanIdempotencyKey,
            input.transactionType,
            amountKobo,
            feeKobo,
            cleanNarration,
            input.initiatedBy,
            input.reversesTransactionId || null,
            JSON.stringify(input.metadata || {}),
            now,
          ]
        );

        // 5. Persist immutable journal lines
        for (const pe of preparedEntries) {
          await client.query(
            `INSERT INTO ledger_entries
               (id, transaction_id, account_id, direction, amount_kobo, balance_after_kobo, entry_index, narration, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [
              pe.id,
              txId,
              pe.accountId,
              pe.direction,
              pe.amountKobo,
              pe.balanceAfterKobo,
              pe.entryIndex,
              pe.narration,
              now,
            ]
          );
        }

        // 6. Update materialized account balances atomically
        for (const [acctId, finalBal] of runningBalances.entries()) {
          await client.query(
            'UPDATE ledger_accounts SET balance_kobo = $2, updated_at = $3 WHERE id = $1',
            [acctId, finalBal, now]
          );
        }

        // 7. If reversal, mark original header REVERSED
        if (input.reversesTransactionId) {
          await client.query(
            "UPDATE ledger_transactions SET status = 'REVERSED' WHERE id = $1",
            [input.reversesTransactionId]
          );
        }

        const entries: LedgerEntryRecord[] = preparedEntries.map((pe) => ({
          id: pe.id,
          transactionId: txId,
          accountId: pe.accountId,
          accountNumber: pe.accountNumber,
          accountLabel: pe.accountLabel,
          direction: pe.direction,
          amountKobo: pe.amountKobo,
          balanceAfterKobo: pe.balanceAfterKobo,
          entryIndex: pe.entryIndex,
          narration: pe.narration,
          createdAt: now,
        }));

        const transaction: LedgerTransactionRecord = {
          id: txId,
          reference,
          idempotencyKey: cleanIdempotencyKey,
          transactionType: input.transactionType,
          status: LedgerTransactionStatus.POSTED,
          currency: 'NGN',
          amountKobo,
          feeKobo,
          narration: cleanNarration,
          initiatedBy: input.initiatedBy,
          reversesTransactionId: input.reversesTransactionId || null,
          metadata: input.metadata || {},
          postedAt: now,
          createdAt: now,
          entries,
        };

        return { transaction, entries, idempotentReplay: false };
      });
    }

    // In-memory atomic execution (single-threaded JS)
    if (cleanIdempotencyKey) {
      const existingTx = Array.from(this.memTransactions.values()).find(
        (t) => t.idempotencyKey === cleanIdempotencyKey
      );
      if (existingTx) {
        const entries = this.memEntries
          .filter((e) => e.transactionId === existingTx.id)
          .sort((a, b) => a.entryIndex - b.entryIndex);
        return {
          transaction: { ...existingTx, entries },
          entries,
          idempotentReplay: true,
        };
      }
    }

    if (input.reversesTransactionId) {
      const alreadyReversed = Array.from(this.memTransactions.values()).some(
        (t) => t.reversesTransactionId === input.reversesTransactionId
      );
      if (alreadyReversed) {
        throw new Error('This transaction has already been reversed.');
      }
    }

    const uniqueAccountIds = Array.from(new Set(input.lines.map((l) => l.accountId))).sort();
    const runningBalances = new Map<string, number>();

    for (const acctId of uniqueAccountIds) {
      const acct = this.memAccounts.get(acctId);
      if (!acct) {
        throw new Error('One or more ledger accounts referenced in this journal do not exist.');
      }
      if (acct.status === LedgerAccountStatus.CLOSED) {
        throw new Error(`Account ${acct.accountNumber} is closed and cannot accept postings.`);
      }
      if (acct.status === LedgerAccountStatus.FROZEN && !input.allowFrozenAccounts) {
        throw new Error(`Account ${acct.accountNumber} is currently frozen.`);
      }
      runningBalances.set(acct.id, acct.balanceKobo);
    }

    const now = new Date().toISOString();
    const txId = CryptoService.generateId('ltx', 12);
    const refPrefix =
      input.transactionType === LedgerTransactionType.P2P_TRANSFER
        ? 'P2P'
        : input.transactionType === LedgerTransactionType.SETTLEMENT_CREDIT
          ? 'CR'
          : input.transactionType === LedgerTransactionType.SETTLEMENT_DEBIT
            ? 'DR'
            : input.transactionType === LedgerTransactionType.SAVINGS_DEPOSIT
              ? 'SAV'
              : input.transactionType === LedgerTransactionType.SAVINGS_WITHDRAWAL
                ? 'SWD'
                : input.transactionType === LedgerTransactionType.PAYOUT_HOLD
                  ? 'POH'
                  : input.transactionType === LedgerTransactionType.PAYOUT_SETTLEMENT
                    ? 'POS'
                    : input.transactionType === LedgerTransactionType.PAYOUT_REFUND
                      ? 'POR'
                      : input.transactionType === LedgerTransactionType.REVERSAL
                        ? 'REV'
                        : 'TXN';
    const reference = generateReference(refPrefix);

    const preparedEntries: LedgerEntryRecord[] = [];
    input.lines.forEach((line, idx) => {
      const acct = this.memAccounts.get(line.accountId)!;
      const currentBal = runningBalances.get(acct.id)!;
      const nextBal = applyEntryDelta(
        { normalBalance: acct.normalBalance, balanceKobo: currentBal },
        line.direction,
        line.amountKobo
      );

      if (!acct.isSystem && nextBal < acct.holdKobo) {
        throw new Error('Insufficient available balance to complete this transaction.');
      }

      const maxCap = input.maxBalanceByAccountKobo?.[acct.id];
      if (maxCap !== undefined && maxCap !== null && nextBal > maxCap) {
        throw new Error(
          `Transaction would exceed the recipient wallet maximum balance limit (₦${(maxCap / 100).toLocaleString('en-NG')}).`
        );
      }

      runningBalances.set(acct.id, nextBal);
      preparedEntries.push({
        id: CryptoService.generateId('le', 12),
        transactionId: txId,
        accountId: acct.id,
        accountNumber: acct.accountNumber,
        accountLabel: acct.label,
        direction: line.direction,
        amountKobo: line.amountKobo,
        balanceAfterKobo: nextBal,
        entryIndex: idx,
        narration: (line.narration || cleanNarration).trim().slice(0, 240),
        createdAt: now,
      });
    });

    // Commit in memory
    for (const [acctId, finalBal] of runningBalances.entries()) {
      const acct = this.memAccounts.get(acctId)!;
      acct.balanceKobo = finalBal;
      acct.updatedAt = now;
    }

    if (input.reversesTransactionId) {
      const orig = this.memTransactions.get(input.reversesTransactionId);
      if (orig) orig.status = LedgerTransactionStatus.REVERSED;
    }

    const transaction: LedgerTransactionRecord = {
      id: txId,
      reference,
      idempotencyKey: cleanIdempotencyKey,
      transactionType: input.transactionType,
      status: LedgerTransactionStatus.POSTED,
      currency: 'NGN',
      amountKobo,
      feeKobo,
      narration: cleanNarration,
      initiatedBy: input.initiatedBy,
      reversesTransactionId: input.reversesTransactionId || null,
      metadata: input.metadata || {},
      postedAt: now,
      createdAt: now,
      entries: preparedEntries,
    };

    this.memTransactions.set(txId, transaction);
    this.memEntries.push(...preparedEntries);

    return { transaction, entries: preparedEntries, idempotentReplay: false };
  }

  private async findTransactionByIdempotencyKey(
    idempotencyKey: string
  ): Promise<PostJournalResult | null> {
    if (isDatabaseConfigured()) {
      const txRes = await query<LedgerTransactionRow>(
        'SELECT * FROM ledger_transactions WHERE idempotency_key = $1 LIMIT 1',
        [idempotencyKey]
      );
      if (!txRes.rows[0]) return null;
      const existingTx = mapTransactionRow(txRes.rows[0]);
      const entriesRes = await query<LedgerEntryRow>(
        `SELECT e.*, a.account_number, a.label AS account_label
           FROM ledger_entries e
           JOIN ledger_accounts a ON a.id = e.account_id
          WHERE e.transaction_id = $1
          ORDER BY e.entry_index ASC`,
        [existingTx.id]
      );
      const entries = entriesRes.rows.map(mapEntryRow);
      return {
        transaction: { ...existingTx, entries },
        entries,
        idempotentReplay: true,
      };
    }

    const existingTx = Array.from(this.memTransactions.values()).find(
      (t) => t.idempotencyKey === idempotencyKey
    );
    if (!existingTx) return null;
    const entries = this.memEntries
      .filter((e) => e.transactionId === existingTx.id)
      .sort((a, b) => a.entryIndex - b.entryIndex);
    return {
      transaction: { ...existingTx, entries },
      entries,
      idempotentReplay: true,
    };
  }

  /**
   * Internal zero-fee P2P transfer between two active Beyond Financials customer wallets.
   * Enforces sender KYC single & daily limits, available balance, and recipient max balance cap.
   */
  public async transferP2P(
    senderUserId: string,
    input: {
      recipientAccountNumber: string;
      amountKobo: number;
      narration: string;
      idempotencyKey?: string;
      saveBeneficiary?: boolean;
      beneficiaryNickname?: string;
    }
  ): Promise<PostJournalResult & { recipientAccountName: string; recipientAccountNumber: string }> {
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, 'Transfer amount');
    const cleanRecipientNumber = input.recipientAccountNumber.replace(/\D/g, '');
    if (!/^\d{10}$/.test(cleanRecipientNumber)) {
      throw new Error('Recipient account number must be a valid 10-digit Beyond Financials account number.');
    }

    const scopedIdempotency = input.idempotencyKey?.trim()
      ? `p2p:${senderUserId}:${input.idempotencyKey.trim()}`
      : undefined;

    // Return original receipt immediately on idempotent network retry before re-evaluating daily caps
    if (scopedIdempotency) {
      const existing = await this.findTransactionByIdempotencyKey(scopedIdempotency);
      if (existing) {
        const meta = existing.transaction.metadata || {};
        return {
          ...existing,
          recipientAccountName:
            typeof meta.recipientName === 'string' ? meta.recipientName : 'Recipient',
          recipientAccountNumber:
            typeof meta.recipientAccountNumber === 'string'
              ? meta.recipientAccountNumber
              : cleanRecipientNumber,
        };
      }
    }

    const senderWallet = await this.findCustomerWallet(senderUserId);
    if (!senderWallet) {
      throw new Error('Activate your NGN wallet before initiating transfers.');
    }
    if (senderWallet.status !== LedgerAccountStatus.ACTIVE) {
      throw new Error('Your wallet is currently restricted and cannot initiate transfers.');
    }

    const recipientWallet = await this.findAccountByNumber(cleanRecipientNumber);
    if (!recipientWallet || recipientWallet.isSystem || !recipientWallet.userId) {
      throw new Error('Recipient account number was not found.');
    }
    if (recipientWallet.id === senderWallet.id || recipientWallet.userId === senderUserId) {
      throw new Error('You cannot transfer funds to your own wallet.');
    }
    if (recipientWallet.status !== LedgerAccountStatus.ACTIVE) {
      throw new Error('The recipient wallet is currently unable to receive transfers.');
    }

    // Enforce sender KYC tier single & daily limits
    const senderKyc = await kycStore.getOrCreateProfile(senderUserId);
    const senderLimits = KYC_TIER_LIMITS[senderKyc.currentTier];
    if (senderKyc.currentTier === KycTier.TIER_0 || senderLimits.singleTransactionLimitNgn <= 0) {
      throw new Error('Complete Tier 1 KYC verification to unlock outgoing transfers.');
    }

    const singleLimitKobo = senderLimits.singleTransactionLimitNgn * 100;
    if (amountKobo > singleLimitKobo) {
      throw new Error(
        `Transfer exceeds your ${senderKyc.currentTier.replace('_', ' ')} single-transaction limit of ₦${senderLimits.singleTransactionLimitNgn.toLocaleString('en-NG')}. Upgrade your KYC tier for higher limits.`
      );
    }

    const dailyLimitKobo = senderLimits.dailyTransactionLimitNgn * 100;
    const todayUsedKobo = await this.getDailyOutgoingSpendKobo(senderWallet.id);
    if (todayUsedKobo + amountKobo > dailyLimitKobo) {
      const remainingNgn = Math.max(0, Math.floor((dailyLimitKobo - todayUsedKobo) / 100));
      throw new Error(
        `Transfer exceeds your ${senderKyc.currentTier.replace('_', ' ')} daily limit of ₦${senderLimits.dailyTransactionLimitNgn.toLocaleString('en-NG')}. Remaining today: ₦${remainingNgn.toLocaleString('en-NG')}.`
      );
    }

    // Determine recipient balance ceiling from recipient's KYC tier
    const recipientKyc = await kycStore.getOrCreateProfile(recipientWallet.userId);
    const recipientLimits = KYC_TIER_LIMITS[recipientKyc.currentTier];
    const recipientMaxCapKobo =
      recipientLimits.maxWalletBalanceNgn === null ? null : recipientLimits.maxWalletBalanceNgn * 100;

    const recipientUser = await userStore.findById(recipientWallet.userId);
    const recipientDisplayName = recipientUser
      ? `${recipientUser.firstName} ${recipientUser.lastName}`
      : recipientWallet.label;
    const senderUser = await userStore.findById(senderUserId);
    const senderDisplayName = senderUser
      ? `${senderUser.firstName} ${senderUser.lastName}`
      : senderWallet.label;

    const result = await this.postBalancedJournal({
      transactionType: LedgerTransactionType.P2P_TRANSFER,
      amountKobo,
      feeKobo: 0,
      narration: input.narration.trim() || `Transfer to ${recipientDisplayName}`,
      initiatedBy: senderUserId,
      idempotencyKey: scopedIdempotency,
      metadata: {
        senderAccountNumber: senderWallet.accountNumber,
        senderName: senderDisplayName,
        recipientAccountNumber: recipientWallet.accountNumber,
        recipientName: recipientDisplayName,
      },
      maxBalanceByAccountKobo: {
        [recipientWallet.id]: recipientMaxCapKobo,
      },
      lines: [
        {
          accountId: senderWallet.id,
          direction: EntryDirection.DEBIT,
          amountKobo,
          narration: `Transfer to ${recipientDisplayName} (${recipientWallet.accountNumber}) — ${input.narration.trim() || 'P2P Transfer'}`,
        },
        {
          accountId: recipientWallet.id,
          direction: EntryDirection.CREDIT,
          amountKobo,
          narration: `Transfer from ${senderDisplayName} (${senderWallet.accountNumber}) — ${input.narration.trim() || 'P2P Transfer'}`,
        },
      ],
    });

    if (input.saveBeneficiary && !result.idempotentReplay) {
      await this.upsertBeneficiary(senderUserId, {
        nickname: input.beneficiaryNickname?.trim() || recipientDisplayName,
        accountNumber: recipientWallet.accountNumber,
        accountName: recipientDisplayName,
        targetAccountId: recipientWallet.id,
      }).catch(() => {
        // Non-critical convenience save should never fail a posted transfer
      });
    }

    return {
      ...result,
      recipientAccountName: recipientDisplayName,
      recipientAccountNumber: recipientWallet.accountNumber,
    };
  }

  /**
   * Finance/Treasury Operation: Credit a customer wallet from Beyond Settlement Pool (NGN).
   * Double-Entry: DEBIT SYS_SETTLEMENT_POOL_NGN (ASSET +) / CREDIT Customer Wallet (LIABILITY +).
   */
  public async creditCustomerWalletFromSettlement(
    targetAccountIdOrUserId: string,
    input: {
      amountKobo: number;
      narration: string;
      idempotencyKey?: string;
      externalReference?: string;
    },
    actor: string
  ): Promise<PostJournalResult> {
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, 'Settlement credit amount');
    await this.ensureSystemAccounts();

    let wallet = await this.findAccountById(targetAccountIdOrUserId);
    if (!wallet) {
      wallet = await this.findCustomerWallet(targetAccountIdOrUserId);
    }
    if (!wallet || wallet.isSystem || !wallet.userId) {
      throw new Error('Target customer wallet not found.');
    }

    const kyc = await kycStore.getOrCreateProfile(wallet.userId);
    const limits = KYC_TIER_LIMITS[kyc.currentTier];
    const maxCapKobo = limits.maxWalletBalanceNgn === null ? null : limits.maxWalletBalanceNgn * 100;

    const settlementPool = await this.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.SETTLEMENT_POOL_NGN);
    const scopedIdempotency = input.idempotencyKey?.trim()
      ? `settle_cr:${wallet.id}:${input.idempotencyKey.trim()}`
      : undefined;

    const result = await this.postBalancedJournal({
      transactionType: LedgerTransactionType.SETTLEMENT_CREDIT,
      amountKobo,
      feeKobo: 0,
      narration: input.narration.trim() || 'Verified NGN Settlement Credit',
      initiatedBy: actor,
      idempotencyKey: scopedIdempotency,
      metadata: {
        externalReference: input.externalReference?.trim() || null,
        targetUserId: wallet.userId,
        targetAccountNumber: wallet.accountNumber,
      },
      maxBalanceByAccountKobo: {
        [wallet.id]: maxCapKobo,
      },
      lines: [
        {
          accountId: settlementPool.id,
          direction: EntryDirection.DEBIT,
          amountKobo,
          narration: `Settlement inflow for ${wallet.accountNumber}`,
        },
        {
          accountId: wallet.id,
          direction: EntryDirection.CREDIT,
          amountKobo,
          narration: input.narration.trim() || 'Wallet Funding Settlement',
        },
      ],
    });

    if (!result.idempotentReplay) {
      await leadStore.recordAudit({
        action: 'LEDGER_SETTLEMENT_CREDIT',
        actor,
        targetId: result.transaction.id,
        details: {
          accountId: wallet.id,
          accountNumber: wallet.accountNumber,
          amountKobo,
          reference: result.transaction.reference,
        },
        level: 'INFO',
      });
    }

    return result;
  }

  /**
   * Finance/Treasury Operation: Debit a customer wallet to Beyond Settlement Pool (NGN) with optional fee.
   * Double-Entry:
   *   DEBIT Customer Wallet (amount + fee)
   *   CREDIT SYS_SETTLEMENT_POOL_NGN (amount)
   *   [CREDIT SYS_FEE_INCOME_NGN (fee)] if fee > 0
   */
  public async debitCustomerWalletToSettlement(
    targetAccountIdOrUserId: string,
    input: {
      amountKobo: number;
      feeKobo?: number;
      narration: string;
      idempotencyKey?: string;
      externalReference?: string;
    },
    actor: string
  ): Promise<PostJournalResult> {
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, 'Settlement debit amount');
    const feeKobo = assertNonNegativeIntegerKobo(input.feeKobo ?? 0, 'Fee');
    await this.ensureSystemAccounts();

    let wallet = await this.findAccountById(targetAccountIdOrUserId);
    if (!wallet) {
      wallet = await this.findCustomerWallet(targetAccountIdOrUserId);
    }
    if (!wallet || wallet.isSystem || !wallet.userId) {
      throw new Error('Target customer wallet not found.');
    }

    const settlementPool = await this.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.SETTLEMENT_POOL_NGN);
    const feeIncome = await this.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN);
    const scopedIdempotency = input.idempotencyKey?.trim()
      ? `settle_dr:${wallet.id}:${input.idempotencyKey.trim()}`
      : undefined;

    const lines: JournalLineInput[] = [
      {
        accountId: wallet.id,
        direction: EntryDirection.DEBIT,
        amountKobo: amountKobo + feeKobo,
        narration: input.narration.trim() || 'Settlement Payout Debit',
      },
      {
        accountId: settlementPool.id,
        direction: EntryDirection.CREDIT,
        amountKobo,
        narration: `Settlement outflow from ${wallet.accountNumber}`,
      },
    ];

    if (feeKobo > 0) {
      lines.push({
        accountId: feeIncome.id,
        direction: EntryDirection.CREDIT,
        amountKobo: feeKobo,
        narration: `Transaction fee from ${wallet.accountNumber}`,
      });
    }

    const result = await this.postBalancedJournal({
      transactionType: LedgerTransactionType.SETTLEMENT_DEBIT,
      amountKobo,
      feeKobo,
      narration: input.narration.trim() || 'Settlement Payout Debit',
      initiatedBy: actor,
      idempotencyKey: scopedIdempotency,
      metadata: {
        externalReference: input.externalReference?.trim() || null,
        targetUserId: wallet.userId,
        targetAccountNumber: wallet.accountNumber,
      },
      lines,
    });

    if (!result.idempotentReplay) {
      await leadStore.recordAudit({
        action: 'LEDGER_SETTLEMENT_DEBIT',
        actor,
        targetId: result.transaction.id,
        details: {
          accountId: wallet.id,
          accountNumber: wallet.accountNumber,
          amountKobo,
          feeKobo,
          reference: result.transaction.reference,
        },
        level: 'INFO',
      });
    }

    return result;
  }

  /**
   * Finance/Treasury Operation: Posts an immutable compensating REVERSAL journal.
   * Swaps every DEBIT <-> CREDIT line of the original transaction atomically.
   */
  public async reverseTransaction(
    transactionId: string,
    input: { reason: string; idempotencyKey?: string },
    actor: string
  ): Promise<PostJournalResult> {
    const cleanReason = input.reason.trim();
    if (cleanReason.length < 5) {
      throw new Error('A reversal reason (at least 5 characters) is required for audit compliance.');
    }

    let originalTx: LedgerTransactionRecord | null = null;
    let originalEntries: LedgerEntryRecord[] = [];

    if (isDatabaseConfigured()) {
      const txRes = await query<LedgerTransactionRow>(
        'SELECT * FROM ledger_transactions WHERE id = $1 LIMIT 1',
        [transactionId]
      );
      if (!txRes.rows[0]) {
        throw new Error('Ledger transaction not found.');
      }
      originalTx = mapTransactionRow(txRes.rows[0]);
      const entriesRes = await query<LedgerEntryRow>(
        'SELECT * FROM ledger_entries WHERE transaction_id = $1 ORDER BY entry_index ASC',
        [transactionId]
      );
      originalEntries = entriesRes.rows.map(mapEntryRow);
    } else {
      originalTx = this.memTransactions.get(transactionId) || null;
      if (!originalTx) throw new Error('Ledger transaction not found.');
      originalEntries = this.memEntries
        .filter((e) => e.transactionId === transactionId)
        .sort((a, b) => a.entryIndex - b.entryIndex);
    }

    if (originalTx.transactionType === LedgerTransactionType.REVERSAL) {
      throw new Error('A reversal transaction cannot itself be reversed.');
    }
    if (originalTx.status === LedgerTransactionStatus.REVERSED) {
      throw new Error('This transaction has already been reversed.');
    }
    if (originalEntries.length < 2) {
      throw new Error('Original transaction entries are incomplete.');
    }

    const reversedLines: JournalLineInput[] = originalEntries.map((entry) => ({
      accountId: entry.accountId,
      direction:
        entry.direction === EntryDirection.DEBIT ? EntryDirection.CREDIT : EntryDirection.DEBIT,
      amountKobo: entry.amountKobo,
      narration: `Reversal of ${originalTx!.reference}: ${cleanReason}`,
    }));

    const scopedIdempotency = input.idempotencyKey?.trim()
      ? `rev:${transactionId}:${input.idempotencyKey.trim()}`
      : `rev:${transactionId}`;

    const result = await this.postBalancedJournal({
      transactionType: LedgerTransactionType.REVERSAL,
      amountKobo: originalTx.amountKobo,
      feeKobo: originalTx.feeKobo,
      narration: `Reversal of ${originalTx.reference} — ${cleanReason}`,
      initiatedBy: actor,
      idempotencyKey: scopedIdempotency,
      reversesTransactionId: originalTx.id,
      allowFrozenAccounts: true,
      metadata: {
        originalReference: originalTx.reference,
        reason: cleanReason,
      },
      lines: reversedLines,
    });

    if (!result.idempotentReplay) {
      await leadStore.recordAudit({
        action: 'LEDGER_TRANSACTION_REVERSED',
        actor,
        targetId: originalTx.id,
        details: {
          originalReference: originalTx.reference,
          reversalTransactionId: result.transaction.id,
          reversalReference: result.transaction.reference,
          reason: cleanReason,
        },
        level: 'WARN',
      });
    }

    return result;
  }

  public async setAccountStatus(
    accountId: string,
    status: LedgerAccountStatus.ACTIVE | LedgerAccountStatus.FROZEN,
    reason: string,
    actor: string
  ): Promise<LedgerAccountEntity> {
    const account = await this.findAccountById(accountId);
    if (!account) {
      throw new Error('Ledger account not found.');
    }
    if (account.isSystem) {
      throw new Error('System GL accounts cannot be frozen.');
    }

    const now = new Date().toISOString();
    if (isDatabaseConfigured()) {
      const updated = await query<LedgerAccountRow>(
        'UPDATE ledger_accounts SET status = $2, updated_at = $3 WHERE id = $1 RETURNING *',
        [accountId, status, now]
      );
      await leadStore.recordAudit({
        action: status === LedgerAccountStatus.FROZEN ? 'WALLET_FROZEN' : 'WALLET_UNFROZEN',
        actor,
        targetId: accountId,
        details: { accountNumber: account.accountNumber, reason: reason.trim() },
        level: status === LedgerAccountStatus.FROZEN ? 'WARN' : 'INFO',
      });
      return mapAccountRow(updated.rows[0]);
    }

    const memAcct = this.memAccounts.get(accountId)!;
    memAcct.status = status;
    memAcct.updatedAt = now;
    await leadStore.recordAudit({
      action: status === LedgerAccountStatus.FROZEN ? 'WALLET_FROZEN' : 'WALLET_UNFROZEN',
      actor,
      targetId: accountId,
      details: { accountNumber: account.accountNumber, reason: reason.trim() },
      level: status === LedgerAccountStatus.FROZEN ? 'WARN' : 'INFO',
    });
    return { ...memAcct };
  }

  public async upsertBeneficiary(
    userId: string,
    input: {
      nickname: string;
      accountNumber: string;
      accountName: string;
      targetAccountId: string;
    }
  ): Promise<BeneficiaryRecord> {
    const now = new Date().toISOString();
    const id = CryptoService.generateId('ben', 8);

    if (isDatabaseConfigured()) {
      const res = await query<BeneficiaryRow>(
        `INSERT INTO beneficiaries
           (id, user_id, nickname, account_number, account_name, bank_name, target_account_id, created_at)
         VALUES ($1, $2, $3, $4, $5, 'Beyond Financials', $6, $7)
         ON CONFLICT (user_id, account_number)
         DO UPDATE SET nickname = EXCLUDED.nickname, account_name = EXCLUDED.account_name
         RETURNING *`,
        [id, userId, input.nickname.trim().slice(0, 60), input.accountNumber, input.accountName, input.targetAccountId, now]
      );
      return mapBeneficiaryRow(res.rows[0]);
    }

    const existing = Array.from(this.memBeneficiaries.values()).find(
      (b) => b.userId === userId && b.accountNumber === input.accountNumber
    );
    if (existing) {
      existing.nickname = input.nickname.trim().slice(0, 60);
      existing.accountName = input.accountName;
      return { ...existing };
    }

    const created: BeneficiaryRecord = {
      id,
      userId,
      nickname: input.nickname.trim().slice(0, 60),
      accountNumber: input.accountNumber,
      accountName: input.accountName,
      bankName: 'Beyond Financials',
      targetAccountId: input.targetAccountId,
      createdAt: now,
    };
    this.memBeneficiaries.set(id, created);
    return { ...created };
  }

  public async listBeneficiaries(userId: string): Promise<BeneficiaryRecord[]> {
    if (isDatabaseConfigured()) {
      const res = await query<BeneficiaryRow>(
        'SELECT * FROM beneficiaries WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30',
        [userId]
      );
      return res.rows.map(mapBeneficiaryRow);
    }
    return Array.from(this.memBeneficiaries.values())
      .filter((b) => b.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public async deleteBeneficiary(userId: string, beneficiaryId: string): Promise<boolean> {
    if (isDatabaseConfigured()) {
      const res = await query(
        'DELETE FROM beneficiaries WHERE id = $1 AND user_id = $2',
        [beneficiaryId, userId]
      );
      return (res.rowCount || 0) > 0;
    }
    const existing = this.memBeneficiaries.get(beneficiaryId);
    if (!existing || existing.userId !== userId) return false;
    return this.memBeneficiaries.delete(beneficiaryId);
  }

  public async listCustomerStatement(
    userId: string,
    params: { limit?: number; direction?: EntryDirection | 'ALL' } = {}
  ): Promise<CustomerStatementEntry[]> {
    const wallet = await this.findCustomerWallet(userId);
    if (!wallet) return [];

    const safeLimit = Math.min(Math.max(1, Number(params.limit) || 25), 100);

    if (isDatabaseConfigured()) {
      const values: unknown[] = [wallet.id];
      let dirSql = '';
      if (params.direction && params.direction !== 'ALL') {
        values.push(params.direction);
        dirSql = `AND e.direction = $${values.length}`;
      }
      values.push(safeLimit);

      const res = await query<{
        entry_id: string;
        transaction_id: string;
        reference: string;
        transaction_type: string;
        status: string;
        direction: string;
        amount_kobo: string | number;
        fee_kobo: string | number;
        balance_after_kobo: string | number;
        narration: string;
        metadata: Record<string, unknown> | null;
        posted_at: Date | string;
      }>(
        `SELECT e.id AS entry_id,
                t.id AS transaction_id,
                t.reference,
                t.transaction_type,
                t.status,
                e.direction,
                e.amount_kobo,
                t.fee_kobo,
                e.balance_after_kobo,
                e.narration,
                t.metadata,
                t.posted_at
           FROM ledger_entries e
           JOIN ledger_transactions t ON t.id = e.transaction_id
          WHERE e.account_id = $1
            ${dirSql}
          ORDER BY e.created_at DESC, e.entry_index DESC
          LIMIT $${values.length}`,
        values
      );

      return res.rows.map((r) => {
        const meta = r.metadata || {};
        const counterparty =
          r.direction === EntryDirection.DEBIT
            ? (typeof meta.recipientName === 'string' ? meta.recipientName : null)
            : (typeof meta.senderName === 'string' ? meta.senderName : null);
        return {
          entryId: r.entry_id,
          transactionId: r.transaction_id,
          reference: r.reference,
          transactionType: r.transaction_type as LedgerTransactionType,
          status: r.status as LedgerTransactionStatus,
          direction: r.direction as EntryDirection,
          amountKobo: Number(r.amount_kobo),
          feeKobo: Number(r.fee_kobo),
          balanceAfterKobo: Number(r.balance_after_kobo),
          narration: r.narration,
          counterpartyLabel: counterparty,
          postedAt: toIso(r.posted_at),
        };
      });
    }

    const entries = this.memEntries
      .filter((e) => {
        if (e.accountId !== wallet.id) return false;
        if (params.direction && params.direction !== 'ALL' && e.direction !== params.direction) {
          return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, safeLimit);

    return entries.map((e) => {
      const tx = this.memTransactions.get(e.transactionId)!;
      const meta = tx.metadata || {};
      const counterparty =
        e.direction === EntryDirection.DEBIT
          ? (typeof meta.recipientName === 'string' ? meta.recipientName : null)
          : (typeof meta.senderName === 'string' ? meta.senderName : null);
      return {
        entryId: e.id,
        transactionId: tx.id,
        reference: tx.reference,
        transactionType: tx.transactionType,
        status: tx.status,
        direction: e.direction,
        amountKobo: e.amountKobo,
        feeKobo: tx.feeKobo,
        balanceAfterKobo: e.balanceAfterKobo,
        narration: e.narration,
        counterpartyLabel: counterparty,
        postedAt: tx.postedAt,
      };
    });
  }

  /**
   * Returns exact opening balance before `startIso` and all posted entries for the
   * customer's NGN wallet strictly inside `[startIso, endIso)` in chronological order.
   */
  public async listCustomerPeriodStatement(
    userId: string,
    startIso: string,
    endIso: string
  ): Promise<{ openingBalanceKobo: number; entries: CustomerStatementEntry[] } | null> {
    const wallet = await this.findCustomerWallet(userId);
    if (!wallet) return null;

    if (isDatabaseConfigured()) {
      const [openingRes, entriesRes] = await Promise.all([
        query<{ balance_after_kobo: string | number }>(
          `SELECT e.balance_after_kobo
             FROM ledger_entries e
             JOIN ledger_transactions t ON t.id = e.transaction_id
            WHERE e.account_id = $1
              AND t.posted_at < $2
            ORDER BY t.posted_at DESC, e.created_at DESC, e.entry_index DESC
            LIMIT 1`,
          [wallet.id, startIso]
        ),
        query<{
          entry_id: string;
          transaction_id: string;
          reference: string;
          transaction_type: string;
          status: string;
          direction: string;
          amount_kobo: string | number;
          fee_kobo: string | number;
          balance_after_kobo: string | number;
          narration: string;
          metadata: Record<string, unknown> | null;
          posted_at: Date | string;
        }>(
          `SELECT e.id AS entry_id,
                  t.id AS transaction_id,
                  t.reference,
                  t.transaction_type,
                  t.status,
                  e.direction,
                  e.amount_kobo,
                  t.fee_kobo,
                  e.balance_after_kobo,
                  e.narration,
                  t.metadata,
                  t.posted_at
             FROM ledger_entries e
             JOIN ledger_transactions t ON t.id = e.transaction_id
            WHERE e.account_id = $1
              AND t.posted_at >= $2
              AND t.posted_at < $3
            ORDER BY t.posted_at ASC, e.created_at ASC, e.entry_index ASC`,
          [wallet.id, startIso, endIso]
        ),
      ]);

      const openingBalanceKobo = openingRes.rows[0]
        ? Number(openingRes.rows[0].balance_after_kobo)
        : 0;

      const entries: CustomerStatementEntry[] = entriesRes.rows.map((r) => {
        const meta = r.metadata || {};
        const counterparty =
          r.direction === EntryDirection.DEBIT
            ? (typeof meta.recipientName === 'string' ? meta.recipientName : null)
            : (typeof meta.senderName === 'string' ? meta.senderName : null);
        return {
          entryId: r.entry_id,
          transactionId: r.transaction_id,
          reference: r.reference,
          transactionType: r.transaction_type as LedgerTransactionType,
          status: r.status as LedgerTransactionStatus,
          direction: r.direction as EntryDirection,
          amountKobo: Number(r.amount_kobo),
          feeKobo: Number(r.fee_kobo),
          balanceAfterKobo: Number(r.balance_after_kobo),
          narration: r.narration,
          counterpartyLabel: counterparty,
          postedAt: toIso(r.posted_at),
        };
      });

      return { openingBalanceKobo, entries };
    }

    const startMs = new Date(startIso).getTime();
    const endMs = new Date(endIso).getTime();

    const walletEntries = this.memEntries
      .filter((e) => e.accountId === wallet.id)
      .map((e, seq) => ({ entry: e, tx: this.memTransactions.get(e.transactionId)!, seq }))
      .filter((item) => Boolean(item.tx))
      .sort((a, b) => {
        const diff = new Date(a.tx.postedAt).getTime() - new Date(b.tx.postedAt).getTime();
        if (diff !== 0) return diff;
        if (a.entry.entryIndex !== b.entry.entryIndex) return a.entry.entryIndex - b.entry.entryIndex;
        return a.seq - b.seq;
      });

    let openingBalanceKobo = 0;
    const periodEntries: CustomerStatementEntry[] = [];

    for (const { entry, tx } of walletEntries) {
      const postedMs = new Date(tx.postedAt).getTime();
      if (postedMs < startMs) {
        openingBalanceKobo = entry.balanceAfterKobo;
      } else if (postedMs >= startMs && postedMs < endMs) {
        const meta = tx.metadata || {};
        const counterparty =
          entry.direction === EntryDirection.DEBIT
            ? (typeof meta.recipientName === 'string' ? meta.recipientName : null)
            : (typeof meta.senderName === 'string' ? meta.senderName : null);
        periodEntries.push({
          entryId: entry.id,
          transactionId: tx.id,
          reference: tx.reference,
          transactionType: tx.transactionType,
          status: tx.status,
          direction: entry.direction,
          amountKobo: entry.amountKobo,
          feeKobo: tx.feeKobo,
          balanceAfterKobo: entry.balanceAfterKobo,
          narration: entry.narration,
          counterpartyLabel: counterparty,
          postedAt: tx.postedAt,
        });
      }
    }

    return { openingBalanceKobo, entries: periodEntries };
  }

  public async getWalletOverview(userId: string): Promise<WalletOverviewResponse> {
    await this.ensureSystemAccounts();
    const kyc = await kycStore.getOrCreateProfile(userId);
    const kycLimits = KYC_TIER_LIMITS[kyc.currentTier];
    const eligibleForWallet = kyc.currentTier !== KycTier.TIER_0;
    const wallet = await this.findCustomerWallet(userId);

    const dailyLimitKobo = kycLimits.dailyTransactionLimitNgn * 100;
    const dailyOutgoingUsedKobo = wallet ? await this.getDailyOutgoingSpendKobo(wallet.id) : 0;
    const dailyOutgoingRemainingKobo = Math.max(0, dailyLimitKobo - dailyOutgoingUsedKobo);
    const availableBalanceKobo = wallet ? Math.max(0, wallet.balanceKobo - wallet.holdKobo) : 0;
    const [recentEntries, beneficiaries] = await Promise.all([
      wallet ? this.listCustomerStatement(userId, { limit: 15 }) : Promise.resolve([]),
      this.listBeneficiaries(userId),
    ]);

    return {
      eligibleForWallet,
      kycTier: kyc.currentTier,
      kycLimits,
      wallet,
      availableBalanceKobo,
      dailyOutgoingUsedKobo,
      dailyOutgoingRemainingKobo,
      recentEntries,
      beneficiaries,
    };
  }

  /**
   * Computes a live double-entry Trial Balance across every account and entry in the ledger.
   */
  public async getTrialBalance(): Promise<TrialBalanceReport> {
    await this.ensureSystemAccounts();
    const now = new Date().toISOString();

    const totalsByTypeKobo: Record<LedgerAccountType, number> = {
      [LedgerAccountType.ASSET]: 0,
      [LedgerAccountType.LIABILITY]: 0,
      [LedgerAccountType.REVENUE]: 0,
      [LedgerAccountType.EXPENSE]: 0,
    };

    if (isDatabaseConfigured()) {
      const [entryTotalsRes, accountTypeRes, txCountRes, custStatsRes, sysRes] = await Promise.all([
        query<{ direction: string; total: string }>(
          'SELECT direction, COALESCE(SUM(amount_kobo), 0)::text AS total FROM ledger_entries GROUP BY direction'
        ),
        query<{ account_type: string; total: string }>(
          'SELECT account_type, COALESCE(SUM(balance_kobo), 0)::text AS total FROM ledger_accounts GROUP BY account_type'
        ),
        query<{ count: string }>('SELECT COUNT(*)::text AS count FROM ledger_transactions'),
        query<{ count: string; total: string }>(
          `SELECT COUNT(*)::text AS count, COALESCE(SUM(balance_kobo), 0)::text AS total
             FROM ledger_accounts
            WHERE is_system = FALSE`
        ),
        query<LedgerAccountRow>(
          'SELECT * FROM ledger_accounts WHERE is_system = TRUE ORDER BY account_number ASC'
        ),
      ]);

      let totalDebitsKobo = 0;
      let totalCreditsKobo = 0;
      for (const r of entryTotalsRes.rows) {
        if (r.direction === EntryDirection.DEBIT) totalDebitsKobo = Number(r.total);
        else if (r.direction === EntryDirection.CREDIT) totalCreditsKobo = Number(r.total);
      }

      for (const r of accountTypeRes.rows) {
        const t = r.account_type as LedgerAccountType;
        if (t in totalsByTypeKobo) totalsByTypeKobo[t] = Number(r.total);
      }

      const discrepancyKobo = totalDebitsKobo - totalCreditsKobo;
      const accountingEquationDeltaKobo =
        totalsByTypeKobo[LedgerAccountType.ASSET] +
        totalsByTypeKobo[LedgerAccountType.EXPENSE] -
        (totalsByTypeKobo[LedgerAccountType.LIABILITY] +
          totalsByTypeKobo[LedgerAccountType.REVENUE]);

      return {
        currency: 'NGN',
        generatedAt: now,
        isBalanced: discrepancyKobo === 0 && accountingEquationDeltaKobo === 0,
        totalDebitsKobo,
        totalCreditsKobo,
        discrepancyKobo,
        totalsByTypeKobo,
        accountingEquationDeltaKobo,
        totalPostedTransactions: Number(txCountRes.rows[0]?.count || 0),
        totalCustomerWallets: Number(custStatsRes.rows[0]?.count || 0),
        totalCustomerLiabilityKobo: Number(custStatsRes.rows[0]?.total || 0),
        systemAccounts: sysRes.rows.map(mapAccountRow),
      };
    }

    let totalDebitsKobo = 0;
    let totalCreditsKobo = 0;
    for (const e of this.memEntries) {
      if (e.direction === EntryDirection.DEBIT) totalDebitsKobo += e.amountKobo;
      else totalCreditsKobo += e.amountKobo;
    }

    let totalCustomerWallets = 0;
    let totalCustomerLiabilityKobo = 0;
    const systemAccounts: LedgerAccountEntity[] = [];

    for (const acct of this.memAccounts.values()) {
      totalsByTypeKobo[acct.accountType] += acct.balanceKobo;
      if (acct.isSystem) {
        systemAccounts.push({ ...acct });
      } else {
        totalCustomerWallets += 1;
        totalCustomerLiabilityKobo += acct.balanceKobo;
      }
    }

    systemAccounts.sort((a, b) => a.accountNumber.localeCompare(b.accountNumber));
    const discrepancyKobo = totalDebitsKobo - totalCreditsKobo;
    const accountingEquationDeltaKobo =
      totalsByTypeKobo[LedgerAccountType.ASSET] +
      totalsByTypeKobo[LedgerAccountType.EXPENSE] -
      (totalsByTypeKobo[LedgerAccountType.LIABILITY] + totalsByTypeKobo[LedgerAccountType.REVENUE]);

    return {
      currency: 'NGN',
      generatedAt: now,
      isBalanced: discrepancyKobo === 0 && accountingEquationDeltaKobo === 0,
      totalDebitsKobo,
      totalCreditsKobo,
      discrepancyKobo,
      totalsByTypeKobo,
      accountingEquationDeltaKobo,
      totalPostedTransactions: this.memTransactions.size,
      totalCustomerWallets,
      totalCustomerLiabilityKobo,
      systemAccounts,
    };
  }

  public async listAllAccounts(
    params: { q?: string; onlyCustomer?: boolean; limit?: number } = {}
  ): Promise<Array<LedgerAccountEntity & { ownerEmail?: string | null; kycTier?: KycTier | null }>> {
    await this.ensureSystemAccounts();
    const safeLimit = Math.min(Math.max(1, Number(params.limit) || 50), 200);

    if (isDatabaseConfigured()) {
      const conditions: string[] = [];
      const values: unknown[] = [];

      if (params.onlyCustomer) {
        conditions.push('a.is_system = FALSE');
      }
      if (params.q && params.q.trim()) {
        values.push(`%${params.q.trim()}%`);
        const idx = values.length;
        conditions.push(
          `(a.account_number ILIKE $${idx} OR a.label ILIKE $${idx} OR COALESCE(u.email, '') ILIKE $${idx} OR a.id ILIKE $${idx})`
        );
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      values.push(safeLimit);

      const res = await query<
        LedgerAccountRow & { owner_email: string | null; current_tier: string | null }
      >(
        `SELECT a.*, u.email AS owner_email, k.current_tier
           FROM ledger_accounts a
           LEFT JOIN users u ON u.id = a.user_id
           LEFT JOIN kyc_profiles k ON k.user_id = a.user_id
           ${whereSql}
          ORDER BY a.is_system DESC, a.created_at DESC
          LIMIT $${values.length}`,
        values
      );

      return res.rows.map((r) => ({
        ...mapAccountRow(r),
        ownerEmail: r.owner_email,
        kycTier: (r.current_tier as KycTier | null) ?? null,
      }));
    }

    const result: Array<
      LedgerAccountEntity & { ownerEmail?: string | null; kycTier?: KycTier | null }
    > = [];
    for (const acct of this.memAccounts.values()) {
      if (params.onlyCustomer && acct.isSystem) continue;
      const user = acct.userId ? await userStore.findById(acct.userId) : undefined;
      const kyc = acct.userId ? await kycStore.getOrCreateProfile(acct.userId) : undefined;

      if (params.q && params.q.trim()) {
        const needle = params.q.trim().toLowerCase();
        const hay = `${acct.accountNumber} ${acct.label} ${user?.email || ''} ${acct.id}`.toLowerCase();
        if (!hay.includes(needle)) continue;
      }

      result.push({
        ...acct,
        ownerEmail: user?.email || null,
        kycTier: kyc?.currentTier || null,
      });
    }

    result.sort((a, b) => {
      if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return result.slice(0, safeLimit);
  }

  public async listAllTransactions(
    params: { limit?: number; type?: LedgerTransactionType | 'ALL'; accountId?: string } = {}
  ): Promise<LedgerTransactionRecord[]> {
    await this.ensureSystemAccounts();
    const safeLimit = Math.min(Math.max(1, Number(params.limit) || 40), 150);

    if (isDatabaseConfigured()) {
      const conditions: string[] = [];
      const values: unknown[] = [];

      if (params.type && params.type !== 'ALL') {
        values.push(params.type);
        conditions.push(`t.transaction_type = $${values.length}`);
      }
      if (params.accountId && params.accountId.trim()) {
        values.push(params.accountId.trim());
        conditions.push(
          `EXISTS (SELECT 1 FROM ledger_entries le WHERE le.transaction_id = t.id AND le.account_id = $${values.length})`
        );
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      values.push(safeLimit);

      const txRes = await query<LedgerTransactionRow>(
        `SELECT t.* FROM ledger_transactions t
           ${whereSql}
          ORDER BY t.posted_at DESC
          LIMIT $${values.length}`,
        values
      );

      if (txRes.rows.length === 0) return [];

      const txIds = txRes.rows.map((r) => r.id);
      const entriesRes = await query<LedgerEntryRow>(
        `SELECT e.*, a.account_number, a.label AS account_label
           FROM ledger_entries e
           JOIN ledger_accounts a ON a.id = e.account_id
          WHERE e.transaction_id = ANY($1::text[])
          ORDER BY e.entry_index ASC`,
        [txIds]
      );

      const byTx = new Map<string, LedgerEntryRecord[]>();
      for (const row of entriesRes.rows) {
        const list = byTx.get(row.transaction_id) || [];
        list.push(mapEntryRow(row));
        byTx.set(row.transaction_id, list);
      }

      return txRes.rows.map((row) => {
        const mapped = mapTransactionRow(row);
        return { ...mapped, entries: byTx.get(mapped.id) || [] };
      });
    }

    const list = Array.from(this.memTransactions.values())
      .filter((tx) => {
        if (params.type && params.type !== 'ALL' && tx.transactionType !== params.type) return false;
        if (params.accountId && params.accountId.trim()) {
          const hasAcct = this.memEntries.some(
            (e) => e.transactionId === tx.id && e.accountId === params.accountId!.trim()
          );
          if (!hasAcct) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.postedAt).getTime() - new Date(a.postedAt).getTime())
      .slice(0, safeLimit);

    return list.map((tx) => ({
      ...tx,
      entries: this.memEntries
        .filter((e) => e.transactionId === tx.id)
        .sort((a, b) => a.entryIndex - b.entryIndex),
    }));
  }

  public resetForTests(): void {
    this.memAccounts.clear();
    this.memTransactions.clear();
    this.memEntries = [];
    this.memBeneficiaries.clear();
  }
}

export const ledgerStore = new LedgerStoreService();
