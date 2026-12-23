/**
 * Beyond Financials - Staff Management & Governance View Model
 *
 * Pure, deterministic helpers for:
 * - 5-minute step-up re-authentication window tracking (matching P0-F3A server cap)
 * - Staff RBAC capability resolution (SUPER_ADMIN manage vs ADMIN read-only)
 * - Lifecycle action guards (self-protection, permanent deactivation, last SUPER_ADMIN invariant)
 * - Invitation creation & acceptance validation
 * - Staff directory & invitation filtering and human-readable formatting
 */

import {
  AccountType,
  Permission,
  PublicStaffInvitation,
  StaffInvitationStatus,
  StaffMemberSummary,
  UserProfile,
  UserRole,
  UserStatus,
} from '../types/auth';

export const STAFF_STEP_UP_WINDOW_MS = 5 * 60 * 1000;

export const ASSIGNABLE_STAFF_ROLE_OPTIONS: readonly UserRole[] = [
  UserRole.SUPPORT,
  UserRole.COMPLIANCE,
  UserRole.FINANCE,
  UserRole.ADMIN,
] as const;

export const ALL_STAFF_ROLE_FILTERS: readonly UserRole[] = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.COMPLIANCE,
  UserRole.FINANCE,
  UserRole.SUPPORT,
] as const;

export interface StepUpWindowStatus {
  isFresh: boolean;
  remainingMs: number;
  remainingFormatted: string;
  expiresAtIso: string | null;
}

export interface StaffWorkspaceCapabilities {
  canViewStaff: boolean;
  canManageStaff: boolean;
  isReadOnlyAdmin: boolean;
  isSuperAdmin: boolean;
}

export interface StaffLifecycleActionState {
  canEditRoles: boolean;
  editRolesDisabledReason?: string;
  canSuspend: boolean;
  suspendDisabledReason?: string;
  canReactivate: boolean;
  reactivateDisabledReason?: string;
  canDeactivate: boolean;
  deactivateDisabledReason?: string;
  canRevokeSessions: boolean;
  revokeSessionsDisabledReason?: string;
}

/**
 * Evaluates whether the caller's session has a valid, unexpired step-up confirmation
 * within the strict 5-minute window. Mirrors server rejection of missing, malformed,
 * future-dated, or expired timestamps.
 */
export function computeStepUpStatus(
  lastReauthAt: string | null | undefined,
  nowMs: number = Date.now(),
  windowMs: number = STAFF_STEP_UP_WINDOW_MS
): StepUpWindowStatus {
  const effectiveWindowMs = Math.min(Math.max(windowMs, 60_000), STAFF_STEP_UP_WINDOW_MS);
  if (typeof lastReauthAt !== 'string' || !lastReauthAt.trim()) {
    return {
      isFresh: false,
      remainingMs: 0,
      remainingFormatted: '00:00',
      expiresAtIso: null,
    };
  }

  const reauthMs = Date.parse(lastReauthAt);
  if (!Number.isFinite(reauthMs) || reauthMs > nowMs) {
    return {
      isFresh: false,
      remainingMs: 0,
      remainingFormatted: '00:00',
      expiresAtIso: null,
    };
  }

  const elapsedMs = nowMs - reauthMs;
  const remainingMs = Math.max(0, effectiveWindowMs - elapsedMs);
  const isFresh = elapsedMs >= 0 && elapsedMs <= effectiveWindowMs && remainingMs > 0;

  return {
    isFresh,
    remainingMs,
    remainingFormatted: formatCountdownMs(remainingMs),
    expiresAtIso: isFresh ? new Date(reauthMs + effectiveWindowMs).toISOString() : null,
  };
}

export function formatCountdownMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Mirrors server/routes/adminStaff.ts authorization rules:
 * - Active STAFF SUPER_ADMIN with ADMIN_MANAGE can view & manage staff.
 * - Active STAFF ADMIN can view staff directory/invitations in read-only mode.
 * - ADMIN_API_KEY break-glass is NEVER permitted for staff management.
 */
