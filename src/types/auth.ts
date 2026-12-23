/**
 * Beyond Financials - Client-Side Authentication Types
 */

export enum UserStatus {
  PENDING_VERIFICATION = 'PENDING_VERIFICATION',
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  LOCKED = 'LOCKED',
  DEACTIVATED = 'DEACTIVATED',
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
  USER_READ_OWN = 'USER_READ_OWN',
  USER_UPDATE_OWN = 'USER_UPDATE_OWN',
  USER_READ_ALL = 'USER_READ_ALL',
  USER_UPDATE_ALL = 'USER_UPDATE_ALL',
  USER_SUSPEND = 'USER_SUSPEND',
  USER_DELETE = 'USER_DELETE',
  KYC_SUBMIT = 'KYC_SUBMIT',
  KYC_READ_OWN = 'KYC_READ_OWN',
  KYC_READ_ALL = 'KYC_READ_ALL',
  KYC_REVIEW = 'KYC_REVIEW',
  TRANSACTION_READ_OWN = 'TRANSACTION_READ_OWN',
  TRANSACTION_INITIATE = 'TRANSACTION_INITIATE',
  TRANSACTION_READ_ALL = 'TRANSACTION_READ_ALL',
  TRANSACTION_REVIEW = 'TRANSACTION_REVIEW',
  LOAN_APPLY = 'LOAN_APPLY',
  LOAN_READ_OWN = 'LOAN_READ_OWN',
  LOAN_READ_ALL = 'LOAN_READ_ALL',
  LOAN_REVIEW = 'LOAN_REVIEW',
  WEALTH_READ_OWN = 'WEALTH_READ_OWN',
  WEALTH_MANAGE_OWN = 'WEALTH_MANAGE_OWN',
  REPORT_VIEW = 'REPORT_VIEW',
  REPORT_EXPORT = 'REPORT_EXPORT',
  SECURITY_AUDIT_VIEW = 'SECURITY_AUDIT_VIEW',
  SYSTEM_CONFIG_MANAGE = 'SYSTEM_CONFIG_MANAGE',
  ADMIN_MANAGE = 'ADMIN_MANAGE',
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
  accountType?: AccountType;
  status: UserStatus;
  roles: UserRole[];
  permissions: Permission[];
  emailVerified: boolean;
  phoneVerified: boolean;
  hasPasscode?: boolean;
  hasBiometrics?: boolean;
  avatarUrl?: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface SessionInfo {
  sessionId: string;
  expiresAt: string;
  absoluteExpiresAt?: string;
  createdAt: string;
  lastActiveAt: string;
  lastReauthAt?: string | null;
  authTransport?: 'cookie' | 'bearer';
  ipAddress?: string;
  userAgent?: string;
  isCurrent?: boolean;
}

export interface SecurityEvent {
  id: string;
  eventType: string;
  actorUserId?: string | null;
  targetUserId?: string | null;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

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

export interface StaffDirectorySummary {
  total: number;
  active: number;
  suspended: number;
  deactivated: number;
  superAdmins: number;
  pendingInvitations: number;
}

export interface StaffUserDetail {
  staff: StaffMemberSummary;
  sessions: SessionInfo[];
  recentEvents: SecurityEvent[];
}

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

export interface StaffRoleDefinition {
  role: UserRole;
  assignable: boolean;
  permissions: Permission[];
  restrictionNote?: string;
}

export interface StaffInvitationPreview {
  firstName: string;
  lastName: string;
  maskedEmail: string;
  assignedRoles: UserRole[];
  expiresAt: string;
}

export interface ReauthSessionResult {
  reauthenticatedAt: string;
  validUntil: string;
  windowSeconds: number;
}

export interface AuthState {
  user: UserProfile | null;
  session: SessionInfo | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  error: string | null;
}
