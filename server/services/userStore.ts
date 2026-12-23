/**
 * Beyond Financials - Identity & Access Store
 *
 * Core Responsibilities:
 * - Persistent PostgreSQL storage when DATABASE_URL is configured (with ACID transactions)
 * - Hermetic in-memory fallback for automated tests / unconfigured local preview
 * - Scrypt password hashing & brute-force lockout enforcement
 * - Session lifecycle management (creation, sliding activity, revocation)
 * - SHA-256 hashed password recovery & email verification tokens
 * - Security event audit trail
 * - Strict separation from WaitlistLead store
 */

import { PoolClient } from 'pg';
import {
  AccountType,
  AuthTransport,
  IssuedSession,
  PublicStaffInvitation,
  SessionValidationResult,
  StaffInvitationEntity,
  StaffInvitationStatus,
  StaffMemberSummary,
  UserEntity,
  UserProfile,
  UserSession,
  SessionInfo,
  UserStatus,
  UserRole,
  Permission,
  SecurityEvent,
  SecurityEventType,
  PasswordResetRecord,
  EmailVerificationRecord,
} from '../types/auth';
import { CryptoService } from './cryptoService';
import { RbacService } from './rbacService';
import { isDatabaseConfigured, query, withTransaction } from '../db/pool';

export class StaffDomainError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number = 400, code: string = 'STAFF_MANAGEMENT_ERROR') {
    super(message);
    this.name = 'StaffDomainError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

interface UserRow {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  country: string;
  country_code: string;
  timezone: string;
  locale: string;
  password_hash: string;
  passcode_hash?: string | null;
  passcode_updated_at?: Date | string | null;
  avatar_mime_type?: string | null;
  avatar_updated_at?: Date | string | null;
  account_type?: string | null;
  status: string;
  roles: string[];
  permissions: string[];
  failed_login_attempts: number;
  locked_until: Date | string | null;
  email_verified_at: Date | string | null;
  phone_verified_at: Date | string | null;
  last_login_at: Date | string | null;
  last_password_change_at: Date | string | null;
  terms_accepted_at: Date | string;
  terms_version: string;
  invited_by?: string | null;
  invited_at?: Date | string | null;
  suspended_at?: Date | string | null;
  suspended_by?: string | null;
  suspension_reason?: string | null;
  deactivated_at?: Date | string | null;
  deactivated_by?: string | null;
  deactivation_reason?: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface SessionRow {
  id: string;
  user_id: string;
  token_hash: string | null;
  csrf_token: string | null;
  auth_transport: string | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: Date | string;
  last_active_at: Date | string;
  last_reauth_at?: Date | string | null;
  expires_at: Date | string;
  absolute_expires_at: Date | string | null;
  is_revoked: boolean;
}

interface SecurityEventRow {
  id: string;
  event_type: string;
  actor_user_id: string | null;
  target_user_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  metadata: Record<string, unknown> | null;
  created_at: Date | string;
}

interface TokenRow {
  token_hash: string;
  user_id: string;
  email: string;
  expires_at: Date | string;
  is_used: boolean;
  created_at: Date | string;
}

interface StaffInvitationRow {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  assigned_roles: string[];
  token_hash: string;
  status: string;
  invited_by: string;
  accepted_user_id: string | null;
  accepted_at: Date | string | null;
  revoked_by: string | null;
  revoked_at: Date | string | null;
  reason: string | null;
  expires_at: Date | string;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapStaffInvitationRow(row: StaffInvitationRow): StaffInvitationEntity {
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    phone: row.phone ?? null,
    assignedRoles: (row.assigned_roles || []) as UserRole[],
    tokenHash: row.token_hash,
    status: row.status as StaffInvitationStatus,
    invitedBy: row.invited_by,
    acceptedUserId: row.accepted_user_id ?? null,
    acceptedAt: toIso(row.accepted_at),
    revokedBy: row.revoked_by ?? null,
    revokedAt: toIso(row.revoked_at),
    reason: row.reason ?? null,
    expiresAt: toIso(row.expires_at) || new Date().toISOString(),
    createdAt: toIso(row.created_at) || new Date().toISOString(),
    updatedAt: toIso(row.updated_at) || new Date().toISOString(),
  };
}

function maskEmailAddress(email: string): string {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.indexOf('@');
  if (atIndex <= 1) {
    return atIndex === 1 ? `${normalized[0]}***@${normalized.slice(2)}` : '***';
  }
  return `${normalized.slice(0, 2)}***@${normalized.slice(atIndex + 1)}`;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapUserRow(row: UserRow): UserEntity {
  const roles = (row.roles || [UserRole.CUSTOMER]) as UserRole[];
  const accountType: AccountType =
    row.account_type === AccountType.STAFF
      ? AccountType.STAFF
      : row.account_type === AccountType.CUSTOMER
        ? AccountType.CUSTOMER
        : RbacService.hasAnyStaffRole(roles)
          ? AccountType.STAFF
          : AccountType.CUSTOMER;
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    country: row.country,
    countryCode: row.country_code,
    timezone: row.timezone,
    locale: row.locale,
    passwordHash: row.password_hash,
    passcodeHash: row.passcode_hash ?? null,
    passcodeUpdatedAt: toIso(row.passcode_updated_at),
    avatarMimeType: row.avatar_mime_type ?? null,
    avatarUpdatedAt: toIso(row.avatar_updated_at),
    accountType,
    status: row.status as UserStatus,
    roles,
    permissions: RbacService.getPermissionsForRoles(roles),
    failedLoginAttempts: Number(row.failed_login_attempts || 0),
    lockedUntil: toIso(row.locked_until),
    emailVerifiedAt: toIso(row.email_verified_at),
    phoneVerifiedAt: toIso(row.phone_verified_at),
    lastLoginAt: toIso(row.last_login_at),
    lastPasswordChangeAt: toIso(row.last_password_change_at),
    termsAcceptedAt: toIso(row.terms_accepted_at) || new Date().toISOString(),
    termsVersion: row.terms_version,
    invitedBy: row.invited_by ?? null,
    invitedAt: toIso(row.invited_at),
    suspendedAt: toIso(row.suspended_at),
    suspendedBy: row.suspended_by ?? null,
    suspensionReason: row.suspension_reason ?? null,
    deactivatedAt: toIso(row.deactivated_at),
    deactivatedBy: row.deactivated_by ?? null,
    deactivationReason: row.deactivation_reason ?? null,
    createdAt: toIso(row.created_at) || new Date().toISOString(),
    updatedAt: toIso(row.updated_at) || new Date().toISOString(),
  };
}

function mapSessionRow(row: SessionRow): UserSession {
  const expiresAt = toIso(row.expires_at) || new Date().toISOString();
  return {
    id: row.id,
    userId: row.user_id,
    tokenHash: row.token_hash || '',
    csrfToken: row.csrf_token || '',
    authTransport: row.auth_transport === 'cookie' ? 'cookie' : 'bearer',
    ipAddress: row.ip_address ?? undefined,
    userAgent: row.user_agent ?? undefined,
    createdAt: toIso(row.created_at) || new Date().toISOString(),
    lastActiveAt: toIso(row.last_active_at) || new Date().toISOString(),
    lastReauthAt: toIso(row.last_reauth_at),
    expiresAt,
    absoluteExpiresAt: toIso(row.absolute_expires_at) || expiresAt,
    isRevoked: Boolean(row.is_revoked),
  };
}

function mapSecurityEventRow(row: SecurityEventRow): SecurityEvent {
  return {
    id: row.id,
    eventType: row.event_type as SecurityEventType,
    actorUserId: row.actor_user_id,
    targetUserId: row.target_user_id,
    ipAddress: row.ip_address ?? undefined,
    userAgent: row.user_agent ?? undefined,
    metadata: row.metadata || {},
    createdAt: toIso(row.created_at) || new Date().toISOString(),
  };
}

export class UserStore {
  private users: Map<string, UserEntity> = new Map();
  private sessions: Map<string, UserSession> = new Map();
  private securityEvents: SecurityEvent[] = [];
  private passwordResetTokens: Map<string, PasswordResetRecord> = new Map();
  private emailVerificationTokens: Map<string, EmailVerificationRecord> = new Map();
  private staffInvitations: Map<string, StaffInvitationEntity> = new Map();
  private avatars: Map<string, { data: Buffer; mimeType: string; updatedAt: string }> = new Map();
  private seededMemory = false;

  // Advisory lock reserved for transactional staff lifecycle / last-SUPER_ADMIN invariants
  private static readonly STAFF_LIFECYCLE_ADVISORY_LOCK_ID = 88240103;
  // Step-up re-authentication freshness window for sensitive staff-management actions:
  // Approved default and hard maximum = 5 minutes (300,000 ms).
  // STAFF_REAUTH_WINDOW_MS may tighten this window down to 60,000 ms, never extend beyond 5 minutes.
  private static readonly MIN_STAFF_REAUTH_WINDOW_MS = 60 * 1000;
  private static readonly DEFAULT_STAFF_REAUTH_WINDOW_MS = 5 * 60 * 1000;
  public static readonly MAX_STAFF_REAUTH_WINDOW_MS = 5 * 60 * 1000;
  // Default staff invitation expiry: 48 hours (clamped 1h..168h)
  private static readonly DEFAULT_STAFF_INVITE_TTL_HOURS = 48;

  // Lockout configuration: 5 failed attempts locks account for 15 minutes
  private static readonly MAX_FAILED_ATTEMPTS = 5;
  private static readonly LOCKOUT_DURATION_MS = 15 * 60 * 1000;
  // Bounded session expiry policy (no silent infinite renewal):
  // - Idle timeout: 24 hours (slides on active use, strictly capped by absolute max)
  // - Absolute max lifetime: 7 days from creation (never extended)
  private static readonly DEFAULT_SESSION_IDLE_MS = 24 * 60 * 60 * 1000;
  private static readonly DEFAULT_SESSION_ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000;
  private static readonly ACTIVITY_TOUCH_INTERVAL_MS = 5 * 60 * 1000;

  // Test-only hooks (strictly ignored when NODE_ENV === 'production')
  private testSessionDbError: Error | null = null;
  private testClockOffsetMs = 0;

  private getNowMs(): number {
    return Date.now() + (process.env.NODE_ENV === 'test' ? this.testClockOffsetMs : 0);
  }

  private static parseStrictIsoTimestampMs(value: unknown): number | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(
      trimmed
    );
    if (!isoMatch) return null;

    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const hour = Number(isoMatch[4]);
    const minute = Number(isoMatch[5]);
    const second = Number(isoMatch[6]);
    const tz = isoMatch[8];

    if (
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31 ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    ) {
      return null;
    }

    if (tz !== 'Z') {
      const tzHour = Number(tz.slice(1, 3));
      const tzMin = Number(tz.slice(4, 6));
      if (tzHour > 23 || tzMin > 59) return null;
    }

    // Reject impossible calendar dates like 2026-02-30 that JS Date silently rolls over
    const calendarCheck = new Date(Date.UTC(year, month - 1, day));
    if (
      calendarCheck.getUTCFullYear() !== year ||
      calendarCheck.getUTCMonth() !== month - 1 ||
      calendarCheck.getUTCDate() !== day
    ) {
      return null;
    }

    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? ms : null;
  }

  public static getStaffReauthWindowMs(): number {
    const rawStr = (process.env.STAFF_REAUTH_WINDOW_MS || '').trim();
    if (!rawStr || !/^\d+$/.test(rawStr)) {
      return UserStore.DEFAULT_STAFF_REAUTH_WINDOW_MS;
    }
    const parsed = Number(rawStr);
    if (!Number.isSafeInteger(parsed) || parsed < UserStore.MIN_STAFF_REAUTH_WINDOW_MS) {
      return UserStore.DEFAULT_STAFF_REAUTH_WINDOW_MS;
    }
    if (parsed > UserStore.MAX_STAFF_REAUTH_WINDOW_MS) {
      return UserStore.MAX_STAFF_REAUTH_WINDOW_MS;
    }
    return parsed;
  }

  public isSessionRecentlyReauthenticated(
    session: UserSession | undefined,
    expectedUserId?: string
  ): boolean {
    if (!session || session.isRevoked) return false;
    if (expectedUserId !== undefined && session.userId !== expectedUserId) return false;

    const reauthMs = UserStore.parseStrictIsoTimestampMs(session.lastReauthAt);
    if (reauthMs === null) return false;

    const createdMs = UserStore.parseStrictIsoTimestampMs(session.createdAt);
    const expiresMs = UserStore.parseStrictIsoTimestampMs(session.expiresAt);
    const absoluteExpiresMs = UserStore.parseStrictIsoTimestampMs(session.absoluteExpiresAt);
    if (createdMs === null || expiresMs === null || absoluteExpiresMs === null) return false;

    const nowMs = this.getNowMs();
    // Reject expired sessions and unverifiable timestamps (future-dated or predating session creation)
    if (nowMs >= expiresMs || nowMs >= absoluteExpiresMs) return false;
    if (reauthMs > nowMs) return false;
    if (reauthMs < createdMs) return false;

    const windowMs = Math.min(
      UserStore.getStaffReauthWindowMs(),
      UserStore.MAX_STAFF_REAUTH_WINDOW_MS
    );
    const elapsedMs = nowMs - reauthMs;
    return elapsedMs >= 0 && elapsedMs <= windowMs;
  }

  public setSessionLastReauthAtForTests(sessionId: string, lastReauthAt: string | null): void {
    if (process.env.NODE_ENV !== 'test') return;
    const session = this.sessions.get(sessionId);
    if (session) {
      session.lastReauthAt = lastReauthAt;
    }
  }

  public getStoredStaffInvitationForTests(invitationId: string): StaffInvitationEntity | undefined {
    if (process.env.NODE_ENV === 'production') return undefined;
    return this.staffInvitations.get(invitationId);
  }

  public static getSessionIdleTimeoutMs(): number {
    const raw = Number.parseInt(process.env.SESSION_IDLE_TIMEOUT_MS || '', 10);
    if (Number.isInteger(raw) && raw >= 60_000 && raw <= 30 * 24 * 60 * 60 * 1000) {
      return raw;
    }
    return UserStore.DEFAULT_SESSION_IDLE_MS;
  }

  public static getSessionAbsoluteMaxMs(): number {
    const raw = Number.parseInt(process.env.SESSION_ABSOLUTE_MAX_MS || '', 10);
    if (Number.isInteger(raw) && raw >= 60_000 && raw <= 30 * 24 * 60 * 60 * 1000) {
      return raw;
    }
    return UserStore.DEFAULT_SESSION_ABSOLUTE_MS;
  }

  private buildNewSessionRecord(
    userId: string,
    authTransport: AuthTransport,
    ipAddress?: string,
    userAgent?: string
  ): IssuedSession {
    const nowMs = this.getNowMs();
    const nowIso = new Date(nowMs).toISOString();
    const absoluteMs = UserStore.getSessionAbsoluteMaxMs();
    const idleMs = Math.min(UserStore.getSessionIdleTimeoutMs(), absoluteMs);
    const expiresAt = new Date(nowMs + idleMs).toISOString();
    const absoluteExpiresAt = new Date(nowMs + absoluteMs).toISOString();

    const rawToken = CryptoService.generateId('sess', 32); // 256-bit cryptographically random secret
    const tokenHash = CryptoService.hashToken(rawToken);
    const csrfToken = CryptoService.generateId('csrf', 32); // 256-bit per-session CSRF token
    const publicSessionId = CryptoService.generateId('sid', 12); // Non-secret identifier

    const session: UserSession = {
      id: publicSessionId,
      userId,
      tokenHash,
      csrfToken,
      authTransport,
      ipAddress: CryptoService.anonymizeIp(ipAddress),
      userAgent: userAgent ? userAgent.substring(0, 200) : 'Unknown Browser',
      createdAt: nowIso,
      lastActiveAt: nowIso,
      lastReauthAt: null,
      expiresAt,
      absoluteExpiresAt,
      isRevoked: false,
    };

    return { session, rawToken };
  }

  public setSessionDbErrorForTests(err: Error | null): void {
    if (process.env.NODE_ENV === 'production') return;
    this.testSessionDbError = err;
  }

  public advanceSessionTestClockMs(deltaMs: number): void {
    if (process.env.NODE_ENV !== 'test') return;
    this.testClockOffsetMs += deltaMs;
  }

  public resetSessionTestClock(): void {
    if (process.env.NODE_ENV !== 'test') return;
    this.testClockOffsetMs = 0;
  }

  public getStoredSessionForTests(publicSessionId: string): UserSession | undefined {
    if (process.env.NODE_ENV === 'production') return undefined;
    return this.sessions.get(publicSessionId);
  }

