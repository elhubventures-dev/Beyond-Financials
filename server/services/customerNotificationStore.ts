/**
 * Beyond Financials - Customer In-App Notification & Transactional Alert Store
 *
 * Security & Reliability Controls:
 * - Strictly scoped per authenticated customer (`userId`) on all reads and mutations
 * - Parameterized SQL queries in PostgreSQL with full in-memory test fallback
 * - Strict allowlist validation for `actionUrl` (internal `/app*` paths only; blocks `javascript:` / external redirects)
 * - Best-effort transactional email dispatch honoring customer notification preferences; never throws to callers
 */

import { isDatabaseConfigured, query } from '../db/pool';
import {
  CustomerNotificationPreferences,
  CustomerNotificationRecord,
  NotificationCategory,
  NotificationSeverity,
} from '../types/notificationsStatements';
import { CryptoService } from './cryptoService';
import { ledgerStore } from './ledgerStore';
import { userStore } from './userStore';
import {
  notifyAccountAlert,
  notifyTransactionReceipt,
  PublicEmailStatus,
} from './notificationService';

interface NotificationRow {
  id: string;
  user_id: string;
  category: string;
  severity: string;
  title: string;
  message: string;
  action_url: string | null;
  reference: string | null;
  metadata: Record<string, unknown> | null;
  is_read: boolean;
  read_at: Date | string | null;
  email_status: string | null;
  created_at: Date | string;
}

interface PreferenceRow {
  user_id: string;
  email_wallet_alerts: boolean;
  email_loan_alerts: boolean;
  email_bill_receipts: boolean;
  email_investment_alerts: boolean;
  email_kyc_security_alerts: boolean;
  in_app_enabled: boolean;
  updated_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return toIso(value);
}

