import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AccountType,
  Permission,
  StaffMemberSummary,
  UserRole,
  UserStatus,
} from '../types/auth';
import {
  STAFF_STEP_UP_WINDOW_MS,
  computeStepUpStatus,
  evaluateStaffPasswordRequirements,
  filterStaffMembers,
  getAvailableLifecycleActions,
  resolveStaffWorkspaceCapabilities,
  validateInviteDraft,
  validateStaffInviteAcceptance,
} from './staffManagementViewModel';
import { RouterProvider } from '../router/Router';
import { ThemeProvider } from '../providers/ThemeProvider';
import { AuthProvider } from '../providers/AuthProvider';
import { AdminStaffPage } from '../pages/admin/AdminStaffPage';
import { StaffInviteAcceptPage } from '../pages/auth/StaffInviteAcceptPage';
import { StepUpReauthModal } from '../components/admin/staff/StepUpReauthModal';
import { InviteStaffModal } from '../components/admin/staff/InviteStaffModal';

function makeStaffMember(overrides: Partial<StaffMemberSummary> = {}): StaffMemberSummary {
  return {
    id: 'usr_staff_1',
    firstName: 'Chinedu',
    lastName: 'Okafor',
    email: 'chinedu@beyondfinancials.ng',
    phone: '+2348011111111',
    accountType: AccountType.STAFF,
    status: UserStatus.ACTIVE,
    roles: [UserRole.SUPPORT],
    permissions: [Permission.USER_READ_ALL],
    emailVerified: true,
    lastLoginAt: '2026-12-22T10:00:00.000Z',
    invitedBy: 'usr_sa_1',
    invitedAt: '2026-12-20T10:00:00.000Z',
    suspendedAt: null,
    suspendedBy: null,
    suspensionReason: null,
    deactivatedAt: null,
    deactivatedBy: null,
    deactivationReason: null,
    activeSessionCount: 2,
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-22T10:00:00.000Z',
    ...overrides,
  };
}

test('computeStepUpStatus enforces strict 5-minute window and rejects missing, malformed, future, and expired timestamps', () => {
  assert.equal(STAFF_STEP_UP_WINDOW_MS, 300_000);
  const now = Date.parse('2026-12-22T12:05:00.000Z');

  // Inside 5-minute window (2 minutes elapsed -> 3 minutes remaining)
  const fresh = computeStepUpStatus('2026-12-22T12:03:00.000Z', now);
  assert.equal(fresh.isFresh, true);
  assert.equal(fresh.remainingMs, 180_000);
  assert.equal(fresh.remainingFormatted, '03:00');
  assert.equal(fresh.expiresAtIso, '2026-12-22T12:08:00.000Z');

  // Exact expiration at 5m + 1ms
  const expired = computeStepUpStatus(new Date(now - 300_001).toISOString(), now);
  assert.equal(expired.isFresh, false);
  assert.equal(expired.remainingMs, 0);
  assert.equal(expired.remainingFormatted, '00:00');

  // Passing a larger windowMs parameter must never extend beyond 5 minutes
  const capped = computeStepUpStatus(new Date(now - 300_001).toISOString(), now, 10 * 60 * 1000);
  assert.equal(capped.isFresh, false);

  // Missing, malformed, or future timestamps must all evaluate as not fresh
  for (const bad of [null, undefined, '', 'not-a-date', new Date(now + 10_000).toISOString()]) {
    const res = computeStepUpStatus(bad, now);
    assert.equal(res.isFresh, false, `Expected ${JSON.stringify(bad)} to be rejected`);
  }
});