  private ensureMemorySeeded(): void {
    if (this.seededMemory) return;
    this.seededMemory = true;
    // Never seed demo credentials in production or when using a real PostgreSQL database.
    if (
      process.env.NODE_ENV === 'production' ||
      process.env.DISABLE_DEMO_SEED === 'true' ||
      isDatabaseConfigured()
    ) {
      return;
    }

    const now = new Date().toISOString();

    const customerRoles = RbacService.assertValidRolesForAccountType(AccountType.CUSTOMER, [
      UserRole.CUSTOMER,
    ]);
    const customerUser: UserEntity = {
      id: 'usr_customer_demo',
      firstName: 'Adebayo',
      lastName: 'Okonkwo',
      email: 'customer@beyondfinancials.ng',
      phone: '+2348023456789',
      country: 'NG',
      countryCode: '+234',
      timezone: 'Africa/Lagos',
      locale: 'en',
      passwordHash: CryptoService.hashPassword('BeyondPass2026!'),
      passcodeHash: CryptoService.hashPassword('246810'),
      passcodeUpdatedAt: now,
      accountType: AccountType.CUSTOMER,
      status: UserStatus.ACTIVE,
      roles: customerRoles,
      permissions: RbacService.getPermissionsForRoles(customerRoles),
      failedLoginAttempts: 0,
      lockedUntil: null,
      emailVerifiedAt: now,
      phoneVerifiedAt: now,
      lastLoginAt: now,
      lastPasswordChangeAt: now,
      termsAcceptedAt: now,
      termsVersion: '2026.1',
      createdAt: new Date(Date.now() - 30 * 86400000).toISOString(),
      updatedAt: now,
    };
    this.users.set(customerUser.id, customerUser);

    const adminRoles = RbacService.assertValidRolesForAccountType(AccountType.STAFF, [
      UserRole.ADMIN,
    ]);
    const adminUser: UserEntity = {
      id: 'usr_admin_demo',
      firstName: 'Amara',
      lastName: 'Eze',
      email: 'admin@beyondfinancials.ng',
      phone: '+2348098765432',
      country: 'NG',
      countryCode: '+234',
      timezone: 'Africa/Lagos',
      locale: 'en',
      passwordHash: CryptoService.hashPassword('AdminMaster2026!'),
      accountType: AccountType.STAFF,
      status: UserStatus.ACTIVE,
      roles: adminRoles,
      permissions: RbacService.getPermissionsForRoles(adminRoles),
      failedLoginAttempts: 0,
      lockedUntil: null,
      emailVerifiedAt: now,
      phoneVerifiedAt: now,
      lastLoginAt: now,
      lastPasswordChangeAt: now,
      termsAcceptedAt: now,
      termsVersion: '2026.1',
      createdAt: new Date(Date.now() - 60 * 86400000).toISOString(),
      updatedAt: now,
    };
    this.users.set(adminUser.id, adminUser);
  }

  private async insertSecurityEventWithClient(
    client: PoolClient,
    eventType: SecurityEventType,
    actorUserId?: string | null,
    targetUserId?: string | null,
    ipAddress?: string,
    userAgent?: string,
    metadata?: Record<string, unknown>
  ): Promise<SecurityEvent> {
    const event: SecurityEvent = {
      id: CryptoService.generateId('evt'),
      eventType,
      actorUserId: actorUserId || null,
      targetUserId: targetUserId || null,
      ipAddress: CryptoService.anonymizeIp(ipAddress),
      userAgent: userAgent ? userAgent.substring(0, 150) : undefined,
      metadata: metadata || {},
      createdAt: new Date().toISOString(),
    };

    await client.query(
      `INSERT INTO security_events
         (id, event_type, actor_user_id, target_user_id, ip_address, user_agent, metadata, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
      [
        event.id,
        event.eventType,
        event.actorUserId,
        event.targetUserId,
        event.ipAddress || null,
        event.userAgent || null,
        JSON.stringify(event.metadata || {}),
        event.createdAt,
      ]
    );
    return event;
  }

  // ==========================================
  // USER OPERATIONS
  // ==========================================

  public async createUser(data: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    password: string;
    passcode?: string;
    country?: string;
    countryCode?: string;
    timezone?: string;
    locale?: string;
    termsAccepted: boolean;
    ipAddress?: string;
    userAgent?: string;
    authTransport?: AuthTransport;
    revokePreviousRawToken?: string;
  }): Promise<{ user: UserProfile; session: UserSession; rawToken: string }> {
    const normalizedEmail = CryptoService.normalizeEmail(data.email);
    const countryCode = data.countryCode || '+234';
    const normalizedPhone = CryptoService.normalizePhone(data.phone, countryCode);

    const passwordValidation = CryptoService.validatePasswordStrength(data.password);
    if (!passwordValidation.isValid) {
      throw new Error(passwordValidation.errors.join('. '));
    }

    let passcodeHash: string | null = null;
    if (data.passcode !== undefined && data.passcode !== '') {
      if (!CryptoService.isValidPasscode(data.passcode)) {
        throw new Error('Passcode must be exactly 6 numeric digits.');
      }
      passcodeHash = CryptoService.hashPassword(data.passcode);
    }

    if (!data.termsAccepted) {
      throw new Error('You must review and accept the Terms of Service to register.');
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const userId = CryptoService.generateId('usr');
    const passwordHash = CryptoService.hashPassword(data.password);
    const roles = RbacService.assertValidRolesForAccountType(AccountType.CUSTOMER, [
      UserRole.CUSTOMER,
    ]);
    const permissions = RbacService.getPermissionsForRoles(roles);

    const newUser: UserEntity = {
      id: userId,
      firstName: data.firstName.trim(),
      lastName: data.lastName.trim(),
      email: normalizedEmail,
      phone: normalizedPhone,
      country: data.country || 'NG',
      countryCode,
      timezone: data.timezone || 'Africa/Lagos',
      locale: data.locale || 'en',
      passwordHash,
      passcodeHash,
      passcodeUpdatedAt: passcodeHash ? nowIso : null,
      accountType: AccountType.CUSTOMER,
      status: UserStatus.ACTIVE,
      roles,
      permissions,
      failedLoginAttempts: 0,
      lockedUntil: null,
      emailVerifiedAt: null,
      phoneVerifiedAt: null,
      lastLoginAt: nowIso,
      lastPasswordChangeAt: nowIso,
      termsAcceptedAt: nowIso,
      termsVersion: '2026.1',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const authTransport: AuthTransport = data.authTransport ?? 'bearer';

    if (isDatabaseConfigured()) {
      const issued = this.buildNewSessionRecord(
        userId,
        authTransport,
        data.ipAddress,
        data.userAgent
      );
      const { session, rawToken } = issued;

      try {
        await withTransaction(async (client) => {
          const existing = await client.query<{ id: string }>(
            'SELECT id FROM users WHERE email = $1 LIMIT 1',
            [normalizedEmail]
          );
          if (existing.rowCount && existing.rowCount > 0) {
            throw new Error('An account with this email address already exists.');
          }

          await client.query(
            `INSERT INTO users (
               id, first_name, last_name, email, phone, country, country_code, timezone, locale,
               password_hash, passcode_hash, passcode_updated_at, account_type, status, roles, permissions, failed_login_attempts, locked_until,
               email_verified_at, phone_verified_at, last_login_at, last_password_change_at,
               terms_accepted_at, terms_version, created_at, updated_at
             ) VALUES (
               $1, $2, $3, $4, $5, $6, $7, $8, $9,
               $10, $11, $12, $13, $14, $15::text[], $16::text[], $17, $18,
               $19, $20, $21, $22,
               $23, $24, $25, $26
             )`,
            [
              newUser.id,
              newUser.firstName,
              newUser.lastName,
              newUser.email,
              newUser.phone,
              newUser.country,
              newUser.countryCode,
              newUser.timezone,
              newUser.locale,
              newUser.passwordHash,
              newUser.passcodeHash ?? null,
              newUser.passcodeUpdatedAt ?? null,
              newUser.accountType,
              newUser.status,
              newUser.roles,
              newUser.permissions,
              newUser.failedLoginAttempts,
              newUser.lockedUntil,
              newUser.emailVerifiedAt,
              newUser.phoneVerifiedAt,
              newUser.lastLoginAt,
              newUser.lastPasswordChangeAt,
              newUser.termsAcceptedAt,
              newUser.termsVersion,
              newUser.createdAt,
              newUser.updatedAt,
            ]
          );

          await this.insertSecurityEventWithClient(
            client,
            'REGISTRATION_SUCCESS',
            userId,
            userId,
            data.ipAddress,
            data.userAgent,
            { email: normalizedEmail, country: newUser.country }
          );

          if (data.revokePreviousRawToken) {
            const prevHash = CryptoService.hashToken(data.revokePreviousRawToken);
            await client.query(
              'UPDATE user_sessions SET is_revoked = TRUE WHERE token_hash = $1 AND is_revoked = FALSE',
              [prevHash]
            );
          }

          await client.query(
            `INSERT INTO user_sessions
               (id, user_id, token_hash, csrf_token, auth_transport, ip_address, user_agent, created_at, last_active_at, expires_at, absolute_expires_at, is_revoked)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, FALSE)`,
            [
              session.id,
              session.userId,
              session.tokenHash,
              session.csrfToken,
              session.authTransport,
              session.ipAddress || null,
              session.userAgent || null,
              session.createdAt,
              session.lastActiveAt,
              session.expiresAt,
              session.absoluteExpiresAt,
            ]
          );

          await this.insertSecurityEventWithClient(
            client,
            'SESSION_CREATED',
            userId,
            userId,
            data.ipAddress,
            data.userAgent,
            { sessionId: session.id, authTransport: session.authTransport }
          );
        });
      } catch (err: unknown) {
        if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: string }).code === '23505') {
          throw new Error('An account with this email address already exists.');
        }
        throw err;
      }

      return {
        user: this.toPublicProfile(newUser),
        session,
        rawToken,
      };
    }

    // In-memory fallback
    this.ensureMemorySeeded();
    if (await this.findByEmail(normalizedEmail)) {
      throw new Error('An account with this email address already exists.');
    }

    this.users.set(userId, newUser);
    await this.recordSecurityEvent(
      'REGISTRATION_SUCCESS',
      userId,
      userId,
      data.ipAddress,
      data.userAgent,
      { email: normalizedEmail, country: newUser.country }
    );
    const issued = await this.createSession(userId, data.ipAddress, data.userAgent, {
      authTransport,
      revokePreviousRawToken: data.revokePreviousRawToken,
    });

    return {
      user: this.toPublicProfile(newUser),
      session: issued.session,
      rawToken: issued.rawToken,
    };
  }

  public async findByEmail(email: string): Promise<UserEntity | undefined> {
    const normalized = CryptoService.normalizeEmail(email);
    if (!normalized) return undefined;

    if (isDatabaseConfigured()) {
      const res = await query<UserRow>('SELECT * FROM users WHERE email = $1 LIMIT 1', [normalized]);
      return res.rows[0] ? mapUserRow(res.rows[0]) : undefined;
    }

    this.ensureMemorySeeded();
    for (const user of this.users.values()) {
      if (user.email === normalized) {
        return user;
      }
    }
    return undefined;
  }

  public async findById(id: string): Promise<UserEntity | undefined> {
    if (!id) return undefined;

    if (isDatabaseConfigured()) {
      const res = await query<UserRow>('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
      return res.rows[0] ? mapUserRow(res.rows[0]) : undefined;
    }

    this.ensureMemorySeeded();
    return this.users.get(id);
  }

  public async updateProfile(
    userId: string,
    updates: {
      firstName?: string;
      lastName?: string;
      phone?: string;
      country?: string;
      timezone?: string;
      locale?: string;
    },
    ipAddress?: string,
    userAgent?: string
  ): Promise<UserProfile> {
    const user = await this.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    const nextFirstName = updates.firstName ? updates.firstName.trim() : user.firstName;
    const nextLastName = updates.lastName ? updates.lastName.trim() : user.lastName;
    const nextPhone = updates.phone
      ? CryptoService.normalizePhone(updates.phone, user.countryCode)
      : user.phone;
    const nextCountry = updates.country ? updates.country.trim().toUpperCase() : user.country;
    const nextTimezone = updates.timezone ? updates.timezone.trim() : user.timezone;
    const nextLocale = updates.locale ? updates.locale.trim() : user.locale;
    const nowIso = new Date().toISOString();

    if (isDatabaseConfigured()) {
      const updated = await withTransaction(async (client) => {
        const res = await client.query<UserRow>(
          `UPDATE users
             SET first_name = $2,
                 last_name = $3,
                 phone = $4,
                 country = $5,
                 timezone = $6,
                 locale = $7,
                 updated_at = $8
           WHERE id = $1
           RETURNING *`,
          [userId, nextFirstName, nextLastName, nextPhone, nextCountry, nextTimezone, nextLocale, nowIso]
        );
        if (!res.rows[0]) {
          throw new Error('User not found');
        }
        await this.insertSecurityEventWithClient(
          client,
          'PROFILE_UPDATED',
          userId,
          userId,
          ipAddress,
          userAgent
        );
        return mapUserRow(res.rows[0]);
      });

      return this.toPublicProfile(updated);
    }

    user.firstName = nextFirstName;
    user.lastName = nextLastName;
    user.phone = nextPhone;
    user.country = nextCountry;
    user.timezone = nextTimezone;
    user.locale = nextLocale;
    user.updatedAt = nowIso;

    await this.recordSecurityEvent('PROFILE_UPDATED', userId, userId, ipAddress, userAgent);
    return this.toPublicProfile(user);
  }

  public async setAvatar(
    userId: string,
    data: Buffer,
    mimeType: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<UserProfile> {
    const user = await this.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    const nowIso = new Date().toISOString();

    if (isDatabaseConfigured()) {
      const updated = await withTransaction(async (client) => {
        const res = await client.query<UserRow>(
          `UPDATE users
             SET avatar_data = $2,
                 avatar_mime_type = $3,
                 avatar_updated_at = $4,
                 updated_at = $4
           WHERE id = $1
           RETURNING id, first_name, last_name, email, phone, country, country_code,
                     timezone, locale, password_hash, passcode_hash, passcode_updated_at,
                     avatar_mime_type, avatar_updated_at, account_type, status, roles,
                     permissions, failed_login_attempts, locked_until, email_verified_at,
                     phone_verified_at, last_login_at, last_password_change_at,
                     terms_accepted_at, terms_version, invited_by, invited_at,
                     suspended_at, suspended_by, suspension_reason, deactivated_at,
                     deactivated_by, deactivation_reason, created_at, updated_at`,
          [userId, data, mimeType, nowIso]
        );
        if (!res.rows[0]) {
          throw new Error('User not found');
        }
        await this.insertSecurityEventWithClient(
          client,
          'PROFILE_UPDATED',
          userId,
          userId,
          ipAddress,
          userAgent,
          { field: 'avatar', action: 'updated' }
        );
        return mapUserRow(res.rows[0]);
      });

      return this.toPublicProfile(updated);
    }

    this.avatars.set(userId, { data, mimeType, updatedAt: nowIso });
    user.avatarMimeType = mimeType;
    user.avatarUpdatedAt = nowIso;
    user.updatedAt = nowIso;
    await this.recordSecurityEvent('PROFILE_UPDATED', userId, userId, ipAddress, userAgent, {
      field: 'avatar',
      action: 'updated',
    });
    return this.toPublicProfile(user);
  }

  public async removeAvatar(
    userId: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<UserProfile> {
    const user = await this.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    const nowIso = new Date().toISOString();

    if (isDatabaseConfigured()) {
      const updated = await withTransaction(async (client) => {
        const res = await client.query<UserRow>(
          `UPDATE users
             SET avatar_data = NULL,
                 avatar_mime_type = NULL,
                 avatar_updated_at = NULL,
                 updated_at = $2
           WHERE id = $1
           RETURNING id, first_name, last_name, email, phone, country, country_code,
                     timezone, locale, password_hash, passcode_hash, passcode_updated_at,
                     avatar_mime_type, avatar_updated_at, account_type, status, roles,
                     permissions, failed_login_attempts, locked_until, email_verified_at,
                     phone_verified_at, last_login_at, last_password_change_at,
                     terms_accepted_at, terms_version, invited_by, invited_at,
                     suspended_at, suspended_by, suspension_reason, deactivated_at,
                     deactivated_by, deactivation_reason, created_at, updated_at`,
          [userId, nowIso]
        );
        if (!res.rows[0]) {
          throw new Error('User not found');
        }
        await this.insertSecurityEventWithClient(
          client,
          'PROFILE_UPDATED',
          userId,
          userId,
          ipAddress,
          userAgent,
          { field: 'avatar', action: 'removed' }
        );
        return mapUserRow(res.rows[0]);
      });

      return this.toPublicProfile(updated);
    }

    this.avatars.delete(userId);
    user.avatarMimeType = null;
    user.avatarUpdatedAt = null;
    user.updatedAt = nowIso;
    await this.recordSecurityEvent('PROFILE_UPDATED', userId, userId, ipAddress, userAgent, {
      field: 'avatar',
      action: 'removed',
    });
    return this.toPublicProfile(user);
  }

  public async getAvatar(
    userId: string
  ): Promise<{ data: Buffer; mimeType: string; updatedAt: string } | null> {
    if (isDatabaseConfigured()) {
      const res = await query<{
        avatar_data: Buffer | null;
        avatar_mime_type: string | null;
        avatar_updated_at: Date | string | null;
      }>(
        `SELECT avatar_data, avatar_mime_type, avatar_updated_at
           FROM users
          WHERE id = $1
          LIMIT 1`,
        [userId]
      );
      const row = res.rows[0];
      if (!row || !row.avatar_data || !row.avatar_mime_type) {
        return null;
      }
      return {
        data: Buffer.isBuffer(row.avatar_data) ? row.avatar_data : Buffer.from(row.avatar_data),
        mimeType: row.avatar_mime_type,
        updatedAt: toIso(row.avatar_updated_at) || new Date().toISOString(),
      };
    }

    return this.avatars.get(userId) ?? null;
  }

  public async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    currentSessionId?: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<void> {
    const user = await this.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    if (!CryptoService.verifyPassword(currentPassword, user.passwordHash)) {
      await this.recordSecurityEvent('LOGIN_FAILURE', userId, userId, ipAddress, userAgent, {
        reason: 'Password change invalid current password',
      });
      throw new Error('The current password provided is incorrect.');
    }

    const validation = CryptoService.validatePasswordStrength(newPassword);
    if (!validation.isValid) {
      throw new Error(validation.errors.join('. '));
    }

    if (CryptoService.verifyPassword(newPassword, user.passwordHash)) {
      throw new Error('Your new password cannot be the same as your current password.');
    }

    const nowIso = new Date().toISOString();
    const newHash = CryptoService.hashPassword(newPassword);

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE users
             SET password_hash = $2,
                 last_password_change_at = $3,
                 updated_at = $3,
                 failed_login_attempts = 0,
                 locked_until = NULL
           WHERE id = $1`,
          [userId, newHash, nowIso]
        );