export function sanitizeActionUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!/^\/app(\/[a-z0-9-]+)*(\?[a-zA-Z0-9_=&-]+)?$/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function formatNairaFromKobo(kobo: number): string {
  const naira = kobo / 100;
  return `₦${naira.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function mapNotificationRow(row: NotificationRow): CustomerNotificationRecord {
  return {
    id: row.id,
    userId: row.user_id,
    category: row.category as NotificationCategory,
    severity: row.severity as NotificationSeverity,
    title: row.title,
    message: row.message,
    actionUrl: row.action_url,
    reference: row.reference,
    metadata: row.metadata || {},
    isRead: Boolean(row.is_read),
    readAt: toIsoOrNull(row.read_at),
    emailStatus: row.email_status,
    createdAt: toIso(row.created_at),
  };
}

function defaultPreferences(userId: string): CustomerNotificationPreferences {
  return {
    userId,
    emailWalletAlerts: true,
    emailLoanAlerts: true,
    emailBillReceipts: true,
    emailInvestmentAlerts: true,
    emailKycSecurityAlerts: true,
    inAppEnabled: true,
    updatedAt: new Date().toISOString(),
  };
}

function mapPreferenceRow(row: PreferenceRow): CustomerNotificationPreferences {
  return {
    userId: row.user_id,
    emailWalletAlerts: Boolean(row.email_wallet_alerts),
    emailLoanAlerts: Boolean(row.email_loan_alerts),
    emailBillReceipts: Boolean(row.email_bill_receipts),
    emailInvestmentAlerts: Boolean(row.email_investment_alerts),
    emailKycSecurityAlerts: Boolean(row.email_kyc_security_alerts),
    inAppEnabled: Boolean(row.in_app_enabled),
    updatedAt: toIso(row.updated_at),
  };
}

export interface DispatchNotificationInput {
  userId: string;
  category: NotificationCategory;
  severity?: NotificationSeverity;
  title: string;
  message: string;
  actionUrl?: string;
  reference?: string;
  metadata?: Record<string, unknown>;
  /** Optional transactional email receipt or alert payload */
  email?:
    | {
        kind: 'receipt';
        amountKobo: number;
        availableBalanceKobo?: number;
        directionLabel?: string;
        counterparty?: string;
        token?: string;
        idempotencyKey: string;
      }
    | {
        kind: 'alert';
        statusLabel: string;
        availableBalanceKobo?: number;
        idempotencyKey: string;
      };
}

class CustomerNotificationStoreService {
  private memNotifications = new Map<string, CustomerNotificationRecord>();
  private memPreferences = new Map<string, CustomerNotificationPreferences>();

  public async getPreferences(userId: string): Promise<CustomerNotificationPreferences> {
    if (isDatabaseConfigured()) {
      const res = await query<PreferenceRow>(
        'SELECT * FROM customer_notification_preferences WHERE user_id = $1 LIMIT 1',
        [userId]
      );
      if (res.rows[0]) {
        return mapPreferenceRow(res.rows[0]);
      }
      const defaults = defaultPreferences(userId);
      await query(
        `INSERT INTO customer_notification_preferences
           (user_id, email_wallet_alerts, email_loan_alerts, email_bill_receipts, email_investment_alerts, email_kyc_security_alerts, in_app_enabled, updated_at)
         VALUES ($1, TRUE, TRUE, TRUE, TRUE, TRUE, TRUE, $2)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId, defaults.updatedAt]
      );
      return defaults;
    }

    let existing = this.memPreferences.get(userId);
    if (!existing) {
      existing = defaultPreferences(userId);
      this.memPreferences.set(userId, existing);
    }
    return { ...existing };
  }

  public async updatePreferences(
    userId: string,
    patch: Partial<Omit<CustomerNotificationPreferences, 'userId' | 'updatedAt'>>
  ): Promise<CustomerNotificationPreferences> {
    const current = await this.getPreferences(userId);
    const updated: CustomerNotificationPreferences = {
      userId,
      emailWalletAlerts:
        typeof patch.emailWalletAlerts === 'boolean'
          ? patch.emailWalletAlerts
          : current.emailWalletAlerts,
      emailLoanAlerts:
        typeof patch.emailLoanAlerts === 'boolean' ? patch.emailLoanAlerts : current.emailLoanAlerts,
      emailBillReceipts:
        typeof patch.emailBillReceipts === 'boolean'
          ? patch.emailBillReceipts
          : current.emailBillReceipts,
      emailInvestmentAlerts:
        typeof patch.emailInvestmentAlerts === 'boolean'
          ? patch.emailInvestmentAlerts
          : current.emailInvestmentAlerts,
      emailKycSecurityAlerts:
        typeof patch.emailKycSecurityAlerts === 'boolean'
          ? patch.emailKycSecurityAlerts
          : current.emailKycSecurityAlerts,
      inAppEnabled:
        typeof patch.inAppEnabled === 'boolean' ? patch.inAppEnabled : current.inAppEnabled,
      updatedAt: new Date().toISOString(),
    };

    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO customer_notification_preferences
           (user_id, email_wallet_alerts, email_loan_alerts, email_bill_receipts, email_investment_alerts, email_kyc_security_alerts, in_app_enabled, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (user_id) DO UPDATE SET
           email_wallet_alerts = EXCLUDED.email_wallet_alerts,
           email_loan_alerts = EXCLUDED.email_loan_alerts,
           email_bill_receipts = EXCLUDED.email_bill_receipts,
           email_investment_alerts = EXCLUDED.email_investment_alerts,
           email_kyc_security_alerts = EXCLUDED.email_kyc_security_alerts,
           in_app_enabled = EXCLUDED.in_app_enabled,
           updated_at = EXCLUDED.updated_at`,
        [
          updated.userId,
          updated.emailWalletAlerts,
          updated.emailLoanAlerts,
          updated.emailBillReceipts,
          updated.emailInvestmentAlerts,
          updated.emailKycSecurityAlerts,
          updated.inAppEnabled,
          updated.updatedAt,
        ]
      );
      return updated;
    }

    this.memPreferences.set(userId, updated);
    return { ...updated };
  }

  private shouldSendEmailForCategory(
    category: NotificationCategory,
    prefs: CustomerNotificationPreferences
  ): boolean {
    switch (category) {
      case NotificationCategory.WALLET:
      case NotificationCategory.SAVINGS:
        return prefs.emailWalletAlerts;
      case NotificationCategory.LOANS:
        return prefs.emailLoanAlerts;
      case NotificationCategory.BILLS:
        return prefs.emailBillReceipts;
      case NotificationCategory.INVESTMENTS:
        return prefs.emailInvestmentAlerts;
      case NotificationCategory.KYC:
      case NotificationCategory.SECURITY:
        return prefs.emailKycSecurityAlerts;
      default:
        return true;
    }
  }

  /**
   * Persists an in-app notification and optionally dispatches a transactional email receipt/alert.
   * Never throws to financial callers so core ledger transactions are never disrupted.
   */
  public async dispatch(input: DispatchNotificationInput): Promise<CustomerNotificationRecord | null> {
    try {
      const prefs = await this.getPreferences(input.userId);
      const safeActionUrl = sanitizeActionUrl(input.actionUrl);
      const now = new Date().toISOString();
      let emailStatus: PublicEmailStatus | null = null;

      if (input.email && this.shouldSendEmailForCategory(input.category, prefs)) {
        const user = await userStore.findById(input.userId);
        if (user && user.email) {
          if (input.email.kind === 'receipt') {
            let availableBalanceKobo = input.email.availableBalanceKobo;
            if (typeof availableBalanceKobo !== 'number' || !Number.isFinite(availableBalanceKobo)) {
              const wallet = await ledgerStore.findCustomerWallet(input.userId);
              if (wallet) {
                availableBalanceKobo = Math.max(0, wallet.balanceKobo - wallet.holdKobo);
              }
            }
            const availableBalanceFormatted =
              typeof availableBalanceKobo === 'number' && Number.isFinite(availableBalanceKobo)
                ? formatNairaFromKobo(Math.max(0, availableBalanceKobo))
                : undefined;

            emailStatus = await notifyTransactionReceipt({
              email: user.email,
              firstName: user.firstName,
              heading: input.title,
              summary: input.message,
              reference: input.reference || 'N/A',
              amountFormatted: formatNairaFromKobo(input.email.amountKobo),
              availableBalanceFormatted,
              directionLabel: input.email.directionLabel,
              counterparty: input.email.counterparty,
              token: input.email.token,
              occurredAt: now,
              actionPath: safeActionUrl || '/app/statements',
              idempotencyKey: input.email.idempotencyKey,
            });
          } else {
            const availableBalanceFormatted =
              typeof input.email.availableBalanceKobo === 'number' &&
              Number.isFinite(input.email.availableBalanceKobo)
                ? formatNairaFromKobo(Math.max(0, input.email.availableBalanceKobo))
                : undefined;

            emailStatus = await notifyAccountAlert({
              email: user.email,
              firstName: user.firstName,
              heading: input.title,
              summary: input.message,
              reference: input.reference,
              statusLabel: input.email.statusLabel,
              availableBalanceFormatted,
              occurredAt: now,
              actionPath: safeActionUrl || '/app',
              idempotencyKey: input.email.idempotencyKey,
            });
          }
        }
      }

      const mustDeliverInApp =
        prefs.inAppEnabled ||
        input.category === NotificationCategory.SECURITY ||
        input.category === NotificationCategory.KYC;

      if (!mustDeliverInApp) {
        return null;
      }

      const record: CustomerNotificationRecord = {
        id: CryptoService.generateId('ntf', 10),
        userId: input.userId,
        category: input.category,
        severity: input.severity || NotificationSeverity.INFO,
        title: input.title.trim().slice(0, 140),
        message: input.message.trim().slice(0, 500),
        actionUrl: safeActionUrl,
        reference: input.reference ? input.reference.trim().slice(0, 100) : null,
        metadata: input.metadata || {},
        isRead: false,
        readAt: null,
        emailStatus,
        createdAt: now,
      };

      if (isDatabaseConfigured()) {
        await query(
          `INSERT INTO customer_notifications
             (id, user_id, category, severity, title, message, action_url, reference, metadata, is_read, read_at, email_status, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, FALSE, NULL, $10, $11)`,
          [
            record.id,
            record.userId,
            record.category,
            record.severity,
            record.title,
            record.message,
            record.actionUrl,
            record.reference,
            JSON.stringify(record.metadata),
            record.emailStatus,
            record.createdAt,
          ]
        );
        return record;
      }

      this.memNotifications.set(record.id, record);
      return { ...record };
    } catch (err) {
      console.error(
        '[NOTIFICATION_STORE] dispatch failed:',
        err instanceof Error ? err.message : 'unknown_error'
      );
      return null;
    }
  }

  public async listForUser(
    userId: string,
    opts: { limit?: number; unreadOnly?: boolean; category?: NotificationCategory } = {}
  ): Promise<{
    notifications: CustomerNotificationRecord[];
    unreadCount: number;
    preferences: CustomerNotificationPreferences;
  }> {
    const safeLimit = Math.min(Math.max(1, Number(opts.limit) || 30), 100);
    const preferences = await this.getPreferences(userId);

    if (isDatabaseConfigured()) {
      const where: string[] = ['user_id = $1'];
      const values: unknown[] = [userId];

      if (opts.unreadOnly) {
        where.push('is_read = FALSE');
      }
      if (opts.category) {
        values.push(opts.category);
        where.push(`category = $${values.length}`);
      }
      values.push(safeLimit);

      const [rowsRes, countRes] = await Promise.all([
        query<NotificationRow>(
          `SELECT * FROM customer_notifications
            WHERE ${where.join(' AND ')}
            ORDER BY created_at DESC
            LIMIT $${values.length}`,
          values
        ),
        query<{ cnt: string | number }>(
          'SELECT COUNT(*) AS cnt FROM customer_notifications WHERE user_id = $1 AND is_read = FALSE',
          [userId]
        ),
      ]);

      return {
        notifications: rowsRes.rows.map(mapNotificationRow),
        unreadCount: Number(countRes.rows[0]?.cnt || 0),
        preferences,
      };
    }

    const allUser = Array.from(this.memNotifications.values())
      .filter((n) => n.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const unreadCount = allUser.filter((n) => !n.isRead).length;
    const filtered = allUser
      .filter((n) => {
        if (opts.unreadOnly && n.isRead) return false;
        if (opts.category && n.category !== opts.category) return false;
        return true;
      })
      .slice(0, safeLimit)
      .map((n) => ({ ...n }));

    return { notifications: filtered, unreadCount, preferences };
  }

  public async markRead(
    userId: string,
    notificationId: string
  ): Promise<CustomerNotificationRecord | null> {
    const now = new Date().toISOString();

    if (isDatabaseConfigured()) {
      const res = await query<NotificationRow>(
        `UPDATE customer_notifications
            SET is_read = TRUE,
                read_at = COALESCE(read_at, $3)
          WHERE id = $1 AND user_id = $2
          RETURNING *`,
        [notificationId, userId, now]
      );
      return res.rows[0] ? mapNotificationRow(res.rows[0]) : null;
    }

    const existing = this.memNotifications.get(notificationId);
    if (!existing || existing.userId !== userId) return null;
    existing.isRead = true;
    existing.readAt = existing.readAt || now;
    return { ...existing };
  }

  public async markAllRead(userId: string): Promise<number> {
    const now = new Date().toISOString();

    if (isDatabaseConfigured()) {
      const res = await query(
        `UPDATE customer_notifications
            SET is_read = TRUE,
                read_at = $2
          WHERE user_id = $1 AND is_read = FALSE`,
        [userId, now]
      );
      return res.rowCount || 0;
    }

    let updated = 0;
    for (const item of this.memNotifications.values()) {
      if (item.userId === userId && !item.isRead) {
        item.isRead = true;
        item.readAt = now;
        updated += 1;
      }
    }
    return updated;
  }

  public resetForTests(): void {
    if (process.env.NODE_ENV === 'production') return;
    this.memNotifications.clear();
    this.memPreferences.clear();
  }
}

export const customerNotificationStore = new CustomerNotificationStoreService();