export function resolveStaffWorkspaceCapabilities(
  user: Pick<UserProfile, 'roles' | 'permissions' | 'status' | 'accountType'> | null | undefined
): StaffWorkspaceCapabilities {
  if (!user || user.status !== UserStatus.ACTIVE) {
    return {
      canViewStaff: false,
      canManageStaff: false,
      isReadOnlyAdmin: false,
      isSuperAdmin: false,
    };
  }

  // If accountType is present, strictly require STAFF; if omitted on legacy snapshots, rely on staff role
  if (user.accountType && user.accountType !== AccountType.STAFF) {
    return {
      canViewStaff: false,
      canManageStaff: false,
      isReadOnlyAdmin: false,
      isSuperAdmin: false,
    };
  }

  const roles = new Set<UserRole>(user.roles || []);
  const permissions = new Set<Permission>(user.permissions || []);

  const isSuperAdmin = roles.has(UserRole.SUPER_ADMIN);
  const isAdmin = roles.has(UserRole.ADMIN);

  const canManageStaff = isSuperAdmin && permissions.has(Permission.ADMIN_MANAGE);
  const canViewStaff = isSuperAdmin || (isAdmin && permissions.has(Permission.USER_READ_ALL));

  return {
    canViewStaff,
    canManageStaff,
    isReadOnlyAdmin: canViewStaff && !canManageStaff,
    isSuperAdmin,
  };
}

export function formatStaffRoleLabel(role: UserRole): string {
  switch (role) {
    case UserRole.SUPER_ADMIN:
      return 'Super Admin';
    case UserRole.ADMIN:
      return 'Administrator';
    case UserRole.COMPLIANCE:
      return 'Compliance';
    case UserRole.FINANCE:
      return 'Finance';
    case UserRole.SUPPORT:
      return 'Support';
    case UserRole.CUSTOMER:
      return 'Customer';
    case UserRole.MERCHANT:
      return 'Merchant';
    case UserRole.AGENT:
      return 'Agent';
    default:
      return role;
  }
}

export function getStaffRoleDescription(role: UserRole): string {
  switch (role) {
    case UserRole.SUPER_ADMIN:
      return 'Full platform governance, staff administration, and system configuration. Cannot be assigned via invitations.';
    case UserRole.ADMIN:
      return 'Operational administration across KYC, treasury, credit, leads, security audit, and read-only staff visibility.';
    case UserRole.COMPLIANCE:
      return 'CBN-aligned KYC dossier verification, wealth pre-access compliance review, and security audit visibility.';
    case UserRole.FINANCE:
      return 'General ledger oversight, bank payout settlement, utility bill reconciliation, and credit underwriting.';
    case UserRole.SUPPORT:
      return 'Customer support operations with read-only customer and KYC visibility.';
    default:
      return 'Standard account role.';
  }
}