test('resolveStaffWorkspaceCapabilities separates SUPER_ADMIN management, ADMIN read-only, and denied accounts', () => {
  const superAdmin = resolveStaffWorkspaceCapabilities({
    status: UserStatus.ACTIVE,
    accountType: AccountType.STAFF,
    roles: [UserRole.SUPER_ADMIN],
    permissions: [Permission.ADMIN_MANAGE, Permission.USER_READ_ALL],
  });
  assert.equal(superAdmin.canViewStaff, true);
  assert.equal(superAdmin.canManageStaff, true);
  assert.equal(superAdmin.isReadOnlyAdmin, false);

  const readOnlyAdmin = resolveStaffWorkspaceCapabilities({
    status: UserStatus.ACTIVE,
    accountType: AccountType.STAFF,
    roles: [UserRole.ADMIN],
    permissions: [Permission.USER_READ_ALL],
  });
  assert.equal(readOnlyAdmin.canViewStaff, true);
  assert.equal(readOnlyAdmin.canManageStaff, false);
  assert.equal(readOnlyAdmin.isReadOnlyAdmin, true);

  // Customer, Compliance, Finance, Suspended SUPER_ADMIN, or unauthenticated denied
  for (const denied of [
    null,
    {
      status: UserStatus.ACTIVE,
      accountType: AccountType.CUSTOMER,
      roles: [UserRole.CUSTOMER],
      permissions: [],
    },
    {
      status: UserStatus.ACTIVE,
      accountType: AccountType.STAFF,
      roles: [UserRole.COMPLIANCE],
      permissions: [Permission.KYC_REVIEW],
    },
    {
      status: UserStatus.SUSPENDED,
      accountType: AccountType.STAFF,
      roles: [UserRole.SUPER_ADMIN],
      permissions: [Permission.ADMIN_MANAGE],
    },
  ]) {
    const cap = resolveStaffWorkspaceCapabilities(denied);
    assert.equal(cap.canViewStaff, false);
    assert.equal(cap.canManageStaff, false);
  }
});

test('getAvailableLifecycleActions enforces self-protection, last SUPER_ADMIN invariant, and permanent deactivation rules', () => {
  // Active ordinary staff managed by SUPER_ADMIN
  const supportStaff = makeStaffMember({ id: 'usr_support_1', roles: [UserRole.SUPPORT] });
  const normalActions = getAvailableLifecycleActions(supportStaff, 'usr_sa_1', 2, true);
  assert.equal(normalActions.canEditRoles, true);
  assert.equal(normalActions.canSuspend, true);
  assert.equal(normalActions.canReactivate, false);
  assert.equal(normalActions.canDeactivate, true);
  assert.equal(normalActions.canRevokeSessions, true);

  // Last active SUPER_ADMIN cannot be demoted, suspended, or deactivated
  const lastSa = makeStaffMember({ id: 'usr_sa_2', roles: [UserRole.SUPER_ADMIN] });
  const lastSaActions = getAvailableLifecycleActions(lastSa, 'usr_sa_1', 1, true);
  assert.equal(lastSaActions.canEditRoles, false);
  assert.equal(lastSaActions.canSuspend, false);
  assert.equal(lastSaActions.canDeactivate, false);

  // Self-protection blocks suspending or deactivating own account
  const selfActions = getAvailableLifecycleActions(lastSa, 'usr_sa_2', 2, true);
  assert.equal(selfActions.canSuspend, false);
  assert.equal(selfActions.canDeactivate, false);

  // Suspended staff can be reactivated; permanently deactivated staff cannot
  const suspended = makeStaffMember({ status: UserStatus.SUSPENDED });
  const suspendedActions = getAvailableLifecycleActions(suspended, 'usr_sa_1', 2, true);
  assert.equal(suspendedActions.canReactivate, true);
  assert.equal(suspendedActions.canSuspend, false);

  const deactivated = makeStaffMember({ status: UserStatus.DEACTIVATED, activeSessionCount: 0 });
  const deactivatedActions = getAvailableLifecycleActions(deactivated, 'usr_sa_1', 2, true);
  assert.equal(deactivatedActions.canEditRoles, false);
  assert.equal(deactivatedActions.canReactivate, false);
  assert.equal(deactivatedActions.canDeactivate, false);
  assert.equal(deactivatedActions.canRevokeSessions, false);

  // Read-only ADMIN has all mutation actions disabled
  const readOnlyActions = getAvailableLifecycleActions(supportStaff, 'usr_admin_1', 2, false);
  assert.equal(readOnlyActions.canEditRoles, false);
  assert.equal(readOnlyActions.canSuspend, false);
  assert.equal(readOnlyActions.canDeactivate, false);
});