        if (currentSessionId) {
          await client.query(
            `UPDATE user_sessions
                SET is_revoked = TRUE
              WHERE user_id = $1 AND is_revoked = FALSE AND id <> $2`,
            [userId, currentSessionId]
          );
        } else {
          await client.query(
            `UPDATE user_sessions
                SET is_revoked = TRUE
              WHERE user_id = $1 AND is_revoked = FALSE`,
            [userId]
          );
        }

        await this.insertSecurityEventWithClient(
          client,
          'PASSWORD_CHANGED',
          userId,
          userId,
          ipAddress,
          userAgent
        );
      });
      return;
    }

    user.passwordHash = newHash;
    user.lastPasswordChangeAt = nowIso;
    user.updatedAt = nowIso;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;

    await this.revokeAllUserSessions(userId, currentSessionId);
    await this.recordSecurityEvent('PASSWORD_CHANGED', userId, userId, ipAddress, userAgent);
  }

  // ==========================================
  // AUTHENTICATION & ACCOUNT LOCKING
  // ==========================================

  public async isAccountLocked(user: UserEntity): Promise<{ isLocked: boolean; remainingMinutes?: number }> {
    if (user.status === UserStatus.LOCKED || user.lockedUntil) {
      if (user.lockedUntil) {
        const lockExpiry = new Date(user.lockedUntil).getTime();
        const now = Date.now();
        if (now < lockExpiry) {
          const remainingMinutes = Math.ceil((lockExpiry - now) / (60 * 1000));
          return { isLocked: true, remainingMinutes };
        }

        // Lock period expired — auto-unlock
        const nowIso = new Date(now).toISOString();
        user.lockedUntil = null;
        user.failedLoginAttempts = 0;
        if (user.status === UserStatus.LOCKED) {
          user.status = UserStatus.ACTIVE;
        }
        user.updatedAt = nowIso;

        if (isDatabaseConfigured()) {
          await query(
            `UPDATE users
                SET locked_until = NULL,
                    failed_login_attempts = 0,
                    status = CASE WHEN status = $2 THEN $3 ELSE status END,
                    updated_at = $4
              WHERE id = $1`,
            [user.id, UserStatus.LOCKED, UserStatus.ACTIVE, nowIso]
          );
        }
        return { isLocked: false };
      }
      return { isLocked: true, remainingMinutes: 15 };
    }
    return { isLocked: false };
  }

  public async recordFailedLogin(user: UserEntity, ipAddress?: string, userAgent?: string): Promise<void> {
    const nextAttempts = user.failedLoginAttempts + 1;
    const nowIso = new Date().toISOString();
    const shouldLock = nextAttempts >= UserStore.MAX_FAILED_ATTEMPTS;
    const lockUntil = shouldLock
      ? new Date(Date.now() + UserStore.LOCKOUT_DURATION_MS).toISOString()
      : user.lockedUntil;
    const nextStatus = shouldLock ? UserStatus.LOCKED : user.status;

    user.failedLoginAttempts = nextAttempts;
    user.lockedUntil = lockUntil;
    user.status = nextStatus;
    user.updatedAt = nowIso;

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE users
              SET failed_login_attempts = $2,
                  locked_until = $3,
                  status = $4,
                  updated_at = $5
            WHERE id = $1`,
          [user.id, nextAttempts, lockUntil, nextStatus, nowIso]
        );

        await this.insertSecurityEventWithClient(
          client,
          'LOGIN_FAILURE',
          null,
          user.id,
          ipAddress,
          userAgent,
          { attemptNumber: nextAttempts }
        );

        if (shouldLock && lockUntil) {
          await this.insertSecurityEventWithClient(
            client,
            'ACCOUNT_LOCKED',
            null,
            user.id,
            ipAddress,
            userAgent,
            {
              reason: 'Maximum failed login attempts exceeded',
              lockedUntil: lockUntil,
            }
          );
        }
      });
      return;
    }

    await this.recordSecurityEvent('LOGIN_FAILURE', null, user.id, ipAddress, userAgent, {
      attemptNumber: nextAttempts,
    });
    if (shouldLock && lockUntil) {
      await this.recordSecurityEvent('ACCOUNT_LOCKED', null, user.id, ipAddress, userAgent, {
        reason: 'Maximum failed login attempts exceeded',
        lockedUntil: lockUntil,
      });
    }
  }

  public async recordSuccessfulLogin(user: UserEntity, ipAddress?: string, userAgent?: string): Promise<void> {
    const nowIso = new Date().toISOString();
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    if (user.status === UserStatus.LOCKED) {
      user.status = UserStatus.ACTIVE;
    }
    user.lastLoginAt = nowIso;
    user.updatedAt = nowIso;

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE users
              SET failed_login_attempts = 0,
                  locked_until = NULL,
                  status = $2,
                  last_login_at = $3,
                  updated_at = $3
            WHERE id = $1`,
          [user.id, user.status, nowIso]
        );
        await this.insertSecurityEventWithClient(
          client,
          'LOGIN_SUCCESS',
          user.id,
          user.id,
          ipAddress,
          userAgent
        );
      });
      return;
    }

    await this.recordSecurityEvent('LOGIN_SUCCESS', user.id, user.id, ipAddress, userAgent);
  }

  // ==========================================
  // SESSION MANAGEMENT (HASHED TOKENS ONLY)
  // ==========================================

  public async createSession(
    userId: string,
    ipAddress?: string,
    userAgent?: string,
    options?: { authTransport?: AuthTransport; revokePreviousRawToken?: string }
  ): Promise<IssuedSession> {
    if (this.testSessionDbError && process.env.NODE_ENV !== 'production') {
      throw this.testSessionDbError;
    }

    const authTransport: AuthTransport = options?.authTransport ?? 'bearer';
    const issued = this.buildNewSessionRecord(userId, authTransport, ipAddress, userAgent);
    const { session } = issued;

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        if (options?.revokePreviousRawToken) {
          const prevHash = CryptoService.hashToken(options.revokePreviousRawToken);
          await client.query(
            'UPDATE user_sessions SET is_revoked = TRUE WHERE token_hash = $1 AND is_revoked = FALSE',
            [prevHash]
          );
        }

        await client.query(
          `INSERT INTO user_sessions
             (id, user_id, token_hash, csrf_token, auth_transport, ip_address, user_agent, created_at, last_active_at, expires_at, absolute_expires_at, is_revoked)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, FALSE)`,
          [
            session.id,
            session.userId,
            session.tokenHash,
            session.csrfToken,
            session.authTransport,
            session.ipAddress || null,
            session.userAgent || null,
            session.createdAt,
            session.lastActiveAt,
            session.expiresAt,
            session.absoluteExpiresAt,
          ]
        );
        await this.insertSecurityEventWithClient(
          client,
          'SESSION_CREATED',
          userId,
          userId,
          ipAddress,
          userAgent,
          { sessionId: session.id, authTransport: session.authTransport }
        );
      });
      return issued;
    }

    this.ensureMemorySeeded();
    if (options?.revokePreviousRawToken) {
      const prevHash = CryptoService.hashToken(options.revokePreviousRawToken);
      for (const existing of this.sessions.values()) {
        if (existing.tokenHash === prevHash && !existing.isRevoked) {
          existing.isRevoked = true;
        }
      }
    }

    this.sessions.set(session.id, session);
    await this.recordSecurityEvent('SESSION_CREATED', userId, userId, ipAddress, userAgent, {
      sessionId: session.id,
      authTransport: session.authTransport,
    });
    return issued;
  }

  /**
   * Atomically rotates an active session (revokes old session, issues fresh token & CSRF secret).
   * Used on privilege-sensitive events such as password change and explicit rotation.
   */
  public async rotateSession(
    currentSessionId: string,
    userId: string,
    authTransport: AuthTransport,
    ipAddress?: string,
    userAgent?: string
  ): Promise<IssuedSession> {
    if (this.testSessionDbError && process.env.NODE_ENV !== 'production') {
      throw this.testSessionDbError;
    }

    const issued = this.buildNewSessionRecord(userId, authTransport, ipAddress, userAgent);
    const { session } = issued;

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          'UPDATE user_sessions SET is_revoked = TRUE WHERE id = $1 AND user_id = $2 AND is_revoked = FALSE',
          [currentSessionId, userId]
        );
        await client.query(
          `INSERT INTO user_sessions
             (id, user_id, token_hash, csrf_token, auth_transport, ip_address, user_agent, created_at, last_active_at, expires_at, absolute_expires_at, is_revoked)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, FALSE)`,
          [
            session.id,
            session.userId,
            session.tokenHash,
            session.csrfToken,
            session.authTransport,
            session.ipAddress || null,
            session.userAgent || null,
            session.createdAt,
            session.lastActiveAt,
            session.expiresAt,
            session.absoluteExpiresAt,
          ]
        );
        await this.insertSecurityEventWithClient(
          client,
          'SESSION_CREATED',
          userId,
          userId,
          ipAddress,
          userAgent,
          { sessionId: session.id, rotatedFrom: currentSessionId, authTransport }
        );
      });
      return issued;
    }

    this.ensureMemorySeeded();
    const prev = this.sessions.get(currentSessionId);
    if (prev && prev.userId === userId) {
      prev.isRevoked = true;
    }
    this.sessions.set(session.id, session);
    await this.recordSecurityEvent('SESSION_CREATED', userId, userId, ipAddress, userAgent, {
      sessionId: session.id,
      rotatedFrom: currentSessionId,
      authTransport,
    });
    return issued;
  }

  /**
   * Validates a raw session secret by hashing with SHA-256 and looking up `token_hash`.
   * Enforces:
   * - Non-revoked status
   * - Idle expiry (`expires_at`) and hard absolute expiry cap (`absolute_expires_at`)
   * - Strict transport binding (`cookie` token cannot be replayed as `bearer` and vice versa)
   * - Bounded sliding idle activity update (never exceeds `absolute_expires_at`)
   */
  public async validateSession(
    rawToken: string,
    expectedTransport?: AuthTransport
  ): Promise<SessionValidationResult> {
    const invalid: SessionValidationResult = { valid: false, reason: 'INVALID_SESSION' };
    if (!rawToken || typeof rawToken !== 'string') return invalid;

    if (this.testSessionDbError && process.env.NODE_ENV !== 'production') {
      throw this.testSessionDbError;
    }

    const tokenHash = CryptoService.hashToken(rawToken);
    const now = this.getNowMs();

    if (isDatabaseConfigured()) {
      const sessionRes = await query<SessionRow>(
        'SELECT * FROM user_sessions WHERE token_hash = $1 LIMIT 1',
        [tokenHash]
      );
      const row = sessionRes.rows[0];
      if (!row || row.is_revoked) return invalid;

      const session = mapSessionRow(row);
      if (expectedTransport && session.authTransport !== expectedTransport) {
        return invalid;
      }

      const idleExpiry = new Date(session.expiresAt).getTime();
      const absoluteExpiry = new Date(session.absoluteExpiresAt).getTime();
      if (now > idleExpiry || now > absoluteExpiry) {
        await query('UPDATE user_sessions SET is_revoked = TRUE WHERE id = $1', [session.id]);
        return invalid;
      }

      const user = await this.findById(session.userId);
      if (!user) return invalid;
      if (user.status === UserStatus.SUSPENDED) {
        return { valid: false, reason: 'ACCOUNT_SUSPENDED', user, session };
      }
      if (user.status === UserStatus.DEACTIVATED) {
        return { valid: false, reason: 'ACCOUNT_DEACTIVATED', user, session };
      }
      if (user.status === UserStatus.PENDING_VERIFICATION) {
        return { valid: false, reason: 'ACCOUNT_PENDING_VERIFICATION', user, session };
      }

      const lastActive = new Date(session.lastActiveAt).getTime();
      if (now - lastActive > UserStore.ACTIVITY_TOUCH_INTERVAL_MS) {
        const nextActive = new Date(now).toISOString();
        const nextSlide = Math.min(now + UserStore.getSessionIdleTimeoutMs(), absoluteExpiry);
        const nextExpiresAt = new Date(nextSlide).toISOString();
        session.lastActiveAt = nextActive;
        session.expiresAt = nextExpiresAt;
        await query(
          'UPDATE user_sessions SET last_active_at = $2, expires_at = $3 WHERE id = $1',
          [session.id, nextActive, nextExpiresAt]
        );
      }

      return { valid: true, user, session };
    }

    this.ensureMemorySeeded();
    let session: UserSession | undefined;
    for (const candidate of this.sessions.values()) {
      if (candidate.tokenHash === tokenHash) {
        session = candidate;
        break;
      }
    }
    if (!session || session.isRevoked) return invalid;
    if (expectedTransport && session.authTransport !== expectedTransport) {
      return invalid;
    }

    const idleExpiry = new Date(session.expiresAt).getTime();
    const absoluteExpiry = new Date(session.absoluteExpiresAt).getTime();
    if (now > idleExpiry || now > absoluteExpiry) {
      session.isRevoked = true;
      return invalid;
    }

    const user = this.users.get(session.userId);
    if (!user) return invalid;
    if (user.status === UserStatus.SUSPENDED) {
      return { valid: false, reason: 'ACCOUNT_SUSPENDED', user, session };
    }
    if (user.status === UserStatus.DEACTIVATED) {
      return { valid: false, reason: 'ACCOUNT_DEACTIVATED', user, session };
    }
    if (user.status === UserStatus.PENDING_VERIFICATION) {
      return { valid: false, reason: 'ACCOUNT_PENDING_VERIFICATION', user, session };
    }

    const lastActive = new Date(session.lastActiveAt).getTime();
    if (now - lastActive > UserStore.ACTIVITY_TOUCH_INTERVAL_MS) {
      session.lastActiveAt = new Date(now).toISOString();
      const nextSlide = Math.min(now + UserStore.getSessionIdleTimeoutMs(), absoluteExpiry);
      session.expiresAt = new Date(nextSlide).toISOString();
    }

    return { valid: true, user, session };
  }

  /**
   * Revokes a session by public `sessionId` (`sid_...`) OR raw token (hashed via SHA-256)
   * while strictly enforcing ownership (`actorUserId`).
   */
  public async revokeSession(
    sessionIdOrToken: string,
    actorUserId?: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<boolean> {
    if (!sessionIdOrToken) return false;
    if (this.testSessionDbError && process.env.NODE_ENV !== 'production') {
      throw this.testSessionDbError;
    }

    const candidateHash = CryptoService.hashToken(sessionIdOrToken);

    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        const res = await client.query<SessionRow>(
          `SELECT * FROM user_sessions
            WHERE (id = $1 OR token_hash = $2)
              AND is_revoked = FALSE
            LIMIT 1
            FOR UPDATE`,
          [sessionIdOrToken, candidateHash]
        );
        const row = res.rows[0];
        if (!row) return false;
        if (actorUserId && row.user_id !== actorUserId) return false;

        await client.query('UPDATE user_sessions SET is_revoked = TRUE WHERE id = $1', [row.id]);
        await this.insertSecurityEventWithClient(
          client,
          'SESSION_REVOKED',
          actorUserId || row.user_id,
          row.user_id,
          ipAddress,
          userAgent,
          { sessionId: row.id }
        );
        return true;
      });
    }

    this.ensureMemorySeeded();
    let session = this.sessions.get(sessionIdOrToken);
    if (!session) {
      for (const candidate of this.sessions.values()) {
        if (candidate.tokenHash === candidateHash) {
          session = candidate;
          break;
        }
      }
    }
    if (!session || session.isRevoked) return false;
    if (actorUserId && session.userId !== actorUserId) return false;

    session.isRevoked = true;
    await this.recordSecurityEvent(
      'SESSION_REVOKED',
      actorUserId || session.userId,
      session.userId,
      ipAddress,
      userAgent,
      { sessionId: session.id }
    );
    return true;
  }

  public async revokeAllUserSessions(userId: string, exceptSessionId?: string): Promise<number> {
    if (isDatabaseConfigured()) {
      const res = exceptSessionId
        ? await query(
            `UPDATE user_sessions
                SET is_revoked = TRUE
              WHERE user_id = $1 AND is_revoked = FALSE AND id <> $2`,
            [userId, exceptSessionId]
          )
        : await query(
            `UPDATE user_sessions
                SET is_revoked = TRUE
              WHERE user_id = $1 AND is_revoked = FALSE`,
            [userId]
          );
      return res.rowCount || 0;
    }

    this.ensureMemorySeeded();
    let count = 0;
    for (const [id, session] of this.sessions.entries()) {
      if (session.userId === userId && !session.isRevoked) {
        if (exceptSessionId && id === exceptSessionId) continue;
        session.isRevoked = true;
        count++;
      }
    }
    return count;
  }

  public async getUserSessions(userId: string, currentSessionId?: string): Promise<SessionInfo[]> {
    if (isDatabaseConfigured()) {
      const res = await query<SessionRow>(
        `SELECT * FROM user_sessions
          WHERE user_id = $1
            AND is_revoked = FALSE
            AND expires_at > NOW()
            AND COALESCE(absolute_expires_at, expires_at) > NOW()
          ORDER BY last_active_at DESC`,
        [userId]
      );
      return res.rows.map((row) => {
        const s = mapSessionRow(row);
        return {
          sessionId: s.id,
          expiresAt: s.expiresAt,
          absoluteExpiresAt: s.absoluteExpiresAt,
          createdAt: s.createdAt,
          lastActiveAt: s.lastActiveAt,
          ipAddress: s.ipAddress,
          userAgent: s.userAgent,
          isCurrent: s.id === currentSessionId,
          authTransport: s.authTransport,
        };
      });
    }

    this.ensureMemorySeeded();
    const now = this.getNowMs();
    const results: SessionInfo[] = [];

    for (const session of this.sessions.values()) {
      if (session.userId === userId && !session.isRevoked) {
        const idleExpiry = new Date(session.expiresAt).getTime();
        const absExpiry = new Date(session.absoluteExpiresAt).getTime();
        if (now <= idleExpiry && now <= absExpiry) {
          results.push({
            sessionId: session.id,
            expiresAt: session.expiresAt,
            absoluteExpiresAt: session.absoluteExpiresAt,
            createdAt: session.createdAt,
            lastActiveAt: session.lastActiveAt,
            ipAddress: session.ipAddress,
            userAgent: session.userAgent,
            isCurrent: session.id === currentSessionId,
            authTransport: session.authTransport,
          });
        }
      }
    }

    return results.sort((a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime());
  }

  /**
   * Prunes expired or long-revoked session rows in bounded batches to prevent unbounded table growth.
   */
  public async pruneExpiredSessions(limit = 500): Promise<number> {
    const safeLimit = Math.max(1, Math.min(5000, Math.floor(limit)));
    if (isDatabaseConfigured()) {
      const res = await query(
        `DELETE FROM user_sessions
          WHERE id IN (
            SELECT id FROM user_sessions
             WHERE expires_at <= NOW() - INTERVAL '7 days'
                OR (is_revoked = TRUE AND last_active_at <= NOW() - INTERVAL '7 days')
             ORDER BY expires_at ASC
             LIMIT $1
          )`,
        [safeLimit]
      );
      return res.rowCount || 0;
    }

    const cutoff = this.getNowMs() - 7 * 24 * 60 * 60 * 1000;
    let deleted = 0;
    for (const [id, session] of this.sessions.entries()) {
      if (
        new Date(session.expiresAt).getTime() <= cutoff ||
        (session.isRevoked && new Date(session.lastActiveAt).getTime() <= cutoff)
      ) {
        this.sessions.delete(id);
        deleted += 1;
        if (deleted >= safeLimit) break;
      }
    }
    return deleted;
  }

  // ==========================================
  // PASSWORD RECOVERY & EMAIL VERIFICATION
  // ==========================================

  public async createPasswordResetToken(
    email: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<{ token: string; emailExists: boolean; userId?: string; firstName?: string }> {
    const normalizedEmail = CryptoService.normalizeEmail(email);
    const user = await this.findByEmail(normalizedEmail);
    const token = CryptoService.generateToken('reset');
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();

    if (
      !user ||
      user.status === UserStatus.SUSPENDED ||
      user.status === UserStatus.DEACTIVATED
    ) {
      // Perform equal token hashing work when absent or blocked to reduce timing differences
      // while preserving generic anti-enumeration responses.
      CryptoService.hashToken(token);
      return { token: '', emailExists: false };
    }

    const tokenHash = CryptoService.hashToken(token);

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          'DELETE FROM password_reset_tokens WHERE user_id = $1 AND is_used = FALSE',
          [user.id]
        );
        await client.query(
          `INSERT INTO password_reset_tokens
             (token_hash, user_id, email, expires_at, is_used, created_at)
           VALUES ($1, $2, $3, $4, FALSE, $5)`,
          [tokenHash, user.id, normalizedEmail, expiresAt, nowIso]
        );
        await this.insertSecurityEventWithClient(
          client,
          'PASSWORD_RESET_REQUESTED',
          null,
          user.id,
          ipAddress,
          userAgent
        );
      });
      return { token, emailExists: true, userId: user.id, firstName: user.firstName };
    }

    for (const [hash, record] of this.passwordResetTokens) {
      if (record.userId === user.id && !record.isUsed) {
        this.passwordResetTokens.delete(hash);
      }
    }

    this.passwordResetTokens.set(tokenHash, {
      tokenHash,
      userId: user.id,
      email: normalizedEmail,
      expiresAt,
      isUsed: false,
      createdAt: nowIso,
    });

    await this.recordSecurityEvent('PASSWORD_RESET_REQUESTED', null, user.id, ipAddress, userAgent);
    return { token, emailExists: true, userId: user.id, firstName: user.firstName };
  }

  public async resetPasswordWithToken(
    token: string,
    newPassword: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<{ success: boolean; message: string; email?: string; firstName?: string; userId?: string }> {
    const invalid = { success: false, message: 'Invalid or expired password reset token.' };
    if (!token || typeof token !== 'string') return invalid;

    const validation = CryptoService.validatePasswordStrength(newPassword);
    const tokenHash = CryptoService.hashToken(token);

    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        const tokenRes = await client.query<TokenRow>(
          'SELECT * FROM password_reset_tokens WHERE token_hash = $1 FOR UPDATE',
          [tokenHash]
        );
        const record = tokenRes.rows[0];
        if (!record || record.is_used) return invalid;

        const expiry = new Date(record.expires_at).getTime();
        if (Date.now() > expiry) {
          await client.query(
            'UPDATE password_reset_tokens SET is_used = TRUE WHERE token_hash = $1',
            [tokenHash]
          );
          return invalid;
        }

        const userRes = await client.query<UserRow>(
          'SELECT * FROM users WHERE id = $1 FOR UPDATE',
          [record.user_id]
        );
        const userRow = userRes.rows[0];
        if (
          !userRow ||
          userRow.status === UserStatus.SUSPENDED ||
          userRow.status === UserStatus.DEACTIVATED
        ) {
          return invalid;
        }

        if (!validation.isValid) {
          return { success: false, message: validation.errors.join('. ') };
        }

        const nowIso = new Date().toISOString();
        const passwordHash = CryptoService.hashPassword(newPassword);
        const nextStatus =
          userRow.status === UserStatus.LOCKED ? UserStatus.ACTIVE : (userRow.status as UserStatus);

        await client.query(
          `UPDATE users
              SET password_hash = $2,
                  last_password_change_at = $3,
                  updated_at = $3,
                  failed_login_attempts = 0,
                  locked_until = NULL,
                  status = $4
            WHERE id = $1`,
          [userRow.id, passwordHash, nowIso, nextStatus]
        );

        await client.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [userRow.id]);
        await client.query(
          'UPDATE user_sessions SET is_revoked = TRUE WHERE user_id = $1 AND is_revoked = FALSE',
          [userRow.id]
        );
        await this.insertSecurityEventWithClient(
          client,
          'PASSWORD_RESET_COMPLETED',
          userRow.id,
          userRow.id,
          ipAddress,
          userAgent
        );

        return {
          success: true,
          message: 'Password has been successfully reset. Please log in.',
          email: userRow.email,
          firstName: userRow.first_name,
          userId: userRow.id,
        };
      });
    }

    this.ensureMemorySeeded();
    const record = this.passwordResetTokens.get(tokenHash);
    if (!record || record.isUsed) return invalid;

    if (Date.now() > new Date(record.expiresAt).getTime()) {
      record.isUsed = true;
      return invalid;
    }

    const user = this.users.get(record.userId);
    if (
      !user ||
      user.status === UserStatus.SUSPENDED ||
      user.status === UserStatus.DEACTIVATED
    ) {
      return invalid;
    }

    if (!validation.isValid) {
      return { success: false, message: validation.errors.join('. ') };
    }

    const nowIso = new Date().toISOString();
    user.passwordHash = CryptoService.hashPassword(newPassword);
    user.lastPasswordChangeAt = nowIso;
    user.updatedAt = nowIso;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    if (user.status === UserStatus.LOCKED) {
      user.status = UserStatus.ACTIVE;
    }

    record.isUsed = true;
    for (const [hash, pending] of this.passwordResetTokens) {
      if (pending.userId === user.id) {
        this.passwordResetTokens.delete(hash);
      }
    }
    await this.revokeAllUserSessions(user.id);
    await this.recordSecurityEvent('PASSWORD_RESET_COMPLETED', user.id, user.id, ipAddress, userAgent);

    return {
      success: true,
      message: 'Password has been successfully reset. Please log in.',
      email: user.email,
      firstName: user.firstName,
      userId: user.id,
    };
  }

  public async createEmailVerificationToken(
    userId: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<{ token: string; email: string; firstName: string } | null> {
    const user = await this.findById(userId);
    if (!user || user.emailVerifiedAt) return null;

    const token = CryptoService.generateToken('verify');
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    const tokenHash = CryptoService.hashToken(token);

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          'DELETE FROM email_verification_tokens WHERE user_id = $1 AND is_used = FALSE',
          [user.id]
        );
        await client.query(
          `INSERT INTO email_verification_tokens
             (token_hash, user_id, email, expires_at, is_used, created_at)
           VALUES ($1, $2, $3, $4, FALSE, $5)`,
          [tokenHash, user.id, user.email, expiresAt, nowIso]
        );
        await this.insertSecurityEventWithClient(
          client,
          'EMAIL_VERIFICATION_REQUESTED',
          user.id,
          user.id,
          ipAddress,
          userAgent
        );
      });
      return { token, email: user.email, firstName: user.firstName };
    }

    for (const [hash, record] of this.emailVerificationTokens) {
      if (record.userId === userId && !record.isUsed) {
        this.emailVerificationTokens.delete(hash);
      }
    }

    this.emailVerificationTokens.set(tokenHash, {
      tokenHash,
      userId: user.id,
      email: user.email,
      expiresAt,
      isUsed: false,
      createdAt: nowIso,
    });

    await this.recordSecurityEvent('EMAIL_VERIFICATION_REQUESTED', userId, userId, ipAddress, userAgent);
    return { token, email: user.email, firstName: user.firstName };
  }

  public async consumeEmailVerificationToken(
    token: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<{ success: boolean; message: string }> {
    const invalid = { success: false, message: 'This verification link is invalid or has expired.' };
    if (!token || typeof token !== 'string') return invalid;

    const tokenHash = CryptoService.hashToken(token);

    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        const res = await client.query<TokenRow>(
          'SELECT * FROM email_verification_tokens WHERE token_hash = $1 FOR UPDATE',
          [tokenHash]
        );
        const record = res.rows[0];
        if (!record || record.is_used) return invalid;
        if (Date.now() > new Date(record.expires_at).getTime()) return invalid;

        const userRes = await client.query<{ id: string; status: string }>(
          'SELECT id, status FROM users WHERE id = $1 FOR UPDATE',
          [record.user_id]
        );
        const userRow = userRes.rows[0];
        if (
          !userRow ||
          userRow.status === UserStatus.SUSPENDED ||
          userRow.status === UserStatus.DEACTIVATED
        ) {
          return invalid;
        }

        const nowIso = new Date().toISOString();
        await client.query(
          'UPDATE email_verification_tokens SET is_used = TRUE WHERE token_hash = $1',
          [tokenHash]
        );
        await client.query(
          `UPDATE users
              SET email_verified_at = $2,
                  status = CASE WHEN status = $3 THEN $4 ELSE status END,
                  updated_at = $2
            WHERE id = $1`,
          [record.user_id, nowIso, UserStatus.PENDING_VERIFICATION, UserStatus.ACTIVE]
        );
        await this.insertSecurityEventWithClient(
          client,
          'EMAIL_VERIFIED',
          record.user_id,
          record.user_id,
          ipAddress,
          userAgent
        );
        return { success: true, message: 'Your email address has been verified.' };
      });
    }

    this.ensureMemorySeeded();
    const record = this.emailVerificationTokens.get(tokenHash);
    if (!record || record.isUsed) return invalid;
    if (Date.now() > new Date(record.expiresAt).getTime()) return invalid;

    const user = this.users.get(record.userId);
    if (
      !user ||
      user.status === UserStatus.SUSPENDED ||
      user.status === UserStatus.DEACTIVATED
    ) {
      return invalid;
    }

    record.isUsed = true;
    const nowIso = new Date().toISOString();
    user.emailVerifiedAt = nowIso;
    if (user.status === UserStatus.PENDING_VERIFICATION) {
      user.status = UserStatus.ACTIVE;
    }
    user.updatedAt = nowIso;
    await this.recordSecurityEvent('EMAIL_VERIFIED', user.id, user.id, ipAddress, userAgent);
    return { success: true, message: 'Your email address has been verified.' };
  }

  // ==========================================
  // SECURITY AUDIT TRAIL
  // ==========================================

  public async recordSecurityEvent(
    eventType: SecurityEventType,
    actorUserId?: string | null,
    targetUserId?: string | null,
    ipAddress?: string,
    userAgent?: string,
    metadata?: Record<string, unknown>
  ): Promise<SecurityEvent> {
    const event: SecurityEvent = {
      id: CryptoService.generateId('evt'),
      eventType,
      actorUserId: actorUserId || null,
      targetUserId: targetUserId || null,
      ipAddress: CryptoService.anonymizeIp(ipAddress),
      userAgent: userAgent ? userAgent.substring(0, 150) : undefined,
      metadata: metadata || {},
      createdAt: new Date().toISOString(),
    };

    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO security_events
           (id, event_type, actor_user_id, target_user_id, ip_address, user_agent, metadata, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
        [
          event.id,
          event.eventType,
          event.actorUserId,
          event.targetUserId,
          event.ipAddress || null,
          event.userAgent || null,
          JSON.stringify(event.metadata || {}),
          event.createdAt,
        ]
      );
      return event;
    }

    this.securityEvents.unshift(event);
    if (this.securityEvents.length > 2000) {
      this.securityEvents.pop();
    }
    return event;
  }

  public async getSecurityEventsForUser(userId: string, limit: number = 20): Promise<SecurityEvent[]> {
    const safeLimit = Math.min(Math.max(1, limit), 100);
    if (isDatabaseConfigured()) {
      const res = await query<SecurityEventRow>(
        `SELECT * FROM security_events
          WHERE target_user_id = $1 OR actor_user_id = $1
          ORDER BY created_at DESC
          LIMIT $2`,
        [userId, safeLimit]
      );
      return res.rows.map(mapSecurityEventRow);
    }

    this.ensureMemorySeeded();
    return this.securityEvents
      .filter((evt) => evt.targetUserId === userId || evt.actorUserId === userId)
      .slice(0, safeLimit);
  }

  public async getAllSecurityEvents(
    limit: number = 100,
    filters?: { eventType?: SecurityEventType; actorUserId?: string }
  ): Promise<SecurityEvent[]> {
    const safeLimit = Math.min(Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 100), 500);
    const eventType = filters?.eventType;
    const actorUserId = filters?.actorUserId?.trim() || undefined;

    if (isDatabaseConfigured()) {
      const clauses: string[] = [];
      const params: unknown[] = [];

      if (eventType) {
        params.push(eventType);
        clauses.push(`event_type = $${params.length}`);
      }
      if (actorUserId) {
        params.push(actorUserId);
        clauses.push(`actor_user_id = $${params.length}`);
      }

      params.push(safeLimit);
      const whereClause = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const res = await query<SecurityEventRow>(
        `SELECT * FROM security_events ${whereClause} ORDER BY created_at DESC LIMIT $${params.length}`,
        params
      );
      return res.rows.map(mapSecurityEventRow);
    }

    this.ensureMemorySeeded();
    return this.securityEvents
      .filter((evt) => {
        if (eventType && evt.eventType !== eventType) return false;
        if (actorUserId && evt.actorUserId !== actorUserId) return false;
        return true;
      })
      .slice(0, safeLimit);
  }

  // ==========================================
  // FIRST-RUN SUPER ADMIN BOOTSTRAP (ONE-TIME)
  // ==========================================

  public async hasAnyAdminUser(): Promise<boolean> {
    if (isDatabaseConfigured()) {
      const res = await query<{ exists: number }>(
        `SELECT 1 AS exists
           FROM users
          WHERE roles && ARRAY['ADMIN', 'SUPER_ADMIN']::TEXT[]
          LIMIT 1`
      );
      return Boolean(res.rowCount && res.rowCount > 0);
    }

    this.ensureMemorySeeded();
    for (const u of this.users.values()) {
      if (u.roles.includes(UserRole.ADMIN) || u.roles.includes(UserRole.SUPER_ADMIN)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Atomically creates or promotes the first SUPER_ADMIN account.
   * Locks permanently once any ADMIN or SUPER_ADMIN user exists.
   */
  public async bootstrapFirstAdmin(data: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    password: string;
    ipAddress?: string;
    userAgent?: string;
    authTransport?: AuthTransport;
    revokePreviousRawToken?: string;
  }): Promise<{ user: UserProfile; session: UserSession; rawToken: string; promotedExisting: boolean }> {
    const normalizedEmail = CryptoService.normalizeEmail(data.email);
    const countryCode = '+234';
    const normalizedPhone = CryptoService.normalizePhone(data.phone, countryCode);
    const authTransport: AuthTransport = data.authTransport ?? 'bearer';

    const superAdminRoles = RbacService.assertValidRolesForAccountType(AccountType.STAFF, [
      UserRole.SUPER_ADMIN,
      UserRole.ADMIN,
      UserRole.COMPLIANCE,
      UserRole.FINANCE,
    ]);
    const superAdminPermissions = RbacService.getPermissionsForRoles(superAdminRoles);
    const now = new Date();
    const nowIso = now.toISOString();

    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        // Advisory transaction lock guarantees strictly one concurrent claim can succeed.
        await client.query('SELECT pg_advisory_xact_lock($1)', [88240102]);

        const adminCheck = await client.query<{ id: string }>(
          `SELECT id FROM users
            WHERE roles && ARRAY['ADMIN', 'SUPER_ADMIN']::TEXT[]
            LIMIT 1`
        );
        if (adminCheck.rowCount && adminCheck.rowCount > 0) {
          throw new Error('ADMIN_ALREADY_CLAIMED');
        }

        const existingRes = await client.query<UserRow>(
          'SELECT * FROM users WHERE email = $1 LIMIT 1 FOR UPDATE',
          [normalizedEmail]
        );

        let targetUser: UserEntity;
        let promotedExisting = false;

        if (existingRes.rows[0]) {
          const existing = mapUserRow(existingRes.rows[0]);
          if (existing.accountType !== AccountType.STAFF) {
            throw new Error('CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN');
          }
          const passwordMatches = CryptoService.verifyPassword(data.password, existing.passwordHash);
          if (!passwordMatches) {
            throw new Error(
              'A staff account with this email already exists. Enter that account’s current password to promote it to Super Admin.'
            );
          }

          const updatedRes = await client.query<UserRow>(
            `UPDATE users
                SET roles = $2::text[],
                    permissions = $3::text[],
                    status = 'ACTIVE',
                    email_verified_at = COALESCE(email_verified_at, $4),
                    last_login_at = $4,
                    updated_at = $4
              WHERE id = $1
              RETURNING *`,
            [existing.id, superAdminRoles, superAdminPermissions, nowIso]
          );
          targetUser = mapUserRow(updatedRes.rows[0]);
          promotedExisting = true;
        } else {
          const passwordValidation = CryptoService.validatePasswordStrength(data.password);
          if (!passwordValidation.isValid) {
            throw new Error(passwordValidation.errors.join('. '));
          }

          const userId = CryptoService.generateId('usr');
          const passwordHash = CryptoService.hashPassword(data.password);
          const inserted = await client.query<UserRow>(
            `INSERT INTO users (
               id, first_name, last_name, email, phone, country, country_code, timezone, locale,
               password_hash, account_type, status, roles, permissions, failed_login_attempts, locked_until,
               email_verified_at, phone_verified_at, last_login_at, last_password_change_at,
               terms_accepted_at, terms_version, created_at, updated_at
             ) VALUES (
               $1, $2, $3, $4, $5, 'NG', '+234', 'Africa/Lagos', 'en',
               $6, 'STAFF', 'ACTIVE', $7::text[], $8::text[], 0, NULL,
               $9, NULL, $9, $9,
               $9, '2026.1', $9, $9
             )
             RETURNING *`,
            [
              userId,
              data.firstName.trim(),
              data.lastName.trim(),
              normalizedEmail,
              normalizedPhone,
              passwordHash,
              superAdminRoles,
              superAdminPermissions,
              nowIso,
            ]
          );
          targetUser = mapUserRow(inserted.rows[0]);
        }

        const issued = this.buildNewSessionRecord(
          targetUser.id,
          authTransport,
          data.ipAddress,
          data.userAgent
        );
        const { session, rawToken } = issued;

        if (data.revokePreviousRawToken) {
          const prevHash = CryptoService.hashToken(data.revokePreviousRawToken);
          await client.query(
            'UPDATE user_sessions SET is_revoked = TRUE WHERE token_hash = $1 AND is_revoked = FALSE',
            [prevHash]
          );
        }

        await client.query(
          `INSERT INTO user_sessions
             (id, user_id, token_hash, csrf_token, auth_transport, ip_address, user_agent, created_at, last_active_at, expires_at, absolute_expires_at, is_revoked)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, FALSE)`,
          [
            session.id,
            session.userId,
            session.tokenHash,
            session.csrfToken,
            session.authTransport,
            session.ipAddress || null,
            session.userAgent || null,
            session.createdAt,
            session.lastActiveAt,
            session.expiresAt,
            session.absoluteExpiresAt,
          ]
        );

        await this.insertSecurityEventWithClient(
          client,
          'SECURITY_SETTINGS_UPDATED',
          targetUser.id,
          targetUser.id,
          data.ipAddress,
          data.userAgent,
          { action: 'FIRST_SUPER_ADMIN_CLAIMED', promotedExisting }
        );

        return {
          user: this.toPublicProfile(targetUser),
          session,
          rawToken,
          promotedExisting,
        };
      });
    }

    // In-memory fallback
    this.ensureMemorySeeded();
    if (await this.hasAnyAdminUser()) {
      throw new Error('ADMIN_ALREADY_CLAIMED');
    }

    const existing = await this.findByEmail(normalizedEmail);
    let targetUser: UserEntity;
    let promotedExisting = false;

    if (existing) {
      if (existing.accountType !== AccountType.STAFF) {
        throw new Error('CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN');
      }
      if (!CryptoService.verifyPassword(data.password, existing.passwordHash)) {
        throw new Error(
          'A staff account with this email already exists. Enter that account’s current password to promote it to Super Admin.'
        );
      }
      existing.roles = superAdminRoles;
      existing.permissions = superAdminPermissions;
      existing.status = UserStatus.ACTIVE;
      existing.emailVerifiedAt = existing.emailVerifiedAt || nowIso;
      existing.lastLoginAt = nowIso;
      existing.updatedAt = nowIso;
      targetUser = existing;
      promotedExisting = true;
    } else {
      const passwordValidation = CryptoService.validatePasswordStrength(data.password);
      if (!passwordValidation.isValid) {
        throw new Error(passwordValidation.errors.join('. '));
      }
      targetUser = {
        id: CryptoService.generateId('usr'),
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        email: normalizedEmail,
        phone: normalizedPhone,
        country: 'NG',
        countryCode,
        timezone: 'Africa/Lagos',
        locale: 'en',
        passwordHash: CryptoService.hashPassword(data.password),
        accountType: AccountType.STAFF,
        status: UserStatus.ACTIVE,
        roles: superAdminRoles,
        permissions: superAdminPermissions,
        failedLoginAttempts: 0,
        lockedUntil: null,
        emailVerifiedAt: nowIso,
        phoneVerifiedAt: null,
        lastLoginAt: nowIso,
        lastPasswordChangeAt: nowIso,
        termsAcceptedAt: nowIso,
        termsVersion: '2026.1',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.users.set(targetUser.id, targetUser);
    }

    const issued = this.buildNewSessionRecord(
      targetUser.id,
      authTransport,
      data.ipAddress,
      data.userAgent
    );
    if (data.revokePreviousRawToken) {
      const prevHash = CryptoService.hashToken(data.revokePreviousRawToken);
      for (const existingSession of this.sessions.values()) {
        if (existingSession.tokenHash === prevHash && !existingSession.isRevoked) {
          existingSession.isRevoked = true;
        }
      }
    }
    this.sessions.set(issued.session.id, issued.session);

    await this.recordSecurityEvent(
      'SECURITY_SETTINGS_UPDATED',
      targetUser.id,
      targetUser.id,
      data.ipAddress,
      data.userAgent,
      { action: 'FIRST_SUPER_ADMIN_CLAIMED', promotedExisting }
    );

    return {
      user: this.toPublicProfile(targetUser),
      session: issued.session,
      rawToken: issued.rawToken,
      promotedExisting,
    };
  }

  // ==========================================
  // P0-F2: ACTIVE SUPER_ADMIN CHECK, STEP-UP REAUTH, STAFF DIRECTORY,
  // SECURE INVITATIONS & LIFECYCLE CONTROLS
  // ==========================================

  /**
   * Returns true iff at least one ACTIVE STAFF user currently holds SUPER_ADMIN.
   * Used to enforce ADMIN_API_KEY break-glass retirement on sensitive operations.
   */
  public async hasActiveSuperAdmin(): Promise<boolean> {
    if (this.testSessionDbError && process.env.NODE_ENV !== 'production') {
      throw this.testSessionDbError;
    }

    if (isDatabaseConfigured()) {
      const res = await query<{ exists: number }>(
        `SELECT 1 AS exists
           FROM users
          WHERE account_type = 'STAFF'
            AND status = 'ACTIVE'
            AND 'SUPER_ADMIN' = ANY(roles)
          LIMIT 1`
      );
      return Boolean(res.rowCount && res.rowCount > 0);
    }

    this.ensureMemorySeeded();
    for (const u of this.users.values()) {
      if (
        u.accountType === AccountType.STAFF &&
        u.status === UserStatus.ACTIVE &&
        u.roles.includes(UserRole.SUPER_ADMIN)
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Records a session-bound step-up password confirmation (`last_reauth_at`)
   * on the caller's active session only.
   */
  public async recordSessionReauth(
    sessionId: string,
    userId: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<{ reauthenticatedAt: string; validUntil: string; windowSeconds: number }> {
    const nowMs = this.getNowMs();
    const nowIso = new Date(nowMs).toISOString();
    const windowMs = UserStore.getStaffReauthWindowMs();
    const validUntil = new Date(nowMs + windowMs).toISOString();

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        const res = await client.query<{ id: string }>(
          `UPDATE user_sessions
              SET last_reauth_at = $3
            WHERE id = $1
              AND user_id = $2
              AND is_revoked = FALSE
            RETURNING id`,
          [sessionId, userId, nowIso]
        );
        if (!res.rows[0]) {
          throw new StaffDomainError('Active session not found.', 401, 'INVALID_SESSION');
        }
        await this.insertSecurityEventWithClient(
          client,
          'REAUTH_SUCCESS',
          userId,
          userId,
          ipAddress,
          userAgent,
          { sessionId }
        );
      });

      return {
        reauthenticatedAt: nowIso,
        validUntil,
        windowSeconds: Math.floor(windowMs / 1000),
      };
    }

    this.ensureMemorySeeded();
    const session = this.sessions.get(sessionId);
    if (!session || session.userId !== userId || session.isRevoked) {
      throw new StaffDomainError('Active session not found.', 401, 'INVALID_SESSION');
    }
    session.lastReauthAt = nowIso;
    await this.recordSecurityEvent('REAUTH_SUCCESS', userId, userId, ipAddress, userAgent, {
      sessionId,
    });

    return {
      reauthenticatedAt: nowIso,
      validUntil,
      windowSeconds: Math.floor(windowMs / 1000),
    };
  }

  public toPublicStaffInvitation(inv: StaffInvitationEntity): PublicStaffInvitation {
    const nowMs = this.getNowMs();
    const effectiveStatus =
      inv.status === StaffInvitationStatus.PENDING && nowMs > new Date(inv.expiresAt).getTime()
        ? StaffInvitationStatus.EXPIRED
        : inv.status;
    return {
      id: inv.id,
      email: inv.email,
      firstName: inv.firstName,
      lastName: inv.lastName,
      phone: inv.phone,
      assignedRoles: [...inv.assignedRoles],
      status: effectiveStatus,
      invitedBy: inv.invitedBy,
      acceptedUserId: inv.acceptedUserId,
      acceptedAt: inv.acceptedAt,
      revokedBy: inv.revokedBy,
      revokedAt: inv.revokedAt,
      reason: inv.reason,
      expiresAt: inv.expiresAt,
      createdAt: inv.createdAt,
      updatedAt: inv.updatedAt,
    };
  }

  private toStaffMemberSummary(user: UserEntity, activeSessionCount: number): StaffMemberSummary {
    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      accountType: user.accountType,
      status: user.status,
      roles: [...user.roles],
      permissions: RbacService.getPermissionsForRoles(user.roles),
      emailVerified: Boolean(user.emailVerifiedAt),
      lastLoginAt: user.lastLoginAt,
      invitedBy: user.invitedBy ?? null,
      invitedAt: user.invitedAt ?? null,
      suspendedAt: user.suspendedAt ?? null,
      suspendedBy: user.suspendedBy ?? null,
      suspensionReason: user.suspensionReason ?? null,
      deactivatedAt: user.deactivatedAt ?? null,
      deactivatedBy: user.deactivatedBy ?? null,
      deactivationReason: user.deactivationReason ?? null,
      activeSessionCount,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  private countActiveSessionsMemory(userId: string): number {
    const nowMs = this.getNowMs();
    let count = 0;
    for (const s of this.sessions.values()) {
      if (
        s.userId === userId &&
        !s.isRevoked &&
        nowMs <= new Date(s.expiresAt).getTime() &&
        nowMs <= new Date(s.absoluteExpiresAt).getTime()
      ) {
        count += 1;
      }
    }
    return count;
  }

  private countActiveSuperAdminsMemory(): number {
    let count = 0;
    for (const u of this.users.values()) {
      if (
        u.accountType === AccountType.STAFF &&
        u.status === UserStatus.ACTIVE &&
        u.roles.includes(UserRole.SUPER_ADMIN)
      ) {
        count += 1;
      }
    }
    return count;
  }

  private revokeUserSessionsSyncMemory(userId: string, excludeSessionId?: string): number {
    let revokedCount = 0;
    for (const s of this.sessions.values()) {
      if (s.userId === userId && !s.isRevoked && s.id !== excludeSessionId) {
        s.isRevoked = true;
        revokedCount += 1;
      }
    }
    return revokedCount;
  }

  private assertAssignableRolesInput(roles: readonly unknown[]): UserRole[] {
    try {
      return RbacService.assertAssignableStaffRoles(roles);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid staff roles.';
      if (msg === 'SUPER_ADMIN_ROLE_RESTRICTED') {
        throw new StaffDomainError(
          'SUPER_ADMIN cannot be granted through ordinary staff invitations or staff role updates.',
          403,
          'SUPER_ADMIN_ROLE_RESTRICTED'
        );
      }
      throw new StaffDomainError(msg, 400, 'INVALID_STAFF_ROLES');
    }
  }

  public async listStaffUsers(filters?: {
    status?: UserStatus | 'ALL';
    role?: UserRole | 'ALL';
    q?: string;
  }): Promise<{
    staff: StaffMemberSummary[];
    summary: {
      total: number;
      active: number;
      suspended: number;
      deactivated: number;
      superAdmins: number;
      pendingInvitations: number;
    };
  }> {
    const nowIso = new Date(this.getNowMs()).toISOString();
    const rawSearch = (filters?.q || '').trim().toLowerCase();

    if (isDatabaseConfigured()) {
      const [usersRes, sessionsRes, pendingInvRes] = await Promise.all([
        query<UserRow>(
          `SELECT * FROM users
            WHERE account_type = 'STAFF'
            ORDER BY created_at DESC`
        ),
        query<{ user_id: string; active_count: string }>(
          `SELECT user_id, COUNT(*)::text AS active_count
             FROM user_sessions
            WHERE is_revoked = FALSE
              AND expires_at > $1
              AND absolute_expires_at > $1
            GROUP BY user_id`,
          [nowIso]
        ),
        query<{ count: string }>(
          `SELECT COUNT(*)::text AS count
             FROM staff_invitations
            WHERE status = 'PENDING' AND expires_at > $1`,
          [nowIso]
        ),
      ]);

      const sessionCounts = new Map<string, number>();
      for (const row of sessionsRes.rows) {
        sessionCounts.set(row.user_id, Number(row.active_count || 0));
      }

      const allStaff = usersRes.rows.map((row) => {
        const entity = mapUserRow(row);
        return this.toStaffMemberSummary(entity, sessionCounts.get(entity.id) || 0);
      });

      const summary = {
        total: allStaff.length,
        active: allStaff.filter((s) => s.status === UserStatus.ACTIVE).length,
        suspended: allStaff.filter((s) => s.status === UserStatus.SUSPENDED).length,
        deactivated: allStaff.filter((s) => s.status === UserStatus.DEACTIVATED).length,
        superAdmins: allStaff.filter(
          (s) => s.status === UserStatus.ACTIVE && s.roles.includes(UserRole.SUPER_ADMIN)
        ).length,
        pendingInvitations: Number(pendingInvRes.rows[0]?.count || 0),
      };

      const filtered = allStaff.filter((s) => {
        if (filters?.status && filters.status !== 'ALL' && s.status !== filters.status) return false;
        if (filters?.role && filters.role !== 'ALL' && !s.roles.includes(filters.role)) return false;
        if (rawSearch) {
          const hay = `${s.firstName} ${s.lastName} ${s.email} ${s.id} ${s.roles.join(' ')}`.toLowerCase();
          if (!hay.includes(rawSearch)) return false;
        }
        return true;
      });

      return { staff: filtered, summary };
    }

    this.ensureMemorySeeded();
    const allStaff = Array.from(this.users.values())
      .filter((u) => u.accountType === AccountType.STAFF)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((u) => this.toStaffMemberSummary(u, this.countActiveSessionsMemory(u.id)));

    const nowMs = this.getNowMs();
    let pendingInvitations = 0;
    for (const inv of this.staffInvitations.values()) {
      if (inv.status === StaffInvitationStatus.PENDING && nowMs <= new Date(inv.expiresAt).getTime()) {
        pendingInvitations += 1;
      }
    }

    const summary = {
      total: allStaff.length,
      active: allStaff.filter((s) => s.status === UserStatus.ACTIVE).length,
      suspended: allStaff.filter((s) => s.status === UserStatus.SUSPENDED).length,
      deactivated: allStaff.filter((s) => s.status === UserStatus.DEACTIVATED).length,
      superAdmins: allStaff.filter(
        (s) => s.status === UserStatus.ACTIVE && s.roles.includes(UserRole.SUPER_ADMIN)
      ).length,
      pendingInvitations,
    };

    const filtered = allStaff.filter((s) => {
      if (filters?.status && filters.status !== 'ALL' && s.status !== filters.status) return false;
      if (filters?.role && filters.role !== 'ALL' && !s.roles.includes(filters.role)) return false;
      if (rawSearch) {
        const hay = `${s.firstName} ${s.lastName} ${s.email} ${s.id} ${s.roles.join(' ')}`.toLowerCase();
        if (!hay.includes(rawSearch)) return false;
      }
      return true;
    });

    return { staff: filtered, summary };
  }

  public async getStaffUserDetail(userId: string): Promise<{
    staff: StaffMemberSummary;
    sessions: SessionInfo[];
    recentEvents: SecurityEvent[];
  } | null> {
    const user = await this.findById(userId);
    if (!user || user.accountType !== AccountType.STAFF) {
      return null;
    }

    const [sessions, recentEvents] = await Promise.all([
      this.getUserSessions(user.id),
      this.getSecurityEventsForUser(user.id, 30),
    ]);

    return {
      staff: this.toStaffMemberSummary(user, sessions.length),
      sessions,
      recentEvents,
    };
  }

  public async createStaffInvitation(input: {
    actorUserId: string;
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    assignedRoles: readonly unknown[];
    reason?: string;
    expiresInHours?: number;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{ invitation: PublicStaffInvitation; rawToken: string }> {
    const normalizedEmail = CryptoService.normalizeEmail(input.email);
    if (!CryptoService.isValidEmail(normalizedEmail)) {
      throw new StaffDomainError('Please provide a valid work email address.', 400, 'INVALID_EMAIL');
    }

    const firstName = (input.firstName || '').trim();
    const lastName = (input.lastName || '').trim();
    if (firstName.length < 2 || lastName.length < 2) {
      throw new StaffDomainError(
        'First name and last name (minimum 2 characters each) are required.',
        400,
        'VALIDATION_ERROR'
      );
    }

    const assignedRoles = this.assertAssignableRolesInput(input.assignedRoles);
    const normalizedPhone =
      typeof input.phone === 'string' && input.phone.trim().length > 0
        ? CryptoService.normalizePhone(input.phone.trim(), '+234')
        : null;
    const reason =
      typeof input.reason === 'string' && input.reason.trim().length > 0
        ? input.reason.trim().slice(0, 500)
        : null;

    const ttlHours =
      typeof input.expiresInHours === 'number' && Number.isFinite(input.expiresInHours)
        ? Math.min(Math.max(Math.floor(input.expiresInHours), 1), 168)
        : UserStore.DEFAULT_STAFF_INVITE_TTL_HOURS;

    const nowMs = this.getNowMs();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + ttlHours * 60 * 60 * 1000).toISOString();

    const invitationId = CryptoService.generateId('sinv_rec', 12);
    const rawToken = CryptoService.generateToken('sinv');
    const tokenHash = CryptoService.hashToken(rawToken);

    if (isDatabaseConfigured()) {
      const entity = await withTransaction(async (client) => {
        await client.query('SELECT pg_advisory_xact_lock($1)', [
          UserStore.STAFF_LIFECYCLE_ADVISORY_LOCK_ID,
        ]);

        const existingUserRes = await client.query<{ id: string; account_type: string }>(
          'SELECT id, account_type FROM users WHERE email = $1 LIMIT 1',
          [normalizedEmail]
        );
        if (existingUserRes.rows[0]) {
          if (existingUserRes.rows[0].account_type !== AccountType.STAFF) {
            throw new StaffDomainError(
              'An existing customer account uses this email address. Customer accounts cannot be promoted to staff.',
              409,
              'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN'
            );
          }
          throw new StaffDomainError(
            'A staff account with this email address already exists.',
            409,
            'STAFF_ACCOUNT_EXISTS'
          );
        }

        // Expire any stale pending invitation for this email before checking uniqueness
        await client.query(
          `UPDATE staff_invitations
              SET status = 'EXPIRED', updated_at = $2
            WHERE LOWER(email) = LOWER($1)
              AND status = 'PENDING'
              AND expires_at <= $2`,
          [normalizedEmail, nowIso]
        );

        const activePending = await client.query<{ id: string }>(
          `SELECT id FROM staff_invitations
            WHERE LOWER(email) = LOWER($1)
              AND status = 'PENDING'
            LIMIT 1`,
          [normalizedEmail]
        );
        if (activePending.rows[0]) {
          throw new StaffDomainError(
            'An active pending staff invitation already exists for this email address.',
            409,
            'INVITATION_ALREADY_PENDING'
          );
        }

        const inserted = await client.query<StaffInvitationRow>(
          `INSERT INTO staff_invitations (
             id, email, first_name, last_name, phone, assigned_roles, token_hash,
             status, invited_by, reason, expires_at, created_at, updated_at
           ) VALUES (
             $1, $2, $3, $4, $5, $6::text[], $7,
             'PENDING', $8, $9, $10, $11, $11
           )
           RETURNING *`,
          [
            invitationId,
            normalizedEmail,
            firstName,
            lastName,
            normalizedPhone,
            assignedRoles,
            tokenHash,
            input.actorUserId,
            reason,
            expiresAt,
            nowIso,
          ]
        );

        await this.insertSecurityEventWithClient(
          client,
          'STAFF_INVITATION_CREATED',
          input.actorUserId,
          null,
          input.ipAddress,
          input.userAgent,
          {
            invitationId,
            email: normalizedEmail,
            assignedRoles,
            expiresAt,
            reason,
          }
        );

        return mapStaffInvitationRow(inserted.rows[0]);
      });

      return {
        invitation: this.toPublicStaffInvitation(entity),
        rawToken,
      };
    }

    // In-memory fallback (synchronous check + write before any await)
    this.ensureMemorySeeded();
    for (const u of this.users.values()) {
      if (u.email === normalizedEmail) {
        if (u.accountType !== AccountType.STAFF) {
          throw new StaffDomainError(
            'An existing customer account uses this email address. Customer accounts cannot be promoted to staff.',
            409,
            'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN'
          );
        }
        throw new StaffDomainError(
          'A staff account with this email address already exists.',
          409,
          'STAFF_ACCOUNT_EXISTS'
        );
      }
    }

    for (const inv of this.staffInvitations.values()) {
      if (inv.email === normalizedEmail && inv.status === StaffInvitationStatus.PENDING) {
        if (nowMs > new Date(inv.expiresAt).getTime()) {
          inv.status = StaffInvitationStatus.EXPIRED;
          inv.updatedAt = nowIso;
        } else {
          throw new StaffDomainError(
            'An active pending staff invitation already exists for this email address.',
            409,
            'INVITATION_ALREADY_PENDING'
          );
        }
      }
    }

    const entity: StaffInvitationEntity = {
      id: invitationId,
      email: normalizedEmail,
      firstName,
      lastName,
      phone: normalizedPhone,
      assignedRoles,
      tokenHash,
      status: StaffInvitationStatus.PENDING,
      invitedBy: input.actorUserId,
      acceptedUserId: null,
      acceptedAt: null,
      revokedBy: null,
      revokedAt: null,
      reason,
      expiresAt,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.staffInvitations.set(entity.id, entity);

    await this.recordSecurityEvent(
      'STAFF_INVITATION_CREATED',
      input.actorUserId,
      null,
      input.ipAddress,
      input.userAgent,
      {
        invitationId: entity.id,
        email: entity.email,
        assignedRoles: entity.assignedRoles,
        expiresAt: entity.expiresAt,
        reason: entity.reason,
      }
    );

    return {
      invitation: this.toPublicStaffInvitation(entity),
      rawToken,
    };
  }

  public async listStaffInvitations(filters?: {
    status?: StaffInvitationStatus | 'ALL';
  }): Promise<PublicStaffInvitation[]> {
    const nowIso = new Date(this.getNowMs()).toISOString();

    if (isDatabaseConfigured()) {
      // Opportunistically persist expired status for overdue pending invitations
      await query(
        `UPDATE staff_invitations
            SET status = 'EXPIRED', updated_at = $1
          WHERE status = 'PENDING' AND expires_at <= $1`,
        [nowIso]
      );
      const res = await query<StaffInvitationRow>(
        'SELECT * FROM staff_invitations ORDER BY created_at DESC LIMIT 200'
      );
      return res.rows
        .map((r) => this.toPublicStaffInvitation(mapStaffInvitationRow(r)))
        .filter((inv) => !filters?.status || filters.status === 'ALL' || inv.status === filters.status);
    }

    this.ensureMemorySeeded();
    const nowMs = this.getNowMs();
    for (const inv of this.staffInvitations.values()) {
      if (inv.status === StaffInvitationStatus.PENDING && nowMs > new Date(inv.expiresAt).getTime()) {
        inv.status = StaffInvitationStatus.EXPIRED;
        inv.updatedAt = nowIso;
      }
    }

    return Array.from(this.staffInvitations.values())
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((inv) => this.toPublicStaffInvitation(inv))
      .filter((inv) => !filters?.status || filters.status === 'ALL' || inv.status === filters.status);
  }

  public async resendStaffInvitation(
    invitationId: string,
    actorUserId: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<{ invitation: PublicStaffInvitation; rawToken: string }> {
    const nowMs = this.getNowMs();
    const nowIso = new Date(nowMs).toISOString();
    const nextExpiresAt = new Date(
      nowMs + UserStore.DEFAULT_STAFF_INVITE_TTL_HOURS * 60 * 60 * 1000
    ).toISOString();
    const rawToken = CryptoService.generateToken('sinv');
    const tokenHash = CryptoService.hashToken(rawToken);

    if (isDatabaseConfigured()) {
      const updated = await withTransaction(async (client) => {
        const res = await client.query<StaffInvitationRow>(
          'SELECT * FROM staff_invitations WHERE id = $1 FOR UPDATE',
          [invitationId]
        );
        const row = res.rows[0];
        if (!row) {
          throw new StaffDomainError('Staff invitation not found.', 404, 'INVITATION_NOT_FOUND');
        }
        if (row.status === StaffInvitationStatus.ACCEPTED) {
          throw new StaffDomainError(
            'Accepted invitations cannot be resent.',
            409,
            'INVITATION_ALREADY_ACCEPTED'
          );
        }
        if (row.status === StaffInvitationStatus.REVOKED) {
          throw new StaffDomainError(
            'Revoked invitations cannot be resent. Create a new invitation instead.',
            409,
            'INVITATION_REVOKED'
          );
        }
        if (row.status !== StaffInvitationStatus.PENDING) {
          throw new StaffDomainError(
            'Expired invitations cannot be resent. Create a new invitation instead.',
            409,
            'INVITATION_EXPIRED'
          );
        }

        const nextRes = await client.query<StaffInvitationRow>(
          `UPDATE staff_invitations
              SET token_hash = $2,
                  expires_at = $3,
                  updated_at = $4
            WHERE id = $1
            RETURNING *`,
          [invitationId, tokenHash, nextExpiresAt, nowIso]
        );

        await this.insertSecurityEventWithClient(
          client,
          'STAFF_INVITATION_RESENT',
          actorUserId,
          null,
          ipAddress,
          userAgent,
          {
            invitationId,
            email: row.email,
            expiresAt: nextExpiresAt,
          }
        );

        return mapStaffInvitationRow(nextRes.rows[0]);
      });

      return {
        invitation: this.toPublicStaffInvitation(updated),
        rawToken,
      };
    }

    this.ensureMemorySeeded();
    const inv = this.staffInvitations.get(invitationId);
    if (!inv) {
      throw new StaffDomainError('Staff invitation not found.', 404, 'INVITATION_NOT_FOUND');
    }
    if (inv.status === StaffInvitationStatus.ACCEPTED) {
      throw new StaffDomainError(
        'Accepted invitations cannot be resent.',
        409,
        'INVITATION_ALREADY_ACCEPTED'
      );
    }
    if (inv.status === StaffInvitationStatus.REVOKED) {
      throw new StaffDomainError(
        'Revoked invitations cannot be resent. Create a new invitation instead.',
        409,
        'INVITATION_REVOKED'
      );
    }
    if (inv.status !== StaffInvitationStatus.PENDING) {
      throw new StaffDomainError(
        'Expired invitations cannot be resent. Create a new invitation instead.',
        409,
        'INVITATION_EXPIRED'
      );
    }

    inv.tokenHash = tokenHash;
    inv.expiresAt = nextExpiresAt;
    inv.updatedAt = nowIso;

    await this.recordSecurityEvent(
      'STAFF_INVITATION_RESENT',
      actorUserId,
      null,
      ipAddress,
      userAgent,
      {
        invitationId: inv.id,
        email: inv.email,
        expiresAt: nextExpiresAt,
      }
    );

    return {
      invitation: this.toPublicStaffInvitation(inv),
      rawToken,
    };
  }

  public async revokeStaffInvitation(
    invitationId: string,
    actorUserId: string,
    reason?: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<PublicStaffInvitation> {
    const nowIso = new Date(this.getNowMs()).toISOString();
    const cleanReason =
      typeof reason === 'string' && reason.trim().length > 0 ? reason.trim().slice(0, 500) : null;

    if (isDatabaseConfigured()) {
      const updated = await withTransaction(async (client) => {
        const res = await client.query<StaffInvitationRow>(
          'SELECT * FROM staff_invitations WHERE id = $1 FOR UPDATE',
          [invitationId]
        );
        const row = res.rows[0];
        if (!row) {
          throw new StaffDomainError('Staff invitation not found.', 404, 'INVITATION_NOT_FOUND');
        }
        if (row.status === StaffInvitationStatus.ACCEPTED) {
          throw new StaffDomainError(
            'Accepted invitations cannot be revoked. Suspend or deactivate the staff account instead.',
            409,
            'INVITATION_ALREADY_ACCEPTED'
          );
        }
        if (row.status === StaffInvitationStatus.REVOKED) {
          throw new StaffDomainError(
            'This invitation has already been revoked.',
            409,
            'INVITATION_ALREADY_REVOKED'
          );
        }

        const nextRes = await client.query<StaffInvitationRow>(
          `UPDATE staff_invitations
              SET status = 'REVOKED',
                  revoked_by = $2,
                  revoked_at = $3,
                  reason = COALESCE($4, reason),
                  updated_at = $3
            WHERE id = $1
            RETURNING *`,
          [invitationId, actorUserId, nowIso, cleanReason]
        );

        await this.insertSecurityEventWithClient(
          client,
          'STAFF_INVITATION_REVOKED',
          actorUserId,
          null,
          ipAddress,
          userAgent,
          {
            invitationId,
            email: row.email,
            reason: cleanReason,
          }
        );

        return mapStaffInvitationRow(nextRes.rows[0]);
      });

      return this.toPublicStaffInvitation(updated);
    }

    this.ensureMemorySeeded();
    const inv = this.staffInvitations.get(invitationId);
    if (!inv) {
      throw new StaffDomainError('Staff invitation not found.', 404, 'INVITATION_NOT_FOUND');
    }
    if (inv.status === StaffInvitationStatus.ACCEPTED) {
      throw new StaffDomainError(
        'Accepted invitations cannot be revoked. Suspend or deactivate the staff account instead.',
        409,
        'INVITATION_ALREADY_ACCEPTED'
      );
    }
    if (inv.status === StaffInvitationStatus.REVOKED) {
      throw new StaffDomainError(
        'This invitation has already been revoked.',
        409,
        'INVITATION_ALREADY_REVOKED'
      );
    }

    inv.status = StaffInvitationStatus.REVOKED;
    inv.revokedBy = actorUserId;
    inv.revokedAt = nowIso;
    if (cleanReason) inv.reason = cleanReason;
    inv.updatedAt = nowIso;

    await this.recordSecurityEvent(
      'STAFF_INVITATION_REVOKED',
      actorUserId,
      null,
      ipAddress,
      userAgent,
      {
        invitationId: inv.id,
        email: inv.email,
        reason: cleanReason,
      }
    );

    return this.toPublicStaffInvitation(inv);
  }

  public async inspectStaffInvitationToken(rawToken: string): Promise<
    | {
        valid: true;
        invitation: {
          firstName: string;
          lastName: string;
          maskedEmail: string;
          assignedRoles: UserRole[];
          expiresAt: string;
        };
      }
    | { valid: false }
  > {
    if (!rawToken || typeof rawToken !== 'string' || !rawToken.trim()) {
      return { valid: false };
    }

    const tokenHash = CryptoService.hashToken(rawToken.trim());
    const nowMs = this.getNowMs();

    let inv: StaffInvitationEntity | undefined;
    if (isDatabaseConfigured()) {
      const res = await query<StaffInvitationRow>(
        'SELECT * FROM staff_invitations WHERE token_hash = $1 LIMIT 1',
        [tokenHash]
      );
      inv = res.rows[0] ? mapStaffInvitationRow(res.rows[0]) : undefined;
    } else {
      this.ensureMemorySeeded();
      for (const candidate of this.staffInvitations.values()) {
        if (candidate.tokenHash === tokenHash) {
          inv = candidate;
          break;
        }
      }
    }

    if (!inv || inv.status !== StaffInvitationStatus.PENDING) {
      return { valid: false };
    }
    if (nowMs > new Date(inv.expiresAt).getTime()) {
      return { valid: false };
    }

    return {
      valid: true,
      invitation: {
        firstName: inv.firstName,
        lastName: inv.lastName,
        maskedEmail: maskEmailAddress(inv.email),
        assignedRoles: [...inv.assignedRoles],
        expiresAt: inv.expiresAt,
      },
    };
  }

  public async acceptStaffInvitation(input: {
    token: string;
    password: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    ipAddress?: string;
    userAgent?: string;
    authTransport?: AuthTransport;
    revokePreviousRawToken?: string;
  }): Promise<{
    user: UserProfile;
    session: UserSession;
    rawToken: string;
    invitation: PublicStaffInvitation;
  }> {
    if (!input.token || typeof input.token !== 'string' || !input.token.trim()) {
      throw new StaffDomainError(
        'This staff invitation link is invalid or has expired.',
        400,
        'INVALID_OR_EXPIRED_INVITATION'
      );
    }

    const passwordValidation = CryptoService.validatePasswordStrength(input.password);
    if (!passwordValidation.isValid) {
      throw new StaffDomainError(passwordValidation.errors.join('. '), 400, 'WEAK_PASSWORD');
    }

    const tokenHash = CryptoService.hashToken(input.token.trim());
    const nowMs = this.getNowMs();
    const nowIso = new Date(nowMs).toISOString();
    const authTransport: AuthTransport = input.authTransport ?? 'bearer';

    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        await client.query('SELECT pg_advisory_xact_lock($1)', [
          UserStore.STAFF_LIFECYCLE_ADVISORY_LOCK_ID,
        ]);

        const invRes = await client.query<StaffInvitationRow>(
          'SELECT * FROM staff_invitations WHERE token_hash = $1 FOR UPDATE',
          [tokenHash]
        );
        const invRow = invRes.rows[0];
        if (!invRow || invRow.status !== StaffInvitationStatus.PENDING) {
          throw new StaffDomainError(
            'This staff invitation link is invalid or has expired.',
            400,
            'INVALID_OR_EXPIRED_INVITATION'
          );
        }

        const inv = mapStaffInvitationRow(invRow);
        if (nowMs > new Date(inv.expiresAt).getTime()) {
          await client.query(
            `UPDATE staff_invitations SET status = 'EXPIRED', updated_at = $2 WHERE id = $1`,
            [inv.id, nowIso]
          );
          throw new StaffDomainError(
            'This staff invitation link is invalid or has expired.',
            400,
            'INVALID_OR_EXPIRED_INVITATION'
          );
        }

        // Defense in depth: re-verify stored roles are assignable non-SUPER_ADMIN staff roles
        const assignedRoles = this.assertAssignableRolesInput(inv.assignedRoles);
        const permissions = RbacService.getPermissionsForRoles(assignedRoles);

        const existingUserRes = await client.query<{ id: string; account_type: string }>(
          'SELECT id, account_type FROM users WHERE email = $1 LIMIT 1',
          [inv.email]
        );
        if (existingUserRes.rows[0]) {
          if (existingUserRes.rows[0].account_type !== AccountType.STAFF) {
            throw new StaffDomainError(
              'Customer accounts cannot be promoted to staff.',
              409,
              'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN'
            );
          }
          throw new StaffDomainError(
            'A staff account with this email address already exists.',
            409,
            'STAFF_ACCOUNT_EXISTS'
          );
        }

        const firstName = (input.firstName?.trim() || inv.firstName).slice(0, 100);
        const lastName = (input.lastName?.trim() || inv.lastName).slice(0, 100);
        const phoneSource = input.phone?.trim() || inv.phone || '+2348000000000';
        const normalizedPhone = CryptoService.normalizePhone(phoneSource, '+234');
        const userId = CryptoService.generateId('usr');
        const passwordHash = CryptoService.hashPassword(input.password);

        const insertedUserRes = await client.query<UserRow>(
          `INSERT INTO users (
             id, first_name, last_name, email, phone, country, country_code, timezone, locale,
             password_hash, account_type, status, roles, permissions, failed_login_attempts, locked_until,
             email_verified_at, phone_verified_at, last_login_at, last_password_change_at,
             terms_accepted_at, terms_version, invited_by, invited_at, created_at, updated_at
           ) VALUES (
             $1, $2, $3, $4, $5, 'NG', '+234', 'Africa/Lagos', 'en',
             $6, 'STAFF', 'ACTIVE', $7::text[], $8::text[], 0, NULL,
             $9, NULL, $9, $9,
             $9, '2026.1', $10, $11, $9, $9
           )
           RETURNING *`,
          [
            userId,
            firstName,
            lastName,
            inv.email,
            normalizedPhone,
            passwordHash,
            assignedRoles,
            permissions,
            nowIso,
            inv.invitedBy,
            inv.createdAt,
          ]
        );
        const newUser = mapUserRow(insertedUserRes.rows[0]);

        const updatedInvRes = await client.query<StaffInvitationRow>(
          `UPDATE staff_invitations
              SET status = 'ACCEPTED',
                  accepted_user_id = $2,
                  accepted_at = $3,
                  updated_at = $3
            WHERE id = $1
            RETURNING *`,
          [inv.id, newUser.id, nowIso]
        );

        if (input.revokePreviousRawToken) {
          const prevHash = CryptoService.hashToken(input.revokePreviousRawToken);
          await client.query(
            'UPDATE user_sessions SET is_revoked = TRUE WHERE token_hash = $1 AND is_revoked = FALSE',
            [prevHash]
          );
        }

        const issued = this.buildNewSessionRecord(
          newUser.id,
          authTransport,
          input.ipAddress,
          input.userAgent
        );
        const { session, rawToken } = issued;

        await client.query(
          `INSERT INTO user_sessions
             (id, user_id, token_hash, csrf_token, auth_transport, ip_address, user_agent, created_at, last_active_at, expires_at, absolute_expires_at, is_revoked)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, FALSE)`,
          [
            session.id,
            session.userId,
            session.tokenHash,
            session.csrfToken,
            session.authTransport,
            session.ipAddress || null,
            session.userAgent || null,
            session.createdAt,
            session.lastActiveAt,
            session.expiresAt,
            session.absoluteExpiresAt,
          ]
        );

        await this.insertSecurityEventWithClient(
          client,
          'STAFF_INVITATION_ACCEPTED',
          newUser.id,
          newUser.id,
          input.ipAddress,
          input.userAgent,
          {
            invitationId: inv.id,
            invitedBy: inv.invitedBy,
            assignedRoles,
          }
        );

        return {
          user: this.toPublicProfile(newUser),
          session,
          rawToken,
          invitation: this.toPublicStaffInvitation(mapStaffInvitationRow(updatedInvRes.rows[0])),
        };
      });
    }

    // In-memory atomic critical section (strictly synchronous before any await)
    this.ensureMemorySeeded();
    let inv: StaffInvitationEntity | undefined;
    for (const candidate of this.staffInvitations.values()) {
      if (candidate.tokenHash === tokenHash) {
        inv = candidate;
        break;
      }
    }
    if (!inv || inv.status !== StaffInvitationStatus.PENDING) {
      throw new StaffDomainError(
        'This staff invitation link is invalid or has expired.',
        400,
        'INVALID_OR_EXPIRED_INVITATION'
      );
    }
    if (nowMs > new Date(inv.expiresAt).getTime()) {
      inv.status = StaffInvitationStatus.EXPIRED;
      inv.updatedAt = nowIso;
      throw new StaffDomainError(
        'This staff invitation link is invalid or has expired.',
        400,
        'INVALID_OR_EXPIRED_INVITATION'
      );
    }

    const assignedRoles = this.assertAssignableRolesInput(inv.assignedRoles);
    const permissions = RbacService.getPermissionsForRoles(assignedRoles);

    for (const u of this.users.values()) {
      if (u.email === inv.email) {
        if (u.accountType !== AccountType.STAFF) {
          throw new StaffDomainError(
            'Customer accounts cannot be promoted to staff.',
            409,
            'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN'
          );
        }
        throw new StaffDomainError(
          'A staff account with this email address already exists.',
          409,
          'STAFF_ACCOUNT_EXISTS'
        );
      }
    }

    const firstName = (input.firstName?.trim() || inv.firstName).slice(0, 100);
    const lastName = (input.lastName?.trim() || inv.lastName).slice(0, 100);
    const phoneSource = input.phone?.trim() || inv.phone || '+2348000000000';
    const normalizedPhone = CryptoService.normalizePhone(phoneSource, '+234');
    const userId = CryptoService.generateId('usr');

    const newUser: UserEntity = {
      id: userId,
      firstName,
      lastName,
      email: inv.email,
      phone: normalizedPhone,
      country: 'NG',
      countryCode: '+234',
      timezone: 'Africa/Lagos',
      locale: 'en',
      passwordHash: CryptoService.hashPassword(input.password),
      accountType: AccountType.STAFF,
      status: UserStatus.ACTIVE,
      roles: assignedRoles,
      permissions,
      failedLoginAttempts: 0,
      lockedUntil: null,
      emailVerifiedAt: nowIso,
      phoneVerifiedAt: null,
      lastLoginAt: nowIso,
      lastPasswordChangeAt: nowIso,
      termsAcceptedAt: nowIso,
      termsVersion: '2026.1',
      invitedBy: inv.invitedBy,
      invitedAt: inv.createdAt,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    inv.status = StaffInvitationStatus.ACCEPTED;
    inv.acceptedUserId = newUser.id;
    inv.acceptedAt = nowIso;
    inv.updatedAt = nowIso;
    this.users.set(newUser.id, newUser);

    if (input.revokePreviousRawToken) {
      const prevHash = CryptoService.hashToken(input.revokePreviousRawToken);
      for (const existingSession of this.sessions.values()) {
        if (existingSession.tokenHash === prevHash && !existingSession.isRevoked) {
          existingSession.isRevoked = true;
        }
      }
    }

    const issued = this.buildNewSessionRecord(
      newUser.id,
      authTransport,
      input.ipAddress,
      input.userAgent
    );
    this.sessions.set(issued.session.id, issued.session);

    await this.recordSecurityEvent(
      'STAFF_INVITATION_ACCEPTED',
      newUser.id,
      newUser.id,
      input.ipAddress,
      input.userAgent,
      {
        invitationId: inv.id,
        invitedBy: inv.invitedBy,
        assignedRoles,
      }
    );

    return {
      user: this.toPublicProfile(newUser),
      session: issued.session,
      rawToken: issued.rawToken,
      invitation: this.toPublicStaffInvitation(inv),
    };
  }

  public async updateStaffRoles(input: {
    actorUserId: string;
    targetUserId: string;
    roles: readonly unknown[];
    reason?: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{ staff: StaffMemberSummary; sessionsRevoked: number }> {
    const nextRoles = this.assertAssignableRolesInput(input.roles);
    const nextPermissions = RbacService.getPermissionsForRoles(nextRoles);
    const nowIso = new Date(this.getNowMs()).toISOString();
    const cleanReason =
      typeof input.reason === 'string' && input.reason.trim().length > 0
        ? input.reason.trim().slice(0, 500)
        : null;

    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        await client.query('SELECT pg_advisory_xact_lock($1)', [
          UserStore.STAFF_LIFECYCLE_ADVISORY_LOCK_ID,
        ]);

        const targetRes = await client.query<UserRow>(
          'SELECT * FROM users WHERE id = $1 FOR UPDATE',
          [input.targetUserId]
        );
        if (!targetRes.rows[0]) {
          throw new StaffDomainError('Staff account not found.', 404, 'STAFF_NOT_FOUND');
        }

        const target = mapUserRow(targetRes.rows[0]);
        if (target.accountType !== AccountType.STAFF) {
          throw new StaffDomainError(
            'Customer accounts cannot be managed or promoted through staff endpoints.',
            403,
            'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN'
          );
        }
        if (target.status === UserStatus.DEACTIVATED) {
          throw new StaffDomainError(
            'Deactivated staff accounts cannot have their roles modified.',
            409,
            'STAFF_ACCOUNT_DEACTIVATED'
          );
        }

        const wasSuperAdmin = target.roles.includes(UserRole.SUPER_ADMIN);
        if (wasSuperAdmin && input.actorUserId === target.id) {
          throw new StaffDomainError(
            'You cannot remove your own SUPER_ADMIN role.',
            403,
            'SELF_ROLE_DEMOTION_FORBIDDEN'
          );
        }

        if (wasSuperAdmin && target.status === UserStatus.ACTIVE) {
          const superAdmins = await client.query<{ id: string }>(
            `SELECT id FROM users
              WHERE account_type = 'STAFF'
                AND status = 'ACTIVE'
                AND 'SUPER_ADMIN' = ANY(roles)
              FOR UPDATE`
          );
          if (superAdmins.rows.length <= 1) {
            throw new StaffDomainError(
              'Cannot remove SUPER_ADMIN role from the last active SUPER_ADMIN account.',
              409,
              'LAST_SUPER_ADMIN_PROTECTED'
            );
          }
        }

        const previousRoles = [...target.roles];
        const rolesRemoved = previousRoles.some((r) => !nextRoles.includes(r));

        const updatedRes = await client.query<UserRow>(
          `UPDATE users
              SET roles = $2::text[],
                  permissions = $3::text[],
                  updated_at = $4
            WHERE id = $1
            RETURNING *`,
          [target.id, nextRoles, nextPermissions, nowIso]
        );

        let sessionsRevoked = 0;
        if (rolesRemoved) {
          const revokeRes = await client.query(
            `UPDATE user_sessions
                SET is_revoked = TRUE
              WHERE user_id = $1 AND is_revoked = FALSE`,
            [target.id]
          );
          sessionsRevoked = revokeRes.rowCount || 0;
        }

        await this.insertSecurityEventWithClient(
          client,
          'STAFF_ROLES_UPDATED',
          input.actorUserId,
          target.id,
          input.ipAddress,
          input.userAgent,
          {
            previousRoles,
            newRoles: nextRoles,
            sessionsRevoked,
            reason: cleanReason,
          }
        );

        const activeCountRes = await client.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count
             FROM user_sessions
            WHERE user_id = $1 AND is_revoked = FALSE AND expires_at > $2 AND absolute_expires_at > $2`,
          [target.id, nowIso]
        );

        return {
          staff: this.toStaffMemberSummary(
            mapUserRow(updatedRes.rows[0]),
            Number(activeCountRes.rows[0]?.count || 0)
          ),
          sessionsRevoked,
        };
      });
    }

    // In-memory synchronous critical section
    this.ensureMemorySeeded();
    const target = this.users.get(input.targetUserId);
    if (!target) {
      throw new StaffDomainError('Staff account not found.', 404, 'STAFF_NOT_FOUND');
    }
    if (target.accountType !== AccountType.STAFF) {
      throw new StaffDomainError(
        'Customer accounts cannot be managed or promoted through staff endpoints.',
        403,
        'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN'
      );
    }
    if (target.status === UserStatus.DEACTIVATED) {
      throw new StaffDomainError(
        'Deactivated staff accounts cannot have their roles modified.',
        409,
        'STAFF_ACCOUNT_DEACTIVATED'
      );
    }

    const wasSuperAdmin = target.roles.includes(UserRole.SUPER_ADMIN);
    if (wasSuperAdmin && input.actorUserId === target.id) {
      throw new StaffDomainError(
        'You cannot remove your own SUPER_ADMIN role.',
        403,
        'SELF_ROLE_DEMOTION_FORBIDDEN'
      );
    }

    if (wasSuperAdmin && target.status === UserStatus.ACTIVE) {
      if (this.countActiveSuperAdminsMemory() <= 1) {
        throw new StaffDomainError(
          'Cannot remove SUPER_ADMIN role from the last active SUPER_ADMIN account.',
          409,
          'LAST_SUPER_ADMIN_PROTECTED'
        );
      }
    }

    const previousRoles = [...target.roles];
    const rolesRemoved = previousRoles.some((r) => !nextRoles.includes(r));

    target.roles = [...nextRoles];
    target.permissions = [...nextPermissions];
    target.updatedAt = nowIso;

    const sessionsRevoked = rolesRemoved ? this.revokeUserSessionsSyncMemory(target.id) : 0;

    await this.recordSecurityEvent(
      'STAFF_ROLES_UPDATED',
      input.actorUserId,
      target.id,
      input.ipAddress,
      input.userAgent,
      {
        previousRoles,
        newRoles: nextRoles,
        sessionsRevoked,
        reason: cleanReason,
      }
    );

    return {
      staff: this.toStaffMemberSummary(target, this.countActiveSessionsMemory(target.id)),
      sessionsRevoked,
    };
  }

  public async suspendStaffUser(input: {
    actorUserId: string;
    targetUserId: string;
    reason: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{ staff: StaffMemberSummary; sessionsRevoked: number }> {
    const cleanReason = (input.reason || '').trim();
    if (cleanReason.length < 5 || cleanReason.length > 500) {
      throw new StaffDomainError(
        'A suspension reason (5 to 500 characters) is required.',
        400,
        'REASON_REQUIRED'
      );
    }
    if (input.actorUserId === input.targetUserId) {
      throw new StaffDomainError(
        'You cannot suspend your own administrator account.',
        403,
        'SELF_LIFECYCLE_ACTION_FORBIDDEN'
      );
    }

    const nowIso = new Date(this.getNowMs()).toISOString();

    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        await client.query('SELECT pg_advisory_xact_lock($1)', [
          UserStore.STAFF_LIFECYCLE_ADVISORY_LOCK_ID,
        ]);

        const targetRes = await client.query<UserRow>(
          'SELECT * FROM users WHERE id = $1 FOR UPDATE',
          [input.targetUserId]
        );
        if (!targetRes.rows[0]) {
          throw new StaffDomainError('Staff account not found.', 404, 'STAFF_NOT_FOUND');
        }
        const target = mapUserRow(targetRes.rows[0]);
        if (target.accountType !== AccountType.STAFF) {
          throw new StaffDomainError(
            'Customer accounts cannot be managed through staff lifecycle endpoints.',
            403,
            'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN'
          );
        }
        if (target.status === UserStatus.DEACTIVATED) {
          throw new StaffDomainError(
            'Deactivated staff accounts cannot be suspended.',
            409,
            'STAFF_ACCOUNT_DEACTIVATED'
          );
        }
        if (target.status === UserStatus.SUSPENDED) {
          throw new StaffDomainError(
            'This staff account is already suspended.',
            409,
            'STAFF_ALREADY_SUSPENDED'
          );
        }

        if (target.roles.includes(UserRole.SUPER_ADMIN) && target.status === UserStatus.ACTIVE) {
          const superAdmins = await client.query<{ id: string }>(
            `SELECT id FROM users
              WHERE account_type = 'STAFF'
                AND status = 'ACTIVE'
                AND 'SUPER_ADMIN' = ANY(roles)
              FOR UPDATE`
          );
          if (superAdmins.rows.length <= 1) {
            throw new StaffDomainError(
              'Cannot suspend the last active SUPER_ADMIN account.',
              409,
              'LAST_SUPER_ADMIN_PROTECTED'
            );
          }
        }

        const updatedRes = await client.query<UserRow>(
          `UPDATE users
              SET status = 'SUSPENDED',
                  suspended_at = $2,
                  suspended_by = $3,
                  suspension_reason = $4,
                  updated_at = $2
            WHERE id = $1
            RETURNING *`,
          [target.id, nowIso, input.actorUserId, cleanReason]
        );

        const revokeRes = await client.query(
          `UPDATE user_sessions
              SET is_revoked = TRUE
            WHERE user_id = $1 AND is_revoked = FALSE`,
          [target.id]
        );
        const sessionsRevoked = revokeRes.rowCount || 0;

        await this.insertSecurityEventWithClient(
          client,
          'STAFF_SUSPENDED',
          input.actorUserId,
          target.id,
          input.ipAddress,
          input.userAgent,
          {
            reason: cleanReason,
            sessionsRevoked,
            targetRoles: target.roles,
          }
        );

        return {
          staff: this.toStaffMemberSummary(mapUserRow(updatedRes.rows[0]), 0),
          sessionsRevoked,
        };
      });
    }

    this.ensureMemorySeeded();
    const target = this.users.get(input.targetUserId);
    if (!target) {
      throw new StaffDomainError('Staff account not found.', 404, 'STAFF_NOT_FOUND');
    }
    if (target.accountType !== AccountType.STAFF) {
      throw new StaffDomainError(
        'Customer accounts cannot be managed through staff lifecycle endpoints.',
        403,
        'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN'
      );
    }
    if (target.status === UserStatus.DEACTIVATED) {
      throw new StaffDomainError(
        'Deactivated staff accounts cannot be suspended.',
        409,
        'STAFF_ACCOUNT_DEACTIVATED'
      );
    }
    if (target.status === UserStatus.SUSPENDED) {
      throw new StaffDomainError(
        'This staff account is already suspended.',
        409,
        'STAFF_ALREADY_SUSPENDED'
      );
    }

    if (target.roles.includes(UserRole.SUPER_ADMIN) && target.status === UserStatus.ACTIVE) {
      if (this.countActiveSuperAdminsMemory() <= 1) {
        throw new StaffDomainError(
          'Cannot suspend the last active SUPER_ADMIN account.',
          409,
          'LAST_SUPER_ADMIN_PROTECTED'
        );
      }
    }

    target.status = UserStatus.SUSPENDED;
    target.suspendedAt = nowIso;
    target.suspendedBy = input.actorUserId;
    target.suspensionReason = cleanReason;
    target.updatedAt = nowIso;

    const sessionsRevoked = this.revokeUserSessionsSyncMemory(target.id);

    await this.recordSecurityEvent(
      'STAFF_SUSPENDED',
      input.actorUserId,
      target.id,
      input.ipAddress,
      input.userAgent,
      {
        reason: cleanReason,
        sessionsRevoked,
        targetRoles: target.roles,
      }
    );

    return {
      staff: this.toStaffMemberSummary(target, 0),
      sessionsRevoked,
    };
  }

  public async reactivateStaffUser(input: {
    actorUserId: string;
    targetUserId: string;
    reason?: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{ staff: StaffMemberSummary }> {
    const cleanReason =
      typeof input.reason === 'string' && input.reason.trim().length > 0
        ? input.reason.trim().slice(0, 500)
        : null;
    const nowIso = new Date(this.getNowMs()).toISOString();

    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        await client.query('SELECT pg_advisory_xact_lock($1)', [
          UserStore.STAFF_LIFECYCLE_ADVISORY_LOCK_ID,
        ]);

        const targetRes = await client.query<UserRow>(
          'SELECT * FROM users WHERE id = $1 FOR UPDATE',
          [input.targetUserId]
        );
        if (!targetRes.rows[0]) {
          throw new StaffDomainError('Staff account not found.', 404, 'STAFF_NOT_FOUND');
        }
        const target = mapUserRow(targetRes.rows[0]);
        if (target.accountType !== AccountType.STAFF) {
          throw new StaffDomainError(
            'Customer accounts cannot be managed through staff lifecycle endpoints.',
            403,
            'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN'
          );
        }
        if (target.status === UserStatus.DEACTIVATED) {
          throw new StaffDomainError(
            'Permanently deactivated staff accounts cannot be reactivated.',
            409,
            'STAFF_ACCOUNT_DEACTIVATED'
          );
        }
        if (target.status === UserStatus.ACTIVE) {
          throw new StaffDomainError(
            'This staff account is already active.',
            409,
            'STAFF_ALREADY_ACTIVE'
          );
        }

        const updatedRes = await client.query<UserRow>(
          `UPDATE users
              SET status = 'ACTIVE',
                  failed_login_attempts = 0,
                  locked_until = NULL,
                  suspended_at = NULL,
                  suspended_by = NULL,
                  suspension_reason = NULL,
                  updated_at = $2
            WHERE id = $1
            RETURNING *`,
          [target.id, nowIso]
        );

        await this.insertSecurityEventWithClient(
          client,
          'STAFF_REACTIVATED',
          input.actorUserId,
          target.id,
          input.ipAddress,
          input.userAgent,
          {
            previousStatus: target.status,
            reason: cleanReason,
          }
        );

        return {
          staff: this.toStaffMemberSummary(mapUserRow(updatedRes.rows[0]), 0),
        };
      });
    }

    this.ensureMemorySeeded();
    const target = this.users.get(input.targetUserId);
    if (!target) {
      throw new StaffDomainError('Staff account not found.', 404, 'STAFF_NOT_FOUND');
    }
    if (target.accountType !== AccountType.STAFF) {
      throw new StaffDomainError(
        'Customer accounts cannot be managed through staff lifecycle endpoints.',
        403,
        'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN'
      );
    }
    if (target.status === UserStatus.DEACTIVATED) {
      throw new StaffDomainError(
        'Permanently deactivated staff accounts cannot be reactivated.',
        409,
        'STAFF_ACCOUNT_DEACTIVATED'
      );
    }
    if (target.status === UserStatus.ACTIVE) {
      throw new StaffDomainError(
        'This staff account is already active.',
        409,
        'STAFF_ALREADY_ACTIVE'
      );
    }

    const previousStatus = target.status;
    target.status = UserStatus.ACTIVE;
    target.failedLoginAttempts = 0;
    target.lockedUntil = null;
    target.suspendedAt = null;
    target.suspendedBy = null;
    target.suspensionReason = null;
    target.updatedAt = nowIso;

    await this.recordSecurityEvent(
      'STAFF_REACTIVATED',
      input.actorUserId,
      target.id,
      input.ipAddress,
      input.userAgent,
      {
        previousStatus,
        reason: cleanReason,
      }
    );

    return {
      staff: this.toStaffMemberSummary(target, this.countActiveSessionsMemory(target.id)),
    };
  }

  public async deactivateStaffUser(input: {
    actorUserId: string;
    targetUserId: string;
    reason: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{ staff: StaffMemberSummary; sessionsRevoked: number }> {
    const cleanReason = (input.reason || '').trim();
    if (cleanReason.length < 5 || cleanReason.length > 500) {
      throw new StaffDomainError(
        'A deactivation reason (5 to 500 characters) is required.',
        400,
        'REASON_REQUIRED'
      );
    }
    if (input.actorUserId === input.targetUserId) {
      throw new StaffDomainError(
        'You cannot deactivate your own administrator account.',
        403,
        'SELF_LIFECYCLE_ACTION_FORBIDDEN'
      );
    }

    const nowIso = new Date(this.getNowMs()).toISOString();

    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        await client.query('SELECT pg_advisory_xact_lock($1)', [
          UserStore.STAFF_LIFECYCLE_ADVISORY_LOCK_ID,
        ]);

        const targetRes = await client.query<UserRow>(
          'SELECT * FROM users WHERE id = $1 FOR UPDATE',
          [input.targetUserId]
        );
        if (!targetRes.rows[0]) {
          throw new StaffDomainError('Staff account not found.', 404, 'STAFF_NOT_FOUND');
        }
        const target = mapUserRow(targetRes.rows[0]);
        if (target.accountType !== AccountType.STAFF) {
          throw new StaffDomainError(
            'Customer accounts cannot be managed through staff lifecycle endpoints.',
            403,
            'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN'
          );
        }
        if (target.status === UserStatus.DEACTIVATED) {
          throw new StaffDomainError(
            'This staff account is already deactivated.',
            409,
            'STAFF_ALREADY_DEACTIVATED'
          );
        }

        if (target.roles.includes(UserRole.SUPER_ADMIN) && target.status === UserStatus.ACTIVE) {
          const superAdmins = await client.query<{ id: string }>(
            `SELECT id FROM users
              WHERE account_type = 'STAFF'
                AND status = 'ACTIVE'
                AND 'SUPER_ADMIN' = ANY(roles)
              FOR UPDATE`
          );
          if (superAdmins.rows.length <= 1) {
            throw new StaffDomainError(
              'Cannot deactivate the last active SUPER_ADMIN account.',
              409,
              'LAST_SUPER_ADMIN_PROTECTED'
            );
          }
        }

        const updatedRes = await client.query<UserRow>(
          `UPDATE users
              SET status = 'DEACTIVATED',
                  deactivated_at = $2,
                  deactivated_by = $3,
                  deactivation_reason = $4,
                  updated_at = $2
            WHERE id = $1
            RETURNING *`,
          [target.id, nowIso, input.actorUserId, cleanReason]
        );

        const revokeRes = await client.query(
          `UPDATE user_sessions
              SET is_revoked = TRUE
            WHERE user_id = $1 AND is_revoked = FALSE`,
          [target.id]
        );
        const sessionsRevoked = revokeRes.rowCount || 0;

        await this.insertSecurityEventWithClient(
          client,
          'STAFF_DEACTIVATED',
          input.actorUserId,
          target.id,
          input.ipAddress,
          input.userAgent,
          {
            reason: cleanReason,
            sessionsRevoked,
            targetRoles: target.roles,
          }
        );

        return {
          staff: this.toStaffMemberSummary(mapUserRow(updatedRes.rows[0]), 0),
          sessionsRevoked,
        };
      });
    }

    this.ensureMemorySeeded();
    const target = this.users.get(input.targetUserId);
    if (!target) {
      throw new StaffDomainError('Staff account not found.', 404, 'STAFF_NOT_FOUND');
    }
    if (target.accountType !== AccountType.STAFF) {
      throw new StaffDomainError(
        'Customer accounts cannot be managed through staff lifecycle endpoints.',
        403,
        'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN'
      );
    }
    if (target.status === UserStatus.DEACTIVATED) {
      throw new StaffDomainError(
        'This staff account is already deactivated.',
        409,
        'STAFF_ALREADY_DEACTIVATED'
      );
    }

    if (target.roles.includes(UserRole.SUPER_ADMIN) && target.status === UserStatus.ACTIVE) {
      if (this.countActiveSuperAdminsMemory() <= 1) {
        throw new StaffDomainError(
          'Cannot deactivate the last active SUPER_ADMIN account.',
          409,
          'LAST_SUPER_ADMIN_PROTECTED'
        );
      }
    }

    target.status = UserStatus.DEACTIVATED;
    target.deactivatedAt = nowIso;
    target.deactivatedBy = input.actorUserId;
    target.deactivationReason = cleanReason;
    target.updatedAt = nowIso;

    const sessionsRevoked = this.revokeUserSessionsSyncMemory(target.id);

    await this.recordSecurityEvent(
      'STAFF_DEACTIVATED',
      input.actorUserId,
      target.id,
      input.ipAddress,
      input.userAgent,
      {
        reason: cleanReason,
        sessionsRevoked,
        targetRoles: target.roles,
      }
    );

    return {
      staff: this.toStaffMemberSummary(target, 0),
      sessionsRevoked,
    };
  }

  public async revokeStaffSessions(input: {
    actorUserId: string;
    targetUserId: string;
    excludeSessionId?: string;
    reason?: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{ sessionsRevoked: number }> {
    const cleanReason =
      typeof input.reason === 'string' && input.reason.trim().length > 0
        ? input.reason.trim().slice(0, 500)
        : null;

    const target = await this.findById(input.targetUserId);
    if (!target) {
      throw new StaffDomainError('Staff account not found.', 404, 'STAFF_NOT_FOUND');
    }
    if (target.accountType !== AccountType.STAFF) {
      throw new StaffDomainError(
        'Customer accounts cannot be managed through staff endpoints.',
        403,
        'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN'
      );
    }

    const sessionsRevoked = await this.revokeAllUserSessions(target.id, input.excludeSessionId);
    await this.recordSecurityEvent(
      'STAFF_SESSIONS_REVOKED',
      input.actorUserId,
      target.id,
      input.ipAddress,
      input.userAgent,
      {
        sessionsRevoked,
        excludedCurrentSession: Boolean(input.excludeSessionId),
        reason: cleanReason,
      }
    );

    return { sessionsRevoked };
  }

  /**
   * Sets or rotates a user's 6-digit passcode (stored exclusively as a salted scrypt hash).
   */
  public async setPasscode(
    userId: string,
    newPasscode: string,
    hadExistingPasscode: boolean,
    ipAddress?: string,
    userAgent?: string
  ): Promise<{ passcodeUpdatedAt: string }> {
    if (!CryptoService.isValidPasscode(newPasscode)) {
      throw new Error('Passcode must be exactly 6 numeric digits.');
    }

    const passcodeHash = CryptoService.hashPassword(newPasscode);
    const nowIso = new Date().toISOString();

    if (isDatabaseConfigured()) {
      const res = await query(
        `UPDATE users
            SET passcode_hash = $2,
                passcode_updated_at = $3,
                updated_at = $3
          WHERE id = $1`,
        [userId, passcodeHash, nowIso]
      );
      if (!res.rowCount) {
        throw new Error('User account not found.');
      }
    } else {
      this.ensureMemorySeeded();
      const user = this.users.get(userId);
      if (!user) {
        throw new Error('User account not found.');
      }
      user.passcodeHash = passcodeHash;
      user.passcodeUpdatedAt = nowIso;
      user.updatedAt = nowIso;
    }

    await this.recordSecurityEvent(
      hadExistingPasscode ? 'PASSCODE_CHANGED' : 'PASSCODE_SET',
      userId,
      userId,
      ipAddress,
      userAgent,
      {}
    );

    return { passcodeUpdatedAt: nowIso };
  }

  // ==========================================
  // SERIALIZATION & SANITIZATION
  // ==========================================

  public toPublicProfile(user: UserEntity, hasBiometrics?: boolean): UserProfile {
    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      country: user.country,
      countryCode: user.countryCode,
      timezone: user.timezone,
      locale: user.locale,
      accountType: user.accountType,
      status: user.status,
      roles: user.roles,
      permissions: user.permissions,
      emailVerified: Boolean(user.emailVerifiedAt),
      phoneVerified: Boolean(user.phoneVerifiedAt),
      hasPasscode: Boolean(user.passcodeHash),
      ...(hasBiometrics !== undefined ? { hasBiometrics } : {}),
      avatarUrl: user.avatarUpdatedAt
        ? `/api/auth/profile/avatar?v=${encodeURIComponent(user.avatarUpdatedAt)}`
        : null,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
    };
  }
}

export const userStore = new UserStore();
