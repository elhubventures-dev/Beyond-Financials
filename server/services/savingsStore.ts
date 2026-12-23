/**
 * Beyond Financials - Disciplined Savings Vaults Engine (Step 4)
 *
 * Accounting & Security Guarantees:
 * - 100% double-entry backed: every vault deposit/withdrawal posts a balanced journal against
 *   `SYS_SAVINGS_CUSTODY_NGN` via `ledgerStore.postBalancedJournal`.
 * - Invariant: SUM(savings_vaults.balance_kobo) === SYS_SAVINGS_CUSTODY_NGN.balance_kobo.
 * - Strict ownership checks (`vault.userId === userId`) prevent unauthorized cross-account access.
 * - Locked vaults enforce lock maturity; early withdrawal requires explicit confirmation and posts
 *   the disclosed early-break fee directly to `SYS_FEE_INCOME_NGN`.
 * - No fabricated interest rates or promised APY yields.
 */

import { isDatabaseConfigured, query, withTransaction } from '../db/pool';
import { CryptoService } from './cryptoService';
import { ledgerStore, assertPositiveIntegerKobo, PostJournalResult } from './ledgerStore';
import { kycStore } from './kycStore';
import { leadStore } from './leadStore';
import { KYC_TIER_LIMITS } from '../types/kyc';
import {
  EntryDirection,
  JournalLineInput,
  LedgerAccountStatus,
  LedgerTransactionType,
  SYSTEM_ACCOUNT_CODES,
} from '../types/ledger';
import {
  LOCKED_VAULT_EARLY_BREAK_BPS,
  SavingsOverviewResponse,
  SavingsVaultEntity,
  SavingsVaultStatus,
  SavingsVaultType,
} from '../types/savingsPayments';

const MAX_ACTIVE_VAULTS_PER_USER = 10;

interface SavingsVaultRow {
  id: string;
  user_id: string;
  name: string;
  category: string;
  vault_type: string;
  status: string;
  currency: string;
  balance_kobo: string | number;
  target_kobo: string | number | null;
  lock_until: Date | string | null;
  early_break_fee_bps: number;
  created_at: Date | string;
  updated_at: Date | string;
  closed_at: Date | string | null;
}

function toIso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapVaultRow(row: SavingsVaultRow): SavingsVaultEntity {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    category: row.category,
    vaultType: row.vault_type as SavingsVaultType,
    status: row.status as SavingsVaultStatus,
    currency: 'NGN',
    balanceKobo: Number(row.balance_kobo),
    targetKobo: row.target_kobo !== null && row.target_kobo !== undefined ? Number(row.target_kobo) : null,
    lockUntil: toIso(row.lock_until),
    earlyBreakFeeBps: Number(row.early_break_fee_bps),
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
    closedAt: toIso(row.closed_at),
  };
}

class SavingsStoreService {
  private memVaults = new Map<string, SavingsVaultEntity>();

