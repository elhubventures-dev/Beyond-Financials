/**
 * Beyond Financials - Role-Based Access Control (RBAC) & Permission Service
 * 
 * Centralizes role hierarchies, permission mapping, and authorization checks.
 */

import { AccountType, UserRole, Permission, UserEntity, UserProfile } from '../types/auth';

/**
 * Canonical role partitions enforcing strict separation between staff accounts
 * and customer-facing accounts.
 */
export const STAFF_ROLES: readonly UserRole[] = [
  UserRole.SUPPORT,
  UserRole.COMPLIANCE,
  UserRole.FINANCE,
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
];

/**
 * Staff roles permitted in invitations and ordinary staff role assignment mutations.
 * SUPER_ADMIN is strictly excluded from ordinary staff role assignment.
 */
export const ASSIGNABLE_STAFF_ROLES: readonly UserRole[] = [
  UserRole.SUPPORT,
  UserRole.COMPLIANCE,
  UserRole.FINANCE,
  UserRole.ADMIN,
];

export const CUSTOMER_ROLES: readonly UserRole[] = [
  UserRole.CUSTOMER,
  UserRole.MERCHANT,
  UserRole.AGENT,
];

const STAFF_ROLE_SET = new Set<UserRole>(STAFF_ROLES);
const ASSIGNABLE_STAFF_ROLE_SET = new Set<UserRole>(ASSIGNABLE_STAFF_ROLES);
const CUSTOMER_ROLE_SET = new Set<UserRole>(CUSTOMER_ROLES);

/**
 * Standard Role-to-Permissions Mapping
 */
export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  [UserRole.CUSTOMER]: [
    Permission.USER_READ_OWN,
    Permission.USER_UPDATE_OWN,
    Permission.KYC_SUBMIT,
    Permission.KYC_READ_OWN,
    Permission.TRANSACTION_READ_OWN,
    Permission.TRANSACTION_INITIATE,
    Permission.LOAN_APPLY,
    Permission.LOAN_READ_OWN,
    Permission.WEALTH_READ_OWN,
    Permission.WEALTH_MANAGE_OWN,
  ],
  [UserRole.MERCHANT]: [
    Permission.USER_READ_OWN,
    Permission.USER_UPDATE_OWN,
    Permission.KYC_SUBMIT,
    Permission.KYC_READ_OWN,
    Permission.TRANSACTION_READ_OWN,
    Permission.TRANSACTION_INITIATE,
    Permission.REPORT_VIEW,
  ],
  [UserRole.AGENT]: [
    Permission.USER_READ_OWN,
    Permission.USER_UPDATE_OWN,
    Permission.KYC_SUBMIT,
    Permission.KYC_READ_OWN,
    Permission.TRANSACTION_READ_OWN,
    Permission.TRANSACTION_INITIATE,
    Permission.REPORT_VIEW,
  ],
  [UserRole.SUPPORT]: [
    Permission.USER_READ_OWN,
    Permission.USER_READ_ALL,
    Permission.KYC_READ_ALL,
    Permission.TRANSACTION_READ_ALL,
    Permission.LOAN_READ_ALL,
  ],
  [UserRole.COMPLIANCE]: [
    Permission.USER_READ_ALL,
    Permission.USER_SUSPEND,
    Permission.KYC_READ_ALL,
    Permission.KYC_REVIEW,
    Permission.TRANSACTION_READ_ALL,
    Permission.REPORT_VIEW,
    Permission.REPORT_EXPORT,
    Permission.SECURITY_AUDIT_VIEW,
  ],
  [UserRole.FINANCE]: [
    Permission.USER_READ_ALL,
    Permission.TRANSACTION_READ_ALL,
    Permission.TRANSACTION_REVIEW,
    Permission.LOAN_READ_ALL,
    Permission.LOAN_REVIEW,
    Permission.REPORT_VIEW,
    Permission.REPORT_EXPORT,
  ],
  [UserRole.ADMIN]: [
    Permission.USER_READ_ALL,
    Permission.USER_UPDATE_ALL,
    Permission.USER_SUSPEND,
    Permission.KYC_READ_ALL,
    Permission.KYC_REVIEW,
    Permission.TRANSACTION_READ_ALL,
    Permission.TRANSACTION_REVIEW,
    Permission.LOAN_READ_ALL,
    Permission.LOAN_REVIEW,
    Permission.REPORT_VIEW,
    Permission.REPORT_EXPORT,
    Permission.SECURITY_AUDIT_VIEW,
  ],
  [UserRole.SUPER_ADMIN]: Object.values(Permission),
};

