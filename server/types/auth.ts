/**
 * Beyond Financials - Identity & Access Management Domain Types
 * 
 * Core Principles:
 * 1. Strict separation between Waitlist Lead and Registered User entities.
 * 2. Extensible Role-Based Access Control (RBAC) with granular permissions.
 * 3. International-ready user profile and locale attributes.
 * 4. Zero sensitive plain-text credentials in models or API responses.
 * 5. Strict lifecycle states (PENDING_VERIFICATION, ACTIVE, SUSPENDED, LOCKED, DEACTIVATED).
 */

export enum UserStatus {
  PENDING_VERIFICATION = 'PENDING_VERIFICATION',
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  LOCKED = 'LOCKED',
  DEACTIVATED = 'DEACTIVATED',
}

export enum AccountType {
  CUSTOMER = 'CUSTOMER',
  STAFF = 'STAFF',
}

export enum StaffInvitationStatus {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  REVOKED = 'REVOKED',
  EXPIRED = 'EXPIRED',
}

export enum UserRole {
  CUSTOMER = 'CUSTOMER',
  MERCHANT = 'MERCHANT',
  AGENT = 'AGENT',
  SUPPORT = 'SUPPORT',
  COMPLIANCE = 'COMPLIANCE',
  FINANCE = 'FINANCE',
  ADMIN = 'ADMIN',
  SUPER_ADMIN = 'SUPER_ADMIN',
}

export enum Permission {
  // User Management
  USER_READ_OWN = 'USER_READ_OWN',
  USER_UPDATE_OWN = 'USER_UPDATE_OWN',
  USER_READ_ALL = 'USER_READ_ALL',
  USER_UPDATE_ALL = 'USER_UPDATE_ALL',
  USER_SUSPEND = 'USER_SUSPEND',
  USER_DELETE = 'USER_DELETE',

  // KYC & Verification (Future milestone integration)
  KYC_SUBMIT = 'KYC_SUBMIT',
  KYC_READ_OWN = 'KYC_READ_OWN',
  KYC_READ_ALL = 'KYC_READ_ALL',
  KYC_REVIEW = 'KYC_REVIEW',

  // Transactions & Ledger (Future milestone integration)
  TRANSACTION_READ_OWN = 'TRANSACTION_READ_OWN',
  TRANSACTION_INITIATE = 'TRANSACTION_INITIATE',
  TRANSACTION_READ_ALL = 'TRANSACTION_READ_ALL',
  TRANSACTION_REVIEW = 'TRANSACTION_REVIEW',

  // Credit & Loans (Future milestone integration)
  LOAN_APPLY = 'LOAN_APPLY',
  LOAN_READ_OWN = 'LOAN_READ_OWN',
  LOAN_READ_ALL = 'LOAN_READ_ALL',
  LOAN_REVIEW = 'LOAN_REVIEW',

  // Wealth & Portfolio Management
  WEALTH_READ_OWN = 'WEALTH_READ_OWN',
  WEALTH_MANAGE_OWN = 'WEALTH_MANAGE_OWN',

  // Reporting & Analytics
  REPORT_VIEW = 'REPORT_VIEW',
  REPORT_EXPORT = 'REPORT_EXPORT',

  // System & Security Administration
  SECURITY_AUDIT_VIEW = 'SECURITY_AUDIT_VIEW',
  SYSTEM_CONFIG_MANAGE = 'SYSTEM_CONFIG_MANAGE',
  ADMIN_MANAGE = 'ADMIN_MANAGE',
}

export type SecurityEventType =
  | 'REGISTRATION_SUCCESS'
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILURE'
  | 'LOGOUT'
  | 'PASSWORD_CHANGED'
  | 'PASSWORD_RESET_REQUESTED'
  | 'PASSWORD_RESET_COMPLETED'
  | 'EMAIL_VERIFICATION_REQUESTED'
  | 'EMAIL_VERIFIED'
  | 'PHONE_VERIFIED'
  | 'ACCOUNT_LOCKED'
  | 'ACCOUNT_UNLOCKED'
  | 'SESSION_CREATED'
  | 'SESSION_REVOKED'
  | 'SESSION_EXPIRED'
  | 'PROFILE_UPDATED'
  | 'SECURITY_SETTINGS_UPDATED'
  | 'WEBAUTHN_CREDENTIAL_REGISTERED'
  | 'WEBAUTHN_CREDENTIAL_REVOKED'
  | 'WEBAUTHN_LOGIN_SUCCESS'
  | 'WEBAUTHN_LOGIN_FAILURE'
  | 'ADMIN_ACCESS_DENIED'
  | 'REAUTH_SUCCESS'
  | 'REAUTH_FAILURE'
  | 'ADMIN_BREAK_GLASS_USED'
  | 'ADMIN_BREAK_GLASS_DENIED'
  | 'STAFF_INVITATION_CREATED'
  | 'STAFF_INVITATION_RESENT'
  | 'STAFF_INVITATION_REVOKED'
  | 'STAFF_INVITATION_ACCEPTED'
  | 'STAFF_ROLES_UPDATED'
  | 'STAFF_SUSPENDED'
  | 'STAFF_REACTIVATED'
  | 'STAFF_DEACTIVATED'
  | 'STAFF_SESSIONS_REVOKED'
  | 'PASSCODE_SET'
  | 'PASSCODE_CHANGED'
  | 'PASSCODE_LOGIN_SUCCESS'
  | 'PASSCODE_LOGIN_FAILURE'
  | 'PASSCODE_UNLOCK_SUCCESS'
  | 'PASSCODE_UNLOCK_FAILURE'
  | 'TRANSACTION_AUTH_SUCCESS'
  | 'TRANSACTION_AUTH_FAILURE'
  | 'WEBAUTHN_STEP_UP_SUCCESS'
  | 'WEBAUTHN_STEP_UP_FAILURE';