  public async listUserVaults(userId: string): Promise<SavingsVaultEntity[]> {
    if (isDatabaseConfigured()) {
      const res = await query<SavingsVaultRow>(
        `SELECT * FROM savings_vaults
          WHERE user_id = $1
          ORDER BY CASE WHEN status = 'ACTIVE' THEN 0 ELSE 1 END, created_at DESC`,
        [userId]
      );
      return res.rows.map(mapVaultRow);
    }

    return Array.from(this.memVaults.values())
      .filter((v) => v.userId === userId)
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === SavingsVaultStatus.ACTIVE ? -1 : 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      })
      .map((v) => ({ ...v }));
  }

  public async findVaultById(vaultId: string): Promise<SavingsVaultEntity | null> {
    if (isDatabaseConfigured()) {
      const res = await query<SavingsVaultRow>(
        'SELECT * FROM savings_vaults WHERE id = $1 LIMIT 1',
        [vaultId]
      );
      return res.rows[0] ? mapVaultRow(res.rows[0]) : null;
    }
    const found = this.memVaults.get(vaultId);
    return found ? { ...found } : null;
  }

  public async getTotalSavingsCustodyKobo(): Promise<number> {
    if (isDatabaseConfigured()) {
      const res = await query<{ total: string }>(
        'SELECT COALESCE(SUM(balance_kobo), 0)::text AS total FROM savings_vaults'
      );
      return Number(res.rows[0]?.total || 0);
    }
    let total = 0;
    for (const v of this.memVaults.values()) {
      total += v.balanceKobo;
    }
    return total;
  }

  public async getSavingsOverview(userId: string): Promise<SavingsOverviewResponse> {
    const wallet = await ledgerStore.findCustomerWallet(userId);
    const vaults = await this.listUserVaults(userId);
    const activeVaults = vaults.filter((v) => v.status === SavingsVaultStatus.ACTIVE);
    const totalSavedKobo = activeVaults.reduce((sum, v) => sum + v.balanceKobo, 0);

    const recentTx = await ledgerStore.listAllTransactions({
      accountId: wallet?.id,
      limit: 30,
    });

    const recentVaultActivity = recentTx
      .filter(
        (tx) =>
          tx.transactionType === LedgerTransactionType.SAVINGS_DEPOSIT ||
          tx.transactionType === LedgerTransactionType.SAVINGS_WITHDRAWAL
      )
      .slice(0, 15)
      .map((tx) => ({
        transactionId: tx.id,
        reference: tx.reference,
        transactionType: tx.transactionType,
        vaultId: typeof tx.metadata?.vaultId === 'string' ? tx.metadata.vaultId : null,
        vaultName: typeof tx.metadata?.vaultName === 'string' ? tx.metadata.vaultName : null,
        amountKobo: tx.amountKobo,
        feeKobo: tx.feeKobo,
        narration: tx.narration,
        postedAt: tx.postedAt,
      }));

    return {
      eligible: Boolean(wallet),
      hasActiveWallet: Boolean(wallet && wallet.status === LedgerAccountStatus.ACTIVE),
      walletBalanceKobo: wallet ? Math.max(0, wallet.balanceKobo - wallet.holdKobo) : 0,
      totalSavedKobo,
      activeVaultCount: activeVaults.length,
      vaults,
      recentVaultActivity,
    };
  }

  public async createVault(
    userId: string,
    input: {
      name: string;
      category?: string;
      vaultType: SavingsVaultType;
      targetKobo?: number | null;
      lockUntil?: string | null;
    }
  ): Promise<SavingsVaultEntity> {
    const wallet = await ledgerStore.findCustomerWallet(userId);
    if (!wallet || wallet.status !== LedgerAccountStatus.ACTIVE) {
      throw new Error('Activate your NGN wallet before creating a Savings Vault.');
    }

    const cleanName = input.name.trim().slice(0, 80);
    if (cleanName.length < 2) {
      throw new Error('Vault name must be at least 2 characters.');
    }

    const cleanCategory = (input.category || 'General').trim().slice(0, 40) || 'General';
    if (
      input.vaultType !== SavingsVaultType.FLEXIBLE &&
      input.vaultType !== SavingsVaultType.LOCKED
    ) {
      throw new Error('Vault type must be FLEXIBLE or LOCKED.');
    }

    let targetKobo: number | null = null;
    if (input.targetKobo !== undefined && input.targetKobo !== null) {
      targetKobo = assertPositiveIntegerKobo(input.targetKobo, 'Savings target');
    }

    let lockUntilIso: string | null = null;
    let earlyBreakFeeBps = 0;

    if (input.vaultType === SavingsVaultType.LOCKED) {
      if (!input.lockUntil) {
        throw new Error('Locked vaults require a future maturity date.');
      }
      const lockDate = new Date(input.lockUntil);
      if (Number.isNaN(lockDate.getTime())) {
        throw new Error('Invalid lock maturity date.');
      }
      const minLockMs = Date.now() + 7 * 24 * 60 * 60 * 1000; // at least 7 days in future
      const maxLockMs = Date.now() + 5 * 365 * 24 * 60 * 60 * 1000; // up to 5 years
      if (lockDate.getTime() < minLockMs) {
        throw new Error('Locked vault maturity date must be at least 7 days from today.');
      }
      if (lockDate.getTime() > maxLockMs) {
        throw new Error('Locked vault maturity date cannot exceed 5 years.');
      }
      lockUntilIso = lockDate.toISOString();
      earlyBreakFeeBps = LOCKED_VAULT_EARLY_BREAK_BPS;
    }

    const existing = await this.listUserVaults(userId);
    const activeCount = existing.filter((v) => v.status === SavingsVaultStatus.ACTIVE).length;
    if (activeCount >= MAX_ACTIVE_VAULTS_PER_USER) {
      throw new Error(`You can hold up to ${MAX_ACTIVE_VAULTS_PER_USER} active savings vaults at once.`);
    }

    const id = CryptoService.generateId('sv', 10);
    const now = new Date().toISOString();

    if (isDatabaseConfigured()) {
      const res = await query<SavingsVaultRow>(
        `INSERT INTO savings_vaults
           (id, user_id, name, category, vault_type, status, currency, balance_kobo, target_kobo,
            lock_until, early_break_fee_bps, created_at, updated_at, closed_at)
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE', 'NGN', 0, $6, $7, $8, $9, $9, NULL)
         RETURNING *`,
        [id, userId, cleanName, cleanCategory, input.vaultType, targetKobo, lockUntilIso, earlyBreakFeeBps, now]
      );
      await leadStore.recordAudit({
        action: 'SAVINGS_VAULT_CREATED',
        actor: userId,
        targetId: id,
        details: { name: cleanName, vaultType: input.vaultType, targetKobo, lockUntil: lockUntilIso },
        level: 'INFO',
      });
      return mapVaultRow(res.rows[0]);
    }

    const vault: SavingsVaultEntity = {
      id,
      userId,
      name: cleanName,
      category: cleanCategory,
      vaultType: input.vaultType,
      status: SavingsVaultStatus.ACTIVE,
      currency: 'NGN',
      balanceKobo: 0,
      targetKobo,
      lockUntil: lockUntilIso,
      earlyBreakFeeBps,
      createdAt: now,
      updatedAt: now,
      closedAt: null,
    };
    this.memVaults.set(id, vault);
    await leadStore.recordAudit({
      action: 'SAVINGS_VAULT_CREATED',
      actor: userId,
      targetId: id,
      details: { name: cleanName, vaultType: input.vaultType, targetKobo, lockUntil: lockUntilIso },
      level: 'INFO',
    });
    return { ...vault };
  }

  /**
   * Moves funds from customer's NGN Wallet into a Savings Vault.
   * Double-Entry: DEBIT Customer Wallet / CREDIT SYS_SAVINGS_CUSTODY_NGN.
   */
  public async depositToVault(
    userId: string,
    vaultId: string,
    input: { amountKobo: number; narration?: string; idempotencyKey?: string }
  ): Promise<{ vault: SavingsVaultEntity; journal: PostJournalResult }> {
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, 'Deposit amount');

    const vault = await this.findVaultById(vaultId);
    if (!vault || vault.userId !== userId) {
      throw new Error('Savings vault not found.');
    }
    if (vault.status !== SavingsVaultStatus.ACTIVE) {
      throw new Error('This savings vault is closed and cannot receive deposits.');
    }

    const wallet = await ledgerStore.findCustomerWallet(userId);
    if (!wallet || wallet.status !== LedgerAccountStatus.ACTIVE) {
      throw new Error('Your NGN wallet must be active to fund a savings vault.');
    }

    const savingsCustody = await ledgerStore.getSystemAccountByCode(
      SYSTEM_ACCOUNT_CODES.SAVINGS_CUSTODY_NGN
    );
    const scopedIdempotency = input.idempotencyKey?.trim()
      ? `sav_dep:${userId}:${vaultId}:${input.idempotencyKey.trim()}`
      : undefined;

    const cleanNarration = (input.narration?.trim() || `Deposit to ${vault.name}`).slice(0, 180);

    const journal = await ledgerStore.postBalancedJournal({
      transactionType: LedgerTransactionType.SAVINGS_DEPOSIT,
      amountKobo,
      feeKobo: 0,
      narration: cleanNarration,
      initiatedBy: userId,
      idempotencyKey: scopedIdempotency,
      metadata: {
        vaultId: vault.id,
        vaultName: vault.name,
        vaultType: vault.vaultType,
        userId,
      },
      lines: [
        {
          accountId: wallet.id,
          direction: EntryDirection.DEBIT,
          amountKobo,
          narration: `Savings deposit -> ${vault.name}`,
        },
        {
          accountId: savingsCustody.id,
          direction: EntryDirection.CREDIT,
          amountKobo,
          narration: `Savings custody credit (${vault.name})`,
        },
      ],
    });

    if (journal.idempotentReplay) {
      const latest = (await this.findVaultById(vaultId)) || vault;
      return { vault: latest, journal };
    }

    const updatedVault = await this.adjustVaultBalance(vaultId, amountKobo);
    return { vault: updatedVault, journal };
  }

  /**
   * Withdraws funds from a Savings Vault back to the customer's NGN Wallet.
   * For LOCKED vaults before maturity: requires `confirmEarlyBreak: true` and deducts
   * the disclosed early-break fee into `SYS_FEE_INCOME_NGN`.
   */
  public async withdrawFromVault(
    userId: string,
    vaultId: string,
    input: {
      amountKobo: number;
      narration?: string;
      idempotencyKey?: string;
      confirmEarlyBreak?: boolean;
    }
  ): Promise<{ vault: SavingsVaultEntity; journal: PostJournalResult; penaltyKobo: number }> {
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, 'Withdrawal amount');

    const vault = await this.findVaultById(vaultId);
    if (!vault || vault.userId !== userId) {
      throw new Error('Savings vault not found.');
    }
    if (vault.status !== SavingsVaultStatus.ACTIVE) {
      throw new Error('This savings vault is closed.');
    }

    const wallet = await ledgerStore.findCustomerWallet(userId);
    if (!wallet || wallet.status !== LedgerAccountStatus.ACTIVE) {
      throw new Error('Your NGN wallet must be active to receive vault withdrawals.');
    }

    const isLockedAndUnmatured =
      vault.vaultType === SavingsVaultType.LOCKED &&
      vault.lockUntil !== null &&
      new Date(vault.lockUntil).getTime() > Date.now();

    if (isLockedAndUnmatured && !input.confirmEarlyBreak) {
      const pct = (vault.earlyBreakFeeBps / 100).toFixed(2);
      throw new Error(
        `This vault is locked until ${new Date(vault.lockUntil!).toLocaleDateString('en-NG')}. Confirm early withdrawal to proceed with the ${pct}% early-break fee.`
      );
    }

    const penaltyKobo = isLockedAndUnmatured
      ? Math.floor((amountKobo * vault.earlyBreakFeeBps) / 10_000)
      : 0;
    const netToWalletKobo = amountKobo - penaltyKobo;
    if (netToWalletKobo <= 0) {
      throw new Error('Withdrawal amount is too small after the early-break fee.');
    }

    const kyc = await kycStore.getOrCreateProfile(userId);
    const limits = KYC_TIER_LIMITS[kyc.currentTier];
    const maxCapKobo =
      limits.maxWalletBalanceNgn === null ? null : limits.maxWalletBalanceNgn * 100;

    const savingsCustody = await ledgerStore.getSystemAccountByCode(
      SYSTEM_ACCOUNT_CODES.SAVINGS_CUSTODY_NGN
    );
    const feeIncome = await ledgerStore.getSystemAccountByCode(
      SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN
    );

    const scopedIdempotency = input.idempotencyKey?.trim()
      ? `sav_wdr:${userId}:${vaultId}:${input.idempotencyKey.trim()}`
      : undefined;

    // Atomically reserve/check vault balance before posting journal
    let reserved = false;
    if (!scopedIdempotency) {
      await this.debitVaultBalanceChecked(vaultId, userId, amountKobo);
      reserved = true;
    } else {
      // Check whether this idempotency key already posted before debiting vault
      const existingCheck = await ledgerStore.listAllTransactions({ accountId: wallet.id, limit: 50 });
      const alreadyPosted = existingCheck.find((t) => t.idempotencyKey === scopedIdempotency);
      if (!alreadyPosted) {
        await this.debitVaultBalanceChecked(vaultId, userId, amountKobo);
        reserved = true;
      }
    }

    const lines: JournalLineInput[] = [
      {
        accountId: savingsCustody.id,
        direction: EntryDirection.DEBIT,
        amountKobo,
        narration: `Savings custody release (${vault.name})`,
      },
      {
        accountId: wallet.id,
        direction: EntryDirection.CREDIT,
        amountKobo: netToWalletKobo,
        narration: `Withdrawal from ${vault.name}`,
      },
    ];

    if (penaltyKobo > 0) {
      lines.push({
        accountId: feeIncome.id,
        direction: EntryDirection.CREDIT,
        amountKobo: penaltyKobo,
        narration: `Locked vault early-break fee (${vault.name})`,
      });
    }

    try {
      const journal = await ledgerStore.postBalancedJournal({
        transactionType: LedgerTransactionType.SAVINGS_WITHDRAWAL,
        amountKobo,
        feeKobo: penaltyKobo,
        narration: (input.narration?.trim() || `Withdrawal from ${vault.name}`).slice(0, 180),
        initiatedBy: userId,
        idempotencyKey: scopedIdempotency,
        metadata: {
          vaultId: vault.id,
          vaultName: vault.name,
          vaultType: vault.vaultType,
          earlyBreak: isLockedAndUnmatured,
          penaltyKobo,
          userId,
        },
        maxBalanceByAccountKobo: {
          [wallet.id]: maxCapKobo,
        },
        lines,
      });

      const latest = (await this.findVaultById(vaultId)) || vault;
      return {
        vault: latest,
        journal,
        penaltyKobo: journal.transaction.feeKobo,
      };
    } catch (err) {
      // Compensate vault balance if journal posting failed (e.g., wallet cap exceeded)
      if (reserved) {
        await this.adjustVaultBalance(vaultId, amountKobo);
      }
      throw err;
    }
  }

  public async closeVault(userId: string, vaultId: string): Promise<SavingsVaultEntity> {
    const vault = await this.findVaultById(vaultId);
    if (!vault || vault.userId !== userId) {
      throw new Error('Savings vault not found.');
    }
    if (vault.status === SavingsVaultStatus.CLOSED) {
      return vault;
    }
    if (vault.balanceKobo > 0) {
      throw new Error('Withdraw all funds from this vault before closing it.');
    }

    const now = new Date().toISOString();
    if (isDatabaseConfigured()) {
      const res = await query<SavingsVaultRow>(
        `UPDATE savings_vaults
            SET status = 'CLOSED', closed_at = $3, updated_at = $3
          WHERE id = $1 AND user_id = $2 AND balance_kobo = 0
          RETURNING *`,
        [vaultId, userId, now]
      );
      if (!res.rows[0]) {
        throw new Error('Withdraw all funds from this vault before closing it.');
      }
      return mapVaultRow(res.rows[0]);
    }

    const mem = this.memVaults.get(vaultId)!;
    if (mem.balanceKobo > 0) {
      throw new Error('Withdraw all funds from this vault before closing it.');
    }
    mem.status = SavingsVaultStatus.CLOSED;
    mem.closedAt = now;
    mem.updatedAt = now;
    return { ...mem };
  }

  private async adjustVaultBalance(vaultId: string, deltaKobo: number): Promise<SavingsVaultEntity> {
    const now = new Date().toISOString();
    if (isDatabaseConfigured()) {
      const res = await query<SavingsVaultRow>(
        `UPDATE savings_vaults
            SET balance_kobo = balance_kobo + $2, updated_at = $3
          WHERE id = $1
          RETURNING *`,
        [vaultId, deltaKobo, now]
      );
      if (!res.rows[0]) throw new Error('Savings vault not found.');
      return mapVaultRow(res.rows[0]);
    }
    const mem = this.memVaults.get(vaultId);
    if (!mem) throw new Error('Savings vault not found.');
    mem.balanceKobo += deltaKobo;
    mem.updatedAt = now;
    return { ...mem };
  }

  private async debitVaultBalanceChecked(
    vaultId: string,
    userId: string,
    amountKobo: number
  ): Promise<SavingsVaultEntity> {
    const now = new Date().toISOString();
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        const res = await client.query<SavingsVaultRow>(
          'SELECT * FROM savings_vaults WHERE id = $1 AND user_id = $2 FOR UPDATE',
          [vaultId, userId]
        );
        if (!res.rows[0]) throw new Error('Savings vault not found.');
        const current = mapVaultRow(res.rows[0]);
        if (current.status !== SavingsVaultStatus.ACTIVE) {
          throw new Error('This savings vault is closed.');
        }
        if (current.balanceKobo < amountKobo) {
          throw new Error('Insufficient balance in this savings vault.');
        }
        const updated = await client.query<SavingsVaultRow>(
          `UPDATE savings_vaults
              SET balance_kobo = balance_kobo - $2, updated_at = $3
            WHERE id = $1
            RETURNING *`,
          [vaultId, amountKobo, now]
        );
        return mapVaultRow(updated.rows[0]);
      });
    }

    const mem = this.memVaults.get(vaultId);
    if (!mem || mem.userId !== userId) throw new Error('Savings vault not found.');
    if (mem.status !== SavingsVaultStatus.ACTIVE) throw new Error('This savings vault is closed.');
    if (mem.balanceKobo < amountKobo) {
      throw new Error('Insufficient balance in this savings vault.');
    }
    mem.balanceKobo -= amountKobo;
    mem.updatedAt = now;
    return { ...mem };
  }
}

export const savingsStore = new SavingsStoreService();