test('validateInviteDraft, filterStaffMembers, and validateStaffInviteAcceptance enforce staff governance inputs', () => {
  // Valid invite draft
  assert.equal(
    validateInviteDraft({
      firstName: 'Ngozi',
      lastName: 'Eze',
      email: 'ngozi.eze@beyondfinancials.ng',
      roles: [UserRole.COMPLIANCE],
      expiresInHours: 48,
    }),
    null
  );

  // SUPER_ADMIN cannot be assigned via invitation
  assert.match(
    validateInviteDraft({
      firstName: 'Ngozi',
      lastName: 'Eze',
      email: 'ngozi.eze@beyondfinancials.ng',
      roles: [UserRole.SUPER_ADMIN],
      expiresInHours: 48,
    }) || '',
    /Only SUPPORT, COMPLIANCE, FINANCE, or ADMIN/
  );

  // Filtering staff directory by role, status, and search query
  const list = [
    makeStaffMember({ id: '1', firstName: 'Ada', email: 'ada@beyondfinancials.ng', roles: [UserRole.COMPLIANCE], status: UserStatus.ACTIVE }),
    makeStaffMember({ id: '2', firstName: 'Bola', email: 'bola@beyondfinancials.ng', roles: [UserRole.FINANCE], status: UserStatus.SUSPENDED }),
  ];
  assert.equal(filterStaffMembers(list, { query: 'bola', role: 'ALL', status: 'ALL' }).length, 1);
  assert.equal(filterStaffMembers(list, { query: '', role: UserRole.COMPLIANCE, status: UserStatus.ACTIVE }).length, 1);

  // Password requirements & acceptance validation
  const checks = evaluateStaffPasswordRequirements('StrongPass#2026');
  assert.equal(checks.every((c) => c.met), true);
  assert.equal(
    validateStaffInviteAcceptance({
      token: 'sinv_validtoken',
      password: 'StrongPass#2026',
      confirmPassword: 'StrongPass#2026',
    }),
    null
  );
  assert.match(
    validateStaffInviteAcceptance({
      token: 'sinv_validtoken',
      password: 'StrongPass#2026',
      confirmPassword: 'Different#2026',
    }) || '',
    /do not match/i
  );
});

test('Staff Management UI pages and modals render cleanly via SSR without runtime errors', () => {
  const adminStaffHtml = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        RouterProvider,
        null,
        React.createElement(AuthProvider, null, React.createElement(AdminStaffPage))
      )
    )
  );
  assert.match(adminStaffHtml, /Verifying Administrative Session/);

  const inviteAcceptHtml = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        RouterProvider,
        null,
        React.createElement(AuthProvider, null, React.createElement(StaffInviteAcceptPage))
      )
    )
  );
  assert.match(inviteAcceptHtml, /Validating your staff invitation/);

  const stepUpModalHtml = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(
        AuthProvider,
        null,
        React.createElement(StepUpReauthModal, {
          isOpen: true,
          actionLabel: 'suspend this staff account',
          onClose: () => {},
          onConfirmed: () => {},
        })
      )
    )
  );
  assert.match(stepUpModalHtml, /Confirm Your Password/);
  assert.match(stepUpModalHtml, /Valid for 5 minutes/);
  assert.match(stepUpModalHtml, /suspend this staff account/);

  const inviteModalHtml = renderToStaticMarkup(
    React.createElement(InviteStaffModal, {
      isOpen: true,
      roleDefinitions: [
        {
          role: UserRole.COMPLIANCE,
          assignable: true,
          permissions: [Permission.KYC_REVIEW, Permission.SECURITY_AUDIT_VIEW],
        },
      ],
      isStepUpFresh: false,
      onClose: () => {},
      onRequireStepUp: () => {},
      onInvited: () => {},
    })
  );
  assert.match(inviteModalHtml, /Invite Staff Member/);
  assert.match(inviteModalHtml, /Super Admin cannot be granted via invitation/);
});