/**
 * Core User Entity (Server-side model)
 */
export interface UserEntity {
  id: string; // e.g. 'usr_102839102'
  firstName: string;
  lastName: string;
  email: string; // normalized lower-case
  phone: string; // normalized E.164
  country: string; // ISO 2-letter e.g. 'NG', 'GH', 'GB', 'US'
  countryCode: string; // e.g. '+234'
  timezone: string; // e.g. 'Africa/Lagos'
  locale: string; // e.g. 'en'
  passwordHash: string; // scrypt/pbkdf2 salted hash
  passcodeHash?: string | null; // scrypt salted hash of 6-digit passcode
  passcodeUpdatedAt?: string | null;
  avatarMimeType?: string | null;
  avatarUpdatedAt?: string | null;
  accountType: AccountType;
  status: UserStatus;
  roles: UserRole[];
  permissions: Permission[];
  
  // Security & Lifecycle
  failedLoginAttempts: number;
  lockedUntil: string | null; // ISO timestamp
  emailVerifiedAt: string | null;
  phoneVerifiedAt: string | null;
  lastLoginAt: string | null;
  lastPasswordChangeAt: string | null;
  termsAcceptedAt: string;
  termsVersion: string;
  invitedBy?: string | null;
  invitedAt?: string | null;
  suspendedAt?: string | null;
  suspendedBy?: string | null;
  suspensionReason?: string | null;
  deactivatedAt?: string | null;
  deactivatedBy?: string | null;
  deactivationReason?: string | null;
  
  // Timestamps
  createdAt: string;
  updatedAt: string;
}

/**
 * Public/Client-safe User Profile (Never contains passwordHash, salts, or internal auth tokens)
 */
export interface UserProfile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  country: string;
  countryCode: string;
  timezone: string;
  locale: string;
  accountType: AccountType;
  status: UserStatus;
  roles: UserRole[];
  permissions: Permission[];
  emailVerified: boolean;
  phoneVerified: boolean;
  hasPasscode: boolean;
  hasBiometrics?: boolean;
  avatarUrl: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export type AuthTransport = 'cookie' | 'bearer';

/**
 * Authenticated Session Entity (stores SHA-256 tokenHash ONLY — never raw session token)
 */
export interface UserSession {
  id: string; // Non-secret public session identifier ('sid_...')
  userId: string;
  tokenHash: string; // SHA-256 hex digest of raw session secret
  csrfToken: string; // Per-session synchronizer CSRF token (never usable as session auth)
  authTransport: AuthTransport;
  ipAddress?: string;
  userAgent?: string;
  createdAt: string;
  lastActiveAt: string;
  lastReauthAt: string | null;
  expiresAt: string;
  absoluteExpiresAt: string;
  isRevoked: boolean;
}

export type SessionValidationFailureReason =
  | 'INVALID_SESSION'
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_DEACTIVATED'
  | 'ACCOUNT_PENDING_VERIFICATION';

export type SessionValidationResult =
  | { valid: true; user: UserEntity; session: UserSession }
  | {
      valid: false;
      reason: SessionValidationFailureReason;
      user?: UserEntity;
      session?: UserSession;
    };

export interface StaffInvitationEntity {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  assignedRoles: UserRole[];
  tokenHash: string;
  status: StaffInvitationStatus;
  invitedBy: string;
  acceptedUserId: string | null;
  acceptedAt: string | null;
  revokedBy: string | null;
  revokedAt: string | null;
  reason: string | null;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Client-safe Staff Invitation view (NEVER exposes tokenHash or raw invitation secret).
 */
export interface PublicStaffInvitation {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  assignedRoles: UserRole[];
  status: StaffInvitationStatus;
  invitedBy: string;
  acceptedUserId: string | null;
  acceptedAt: string | null;
  revokedBy: string | null;
  revokedAt: string | null;
  reason: string | null;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Client-safe Staff Directory member view (NEVER exposes passwordHash or internal tokens).
 */
export interface StaffMemberSummary {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  accountType: AccountType;
  status: UserStatus;
  roles: UserRole[];
  permissions: Permission[];
  emailVerified: boolean;
  lastLoginAt: string | null;
  invitedBy: string | null;
  invitedAt: string | null;
  suspendedAt: string | null;
  suspendedBy: string | null;
  suspensionReason: string | null;
  deactivatedAt: string | null;
  deactivatedBy: string | null;
  deactivationReason: string | null;
  activeSessionCount: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Returned strictly once on session creation / rotation so the route layer can
 * emit the secret exclusively in an HttpOnly cookie (browser) or Bearer payload (non-browser API).
 */
export interface IssuedSession {
  session: UserSession;
  rawToken: string;
}

/**
 * Public Session Info (returned to client — never contains raw cookie tokens)
 */
export interface SessionInfo {
  sessionId: string;
  expiresAt: string;
  absoluteExpiresAt?: string;
  createdAt: string;
  lastActiveAt: string;
  ipAddress?: string;
  userAgent?: string;
  isCurrent?: boolean;
  authTransport?: AuthTransport;
}

/**
 * Security Event / Audit Log Entry
 */
export interface SecurityEvent {
  id: string;
  eventType: SecurityEventType;
  actorUserId?: string | null;
  targetUserId?: string | null;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

/**
 * Password Reset Token record (internal)
 */
export interface PasswordResetRecord {
  tokenHash: string;
  userId: string;
  email: string;
  expiresAt: string;
  isUsed: boolean;
  createdAt: string;
}

/**
 * Email Verification Token record (internal)
 */
export interface EmailVerificationRecord {
  tokenHash: string;
  userId: string;
  email: string;
  expiresAt: string;
  isUsed: boolean;
  createdAt: string;
}