export class RbacService {
  /**
   * Resolves full list of deduplicated permissions for a list of roles.
   */
  public static getPermissionsForRoles(roles: UserRole[]): Permission[] {
    const permSet = new Set<Permission>();
    for (const role of roles) {
      const perms = ROLE_PERMISSIONS[role] || [];
      for (const p of perms) {
        permSet.add(p);
      }
    }
    return Array.from(permSet);
  }

  public static isStaffRole(role: UserRole): boolean {
    return STAFF_ROLE_SET.has(role);
  }

  public static isAssignableStaffRole(role: UserRole): boolean {
    return ASSIGNABLE_STAFF_ROLE_SET.has(role);
  }

  public static isCustomerRole(role: UserRole): boolean {
    return CUSTOMER_ROLE_SET.has(role);
  }

  public static hasAnyStaffRole(roles: readonly UserRole[] | undefined): boolean {
    if (!roles || roles.length === 0) return false;
    return roles.some((role) => STAFF_ROLE_SET.has(role));
  }

  /**
   * Enforces strict account-type-to-role separation for newly created accounts:
   * - STAFF accounts may ONLY receive staff roles (never CUSTOMER, MERCHANT, or AGENT).
   * - CUSTOMER accounts may ONLY receive customer roles (never staff roles).
   */
  public static assertValidRolesForAccountType(
    accountType: AccountType,
    roles: readonly UserRole[]
  ): UserRole[] {
    if (!Array.isArray(roles) || roles.length === 0) {
      throw new Error('At least one valid role is required.');
    }

    const deduped = Array.from(new Set(roles));
    if (accountType === AccountType.STAFF) {
      const disallowed = deduped.filter((role) => !STAFF_ROLE_SET.has(role));
      if (disallowed.length > 0) {
        throw new Error(
          `Staff accounts cannot be assigned non-staff roles: ${disallowed.join(', ')}.`
        );
      }
      return deduped;
    }

    const disallowed = deduped.filter((role) => !CUSTOMER_ROLE_SET.has(role));
    if (disallowed.length > 0) {
      throw new Error(
        `Customer accounts cannot be assigned staff roles: ${disallowed.join(', ')}.`
      );
    }
    return deduped;
  }

  /**
   * Validates roles for ordinary staff invitations or staff role mutations.
   * Explicitly forbids SUPER_ADMIN and all customer roles (CUSTOMER, MERCHANT, AGENT).
   */
  public static assertAssignableStaffRoles(roles: readonly unknown[]): UserRole[] {
    if (!Array.isArray(roles) || roles.length === 0) {
      throw new Error('At least one assignable staff role is required.');
    }

    const normalized: UserRole[] = [];
    for (const raw of roles) {
      if (typeof raw !== 'string') {
        throw new Error('Invalid staff role specified.');
      }
      const upper = raw.trim().toUpperCase() as UserRole;
      if (upper === UserRole.SUPER_ADMIN) {
        throw new Error('SUPER_ADMIN_ROLE_RESTRICTED');
      }
      if (!ASSIGNABLE_STAFF_ROLE_SET.has(upper)) {
        throw new Error(
          `Disallowed staff role '${raw}'. Permitted roles: ${ASSIGNABLE_STAFF_ROLES.join(', ')}.`
        );
      }
      if (!normalized.includes(upper)) {
        normalized.push(upper);
      }
    }

    return normalized;
  }

  /**
   * Checks if user has a specific permission.
   */
  public static hasPermission(user: UserEntity | UserProfile, permission: Permission): boolean {
    if (!user || !user.permissions) return false;
    return user.permissions.includes(permission);
  }

  /**
   * Checks if user has a specific role.
   */
  public static hasRole(user: UserEntity | UserProfile, role: UserRole): boolean {
    if (!user || !user.roles) return false;
    return user.roles.includes(role);
  }

  /**
   * Checks if user is a STAFF account.
   */
  public static isStaffAccount(user: UserEntity | UserProfile): boolean {
    return Boolean(user && user.accountType === AccountType.STAFF);
  }

  /**
   * Checks if user is an administrator (ADMIN or SUPER_ADMIN).
   */
  public static isAdmin(user: UserEntity | UserProfile): boolean {
    return this.hasRole(user, UserRole.ADMIN) || this.hasRole(user, UserRole.SUPER_ADMIN);
  }

  /**
   * Checks if user is a SUPER_ADMIN with STAFF accountType.
   */
  public static isSuperAdmin(user: UserEntity | UserProfile): boolean {
    return this.isStaffAccount(user) && this.hasRole(user, UserRole.SUPER_ADMIN);
  }
}