export function formatPermissionLabel(permission: Permission): string {
  return permission
    .toLowerCase()
    .split('_')
    .map((part) => (part === 'kyc' ? 'KYC' : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(' ');
}

export function getStaffStatusMeta(status: UserStatus): {
  label: string;
  textClass: string;
} {
  switch (status) {
    case UserStatus.ACTIVE:
      return {
        label: 'Active',
        textClass: 'text-emerald-700 dark:text-emerald-400',
      };
    case UserStatus.SUSPENDED:
      return {
        label: 'Suspended',
        textClass: 'text-amber-700 dark:text-amber-400',
      };
    case UserStatus.DEACTIVATED:
      return {
        label: 'Deactivated',
        textClass: 'text-rose-700 dark:text-rose-400',
      };
    case UserStatus.LOCKED:
      return {
        label: 'Locked',
        textClass: 'text-rose-700 dark:text-rose-400',
      };
    case UserStatus.PENDING_VERIFICATION:
      return {
        label: 'Pending Verification',
        textClass: 'text-slate-600 dark:text-slate-400',
      };
    default:
      return {
        label: status,
        textClass: 'text-slate-600 dark:text-slate-400',
      };
  }
}

export function getInvitationStatusMeta(status: StaffInvitationStatus): {
  label: string;
  textClass: string;
} {
  switch (status) {
    case StaffInvitationStatus.PENDING:
      return {
        label: 'Pending Acceptance',
        textClass: 'text-amber-700 dark:text-amber-400',
      };
    case StaffInvitationStatus.ACCEPTED:
      return {
        label: 'Accepted',
        textClass: 'text-emerald-700 dark:text-emerald-400',
      };
    case StaffInvitationStatus.REVOKED:
      return {
        label: 'Revoked',
        textClass: 'text-rose-700 dark:text-rose-400',
      };
    case StaffInvitationStatus.EXPIRED:
      return {
        label: 'Expired',
        textClass: 'text-slate-500 dark:text-slate-400',
      };
    default:
      return {
        label: status,
        textClass: 'text-slate-600 dark:text-slate-400',
      };
  }
}

/**
 * Computes permitted lifecycle controls for a selected staff member, mirroring
 * backend self-protection, permanent deactivation, and last-SUPER_ADMIN invariants.
 */
export function getAvailableLifecycleActions(
  member: StaffMemberSummary,
  actorUserId: string | null | undefined,
  activeSuperAdminCount: number,
  canManageStaff: boolean
): StaffLifecycleActionState {
  if (!canManageStaff) {
    const readOnlyMsg = 'Requires active Super Admin role.';
    return {
      canEditRoles: false,
      editRolesDisabledReason: readOnlyMsg,
      canSuspend: false,
      suspendDisabledReason: readOnlyMsg,
      canReactivate: false,
      reactivateDisabledReason: readOnlyMsg,
      canDeactivate: false,
      deactivateDisabledReason: readOnlyMsg,
      canRevokeSessions: false,
      revokeSessionsDisabledReason: readOnlyMsg,
    };
  }

  const isSelf = Boolean(actorUserId && member.id === actorUserId);
  const isTargetSuperAdmin = member.roles.includes(UserRole.SUPER_ADMIN);
  const isLastActiveSuperAdmin =
    isTargetSuperAdmin && member.status === UserStatus.ACTIVE && activeSuperAdminCount <= 1;

  let canEditRoles = true;
  let editRolesDisabledReason: string | undefined;
  if (member.status === UserStatus.DEACTIVATED) {
    canEditRoles = false;
    editRolesDisabledReason = 'Deactivated accounts cannot have roles modified.';
  } else if (isSelf && isTargetSuperAdmin) {
    canEditRoles = false;
    editRolesDisabledReason = 'You cannot demote your own Super Admin account.';
  } else if (isLastActiveSuperAdmin) {
    canEditRoles = false;
    editRolesDisabledReason = 'Cannot modify roles of the last active Super Admin.';
  } else if (isTargetSuperAdmin) {
    canEditRoles = false;
    editRolesDisabledReason = 'Super Admin governance roles cannot be altered via ordinary role updates.';
  }

  let canSuspend = member.status === UserStatus.ACTIVE;
  let suspendDisabledReason: string | undefined;
  if (member.status !== UserStatus.ACTIVE) {
    suspendDisabledReason = 'Only active staff accounts can be suspended.';
  } else if (isSelf) {
    canSuspend = false;
    suspendDisabledReason = 'You cannot suspend your own account.';
  } else if (isLastActiveSuperAdmin) {
    canSuspend = false;
    suspendDisabledReason = 'The last active Super Admin cannot be suspended.';
  }

  const canReactivate = member.status === UserStatus.SUSPENDED;
  const reactivateDisabledReason =
    member.status === UserStatus.DEACTIVATED
      ? 'Permanently deactivated staff accounts cannot be reactivated.'
      : member.status !== UserStatus.SUSPENDED
        ? 'Only suspended staff accounts can be reactivated.'
        : undefined;

  let canDeactivate = member.status !== UserStatus.DEACTIVATED;
  let deactivateDisabledReason: string | undefined;
  if (member.status === UserStatus.DEACTIVATED) {
    deactivateDisabledReason = 'This staff account is already permanently deactivated.';
  } else if (isSelf) {
    canDeactivate = false;
    deactivateDisabledReason = 'You cannot deactivate your own account.';
  } else if (isLastActiveSuperAdmin) {
    canDeactivate = false;
    deactivateDisabledReason = 'The last active Super Admin cannot be deactivated.';
  }

  const canRevokeSessions = member.activeSessionCount > 0;
  const revokeSessionsDisabledReason =
    member.activeSessionCount === 0 ? 'No active sessions to revoke.' : undefined;

  return {
    canEditRoles,
    editRolesDisabledReason,
    canSuspend,
    suspendDisabledReason,
    canReactivate,
    reactivateDisabledReason,
    canDeactivate,
    deactivateDisabledReason,
    canRevokeSessions,
    revokeSessionsDisabledReason,
  };
}

export function filterStaffMembers(
  staff: StaffMemberSummary[],
  filters: {
    query: string;
    role: UserRole | 'ALL';
    status: UserStatus | 'ALL';
  }
): StaffMemberSummary[] {
  const q = filters.query.trim().toLowerCase();
  return staff.filter((member) => {
    if (filters.status !== 'ALL' && member.status !== filters.status) return false;
    if (filters.role !== 'ALL' && !member.roles.includes(filters.role)) return false;
    if (q) {
      const hay = `${member.firstName} ${member.lastName} ${member.email} ${member.id} ${member.roles.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filterStaffInvitations(
  invitations: PublicStaffInvitation[],
  status: StaffInvitationStatus | 'ALL'
): PublicStaffInvitation[] {
  if (status === 'ALL') return invitations;
  return invitations.filter((inv) => inv.status === status);
}

export function validateInviteDraft(draft: {
  firstName: string;
  lastName: string;
  email: string;
  roles: UserRole[];
  expiresInHours: number;
}): string | null {
  if (draft.firstName.trim().length < 2) {
    return 'First name must be at least 2 characters.';
  }
  if (draft.lastName.trim().length < 2) {
    return 'Last name must be at least 2 characters.';
  }
  const email = draft.email.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return 'Please enter a valid work email address.';
  }
  if (!draft.roles || draft.roles.length === 0) {
    return 'Select at least one assignable staff role.';
  }
  if (draft.roles.some((r) => !ASSIGNABLE_STAFF_ROLE_OPTIONS.includes(r))) {
    return 'Only SUPPORT, COMPLIANCE, FINANCE, or ADMIN roles can be assigned via staff invitations.';
  }
  if (!Number.isFinite(draft.expiresInHours) || draft.expiresInHours < 1 || draft.expiresInHours > 168) {
    return 'Invitation expiry must be between 1 and 168 hours.';
  }
  return null;
}

export interface PasswordRequirementCheck {
  id: string;
  label: string;
  met: boolean;
}

export function evaluateStaffPasswordRequirements(password: string): PasswordRequirementCheck[] {
  return [
    { id: 'length', label: 'At least 10 characters', met: password.length >= 10 },
    { id: 'upper', label: 'One uppercase letter', met: /[A-Z]/.test(password) },
    { id: 'lower', label: 'One lowercase letter', met: /[a-z]/.test(password) },
    { id: 'number', label: 'One number', met: /\d/.test(password) },
    { id: 'special', label: 'One special character', met: /[^A-Za-z0-9]/.test(password) },
  ];
}

export function validateStaffInviteAcceptance(draft: {
  token: string;
  password: string;
  confirmPassword: string;
}): string | null {
  if (!draft.token.trim()) {
    return 'A valid staff invitation token is required.';
  }
  const checks = evaluateStaffPasswordRequirements(draft.password);
  const failed = checks.find((c) => !c.met);
  if (failed) {
    return `Password requirement not met: ${failed.label}.`;
  }
  if (draft.password !== draft.confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}
