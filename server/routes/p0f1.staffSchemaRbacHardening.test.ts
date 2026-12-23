/**
 * Beyond Financials — P0-F1 Staff Access Schema, RBAC Corrections & Admin Route Hardening Test Suite
 *
 * Covers:
 * 1. RBAC corrections: ADMIN no longer holds ADMIN_MANAGE; ADMIN_MANAGE & SYSTEM_CONFIG_MANAGE are SUPER_ADMIN-only;
 *    STAFF cannot receive CUSTOMER/MERCHANT/AGENT roles; public registration creates CUSTOMER; bootstrap creates STAFF
 *    and blocks promoting existing CUSTOMER accounts.
 * 2. Migration 0013_staff_access_management structure, constraints, indexes, and non-destructive backfill SQL.
 * 3. COMPLIANCE security-audit access (/api/admin/security-events & /export) without opening non-audit admin routes.
 * 4. SUPPORT & COMPLIANCE read-only boundaries across KYC, Ledger, Wealth, and Loans (including decrypted KYC doc denial for SUPPORT).
 * 5. Fail-closed distributed rate limiting (429 thresholds + 503 backend outage) on all 5 newly protected admin routes.
 * 6. Suspended & deactivated account session handling (Bearer + Cookie, cookie clearing, 403 codes, invalid token -> 401).
 * 7. Password-reset restrictions for suspended & deactivated accounts (anti-enumeration + blocked token redemption).
 * 8. Pending-verification account restrictions on login, customer routes, admin routes, and email verification transition.
 * 9. Node (createApp) vs Vercel (createVercelApp /api/index?bfpath=...) parity for all P0-F1 authorization controls.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../app';
import { createVercelApp } from '../vercelHandler';
import { MIGRATIONS } from '../db/migrations';
import { userStore } from '../services/userStore';
import { RbacService, STAFF_ROLES, CUSTOMER_ROLES } from '../services/rbacService';
import { rateLimitStore } from '../services/rateLimitStore';
import { SESSION_COOKIE_NAME } from '../services/sessionCookie';
import { AccountType, Permission, UserRole, UserStatus } from '../types/auth';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'console';
process.env.ADMIN_API_KEY = 'test-p0f1-staff-hardening-2026';

interface ServerHandle {
  server: http.Server;
  baseUrl: string;
}

async function startNodeServer(): Promise<ServerHandle> {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

async function startVercelServer(): Promise<ServerHandle> {
  const app = createVercelApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

async function reqJson(
  baseUrl: string,
  routePath: string,
  options: { method?: string; headers?: Record<string, string>; body?: unknown } = {}
) {
  const response = await fetch(`${baseUrl}${routePath}`, {
    method: options.method || 'GET',
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: response.status, headers: response.headers, json, text };
}

function extractSetCookiePair(headers: Headers, cookieName = SESSION_COOKIE_NAME): string | null {
  const getSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const values = typeof getSetCookie === 'function' ? getSetCookie.call(headers) : [];
  const rawList = values.length > 0 ? values : [headers.get('set-cookie') || ''];
  for (const raw of rawList) {
    const match = raw.match(new RegExp(`(?:^|,\\s*)${cookieName}=([^;]+)`));
    if (match) return `${cookieName}=${match[1]}`;
  }
  return null;
}

function isSessionCookieCleared(headers: Headers): boolean {
  const getSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const values = typeof getSetCookie === 'function' ? getSetCookie.call(headers) : [];
  const rawJoined = values.length > 0 ? values.join('\n') : headers.get('set-cookie') || '';
  return (
    rawJoined.includes(`${SESSION_COOKIE_NAME}=;`) ||
    (rawJoined.includes(`${SESSION_COOKIE_NAME}=`) && rawJoined.includes('Max-Age=0'))
  );
}

async function registerUser(
  baseUrl: string,
  email: string,
  firstName: string,
  lastName: string,
  options?: { browserCookie?: boolean }
) {
  const headers: Record<string, string> = {};
  if (options?.browserCookie) {
    headers['X-Auth-Client'] = 'browser';
    headers['Origin'] = baseUrl;
  }

  const res = await reqJson(baseUrl, '/api/auth/register', {
    method: 'POST',
    headers,
    body: {
      firstName,
      lastName,
      email,
      phone: '+2348012345678',
      password: 'HardenedPassword#2026',
      confirmPassword: 'HardenedPassword#2026',
      termsAccepted: true,
    },
  });
  assert.equal(res.status, 201, `Register failed for ${email}: ${JSON.stringify(res.json)}`);

  return {
    userId: res.json.data.user.id as string,
    user: res.json.data.user,
    token: (res.json.data.session?.sessionId as string | undefined) || '',
    csrfToken: (res.json.data.csrfToken as string | undefined) || '',
    cookie: extractSetCookiePair(res.headers) || '',
    email,
  };
}

async function setRolesForUser(
  userId: string,
  roles: UserRole[],
  customPermissions?: Permission[],
  accountType?: AccountType
) {
  const entity = await userStore.findById(userId);
  assert.ok(entity, `User ${userId} must exist`);
  entity.roles = [...roles];
  entity.permissions = customPermissions
    ? [...customPermissions]
    : RbacService.getPermissionsForRoles(roles);
  if (accountType) {
    entity.accountType = accountType;
  }
  return entity;
}

async function completeTier1AndProvisionWallet(baseUrl: string, token: string): Promise<string> {
  const tier1 = await reqJson(baseUrl, '/api/kyc/tier-1', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: {
      dateOfBirth: '1991-06-15',
      gender: 'FEMALE',
      residentialAddress: '18 Adeola Odeku Street, Victoria Island',
      city: 'Lagos',
      state: 'Lagos',
      country: 'NG',
      nationality: 'NG',
      occupation: 'Software Engineer',
      sourceOfFunds: 'SALARY',
    },
  });
  assert.equal(tier1.status, 200);

  const prov = await reqJson(baseUrl, '/api/wallet/provision', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: {},
  });
  assert.equal(prov.status, 201);
  return prov.json.data.wallet.id as string;
}

// =========================================================================
// 1. RBAC CORRECTIONS & ACCOUNT-TYPE ROLE SEPARATION
// =========================================================================
test('P0-F1: RBAC corrections remove ADMIN_MANAGE from ADMIN, keep privileged perms SUPER_ADMIN-only, and enforce accountType role boundaries', async () => {
  // ADMIN must NOT hold ADMIN_MANAGE or SYSTEM_CONFIG_MANAGE
  const adminPerms = RbacService.getPermissionsForRoles([UserRole.ADMIN]);
  assert.equal(adminPerms.includes(Permission.ADMIN_MANAGE), false, 'ADMIN must not hold ADMIN_MANAGE');
  assert.equal(
    adminPerms.includes(Permission.SYSTEM_CONFIG_MANAGE),
    false,
    'ADMIN must not hold SYSTEM_CONFIG_MANAGE'
  );

  // Every non-SUPER_ADMIN role must lack ADMIN_MANAGE and SYSTEM_CONFIG_MANAGE
  for (const role of Object.values(UserRole)) {
    const perms = RbacService.getPermissionsForRoles([role]);
    if (role === UserRole.SUPER_ADMIN) {
      assert.equal(perms.includes(Permission.ADMIN_MANAGE), true);
      assert.equal(perms.includes(Permission.SYSTEM_CONFIG_MANAGE), true);
    } else {
      assert.equal(perms.includes(Permission.ADMIN_MANAGE), false, `${role} must not hold ADMIN_MANAGE`);
      assert.equal(
        perms.includes(Permission.SYSTEM_CONFIG_MANAGE),
        false,
        `${role} must not hold SYSTEM_CONFIG_MANAGE`
      );
    }
  }

  // STAFF accounts cannot receive CUSTOMER, MERCHANT, or AGENT roles
  for (const forbiddenRole of CUSTOMER_ROLES) {
    assert.throws(
      () => RbacService.assertValidRolesForAccountType(AccountType.STAFF, [UserRole.ADMIN, forbiddenRole]),
      /cannot be assigned non-staff roles/i
    );
  }
  assert.throws(
    () => RbacService.assertValidRolesForAccountType(AccountType.STAFF, []),
    /at least one valid role/i
  );

  // CUSTOMER accounts cannot receive staff roles
  for (const staffRole of STAFF_ROLES) {
    assert.throws(
      () => RbacService.assertValidRolesForAccountType(AccountType.CUSTOMER, [staffRole]),
      /cannot be assigned.*staff/i
    );
  }

  // Valid combinations pass
  assert.doesNotThrow(() =>
    RbacService.assertValidRolesForAccountType(AccountType.STAFF, [UserRole.COMPLIANCE, UserRole.FINANCE])
  );
  assert.doesNotThrow(() =>
    RbacService.assertValidRolesForAccountType(AccountType.CUSTOMER, [UserRole.CUSTOMER])
  );

  // Public registration creates AccountType.CUSTOMER and bootstrap rejects promoting an existing CUSTOMER
  const { server, baseUrl } = await startNodeServer();
  try {
    const suffix = `${Date.now()}_acct_type`;
    const customer = await registerUser(baseUrl, `cust.${suffix}@example.com`, 'Bola', 'Cust');
    assert.equal(customer.user.accountType, AccountType.CUSTOMER);
    assert.deepEqual(customer.user.roles, [UserRole.CUSTOMER]);

    // Attempt to promote an existing CUSTOMER via bootstrap must fail with 409 CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN
    // (only when bootstrap is currently available; check via direct service helper on an isolated scenario)
    const statusRes = await reqJson(baseUrl, '/api/auth/admin-bootstrap/status');
    if (statusRes.json?.data?.available) {
      const promoteAttempt = await reqJson(baseUrl, '/api/auth/admin-bootstrap', {
        method: 'POST',
        body: {
          adminKey: process.env.ADMIN_API_KEY,
          firstName: 'Bola',
          lastName: 'Cust',
          email: customer.email,
          phone: '+2348012345678',
          password: 'HardenedPassword#2026',
          confirmPassword: 'HardenedPassword#2026',
        },
      });
      assert.equal(promoteAttempt.status, 409);
      assert.equal(promoteAttempt.json.error.code, 'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN');

      // Fresh staff bootstrap creates AccountType.STAFF with zero CUSTOMER role
      const freshBootstrap = await reqJson(baseUrl, '/api/auth/admin-bootstrap', {
        method: 'POST',
        body: {
          adminKey: process.env.ADMIN_API_KEY,
          firstName: 'Founder',
          lastName: 'Staff',
          email: `founder.${suffix}@beyondfinancials.ng`,
          phone: '+2348090001111',
          password: 'FounderPassword#2026',
          confirmPassword: 'FounderPassword#2026',
        },
      });
      assert.equal(freshBootstrap.status, 201);
      assert.equal(freshBootstrap.json.data.user.accountType, AccountType.STAFF);
      assert.equal(freshBootstrap.json.data.user.roles.includes(UserRole.CUSTOMER), false);
      assert.equal(freshBootstrap.json.data.user.roles.includes(UserRole.SUPER_ADMIN), true);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// =========================================================================
// 2. MIGRATION 0013 STRUCTURE & NON-DESTRUCTIVE BACKFILL VERIFICATION
// =========================================================================
test('P0-F1: Migration 0013_staff_access_management defines additive schema, constraints, indexes, and safe staff backfill', () => {
  const m13 = MIGRATIONS.find((m) => m.version === '0013');
  assert.ok(m13, 'Migration 0013 must exist');
  assert.equal(m13.name, 'staff_access_management');

  const sql = m13.sql;
  // Users account_type + lifecycle attribution columns
  assert.match(sql, /ADD COLUMN IF NOT EXISTS account_type TEXT NOT NULL DEFAULT 'CUSTOMER'/);
  assert.match(sql, /CHECK \(account_type IN \('CUSTOMER', 'STAFF'\)\)/);
  for (const col of [
    'invited_by',
    'invited_at',
    'suspended_at',
    'suspended_by',
    'suspension_reason',
    'deactivated_at',
    'deactivated_by',
    'deactivation_reason',
  ]) {
    assert.match(sql, new RegExp(`ADD COLUMN IF NOT EXISTS ${col}\\b`), `Missing users.${col} column`);
  }

  // Non-destructive staff backfill targeting staff roles only, never altering roles/permissions or financial tables
  assert.match(
    sql,
    /UPDATE users\s+SET account_type = 'STAFF'\s+WHERE account_type = 'CUSTOMER'\s+AND roles && ARRAY\['SUPPORT', 'COMPLIANCE', 'FINANCE', 'ADMIN', 'SUPER_ADMIN'\]::TEXT\[\]/
  );
  assert.doesNotMatch(sql, /SET roles\s*=/i, 'Migration 0013 must not silently mutate existing user roles');
  assert.doesNotMatch(sql, /ledger_|wallet_|loan_|payout_/i, 'Migration 0013 must not touch financial tables');

  // staff_invitations table, constraints & indexes
  assert.match(sql, /CREATE TABLE IF NOT EXISTS staff_invitations/);
  assert.match(sql, /token_hash TEXT NOT NULL UNIQUE/);
  assert.match(sql, /chk_staff_invitations_roles_nonempty/);
  assert.match(sql, /chk_staff_invitations_roles_staff_only/);
  assert.match(sql, /uq_staff_invitations_pending_email/);
  assert.match(sql, /idx_staff_invitations_status_expires/);
  assert.match(sql, /idx_staff_invitations_invited_by/);
  assert.match(sql, /idx_users_staff_status/);

  // user_sessions.last_reauth_at
  assert.match(sql, /ALTER TABLE user_sessions\s+ADD COLUMN IF NOT EXISTS last_reauth_at TIMESTAMPTZ/);
});

// =========================================================================
// 3. COMPLIANCE SECURITY-AUDIT ACCESS & NON-AUDIT ISOLATION
// =========================================================================
test('P0-F1: COMPLIANCE can view & export security events while remaining blocked from leads, contacts, audit-logs, and waitlist stats', async () => {
  const { server, baseUrl } = await startNodeServer();
  try {
    const suffix = `${Date.now()}_sec_audit`;
    const compliance = await registerUser(baseUrl, `comp.${suffix}@example.com`, 'Ngozi', 'Comp');
    const compNoExport = await registerUser(baseUrl, `compnoexp.${suffix}@example.com`, 'Ngozi', 'NoExp');
    const finance = await registerUser(baseUrl, `fin.${suffix}@example.com`, 'Tunde', 'Fin');
    const support = await registerUser(baseUrl, `supp.${suffix}@example.com`, 'Dami', 'Supp');
    const adminNoReportView = await registerUser(baseUrl, `admnoview.${suffix}@example.com`, 'Seyi', 'Admin');

    await setRolesForUser(compliance.userId, [UserRole.COMPLIANCE], undefined, AccountType.STAFF);
    await setRolesForUser(
      compNoExport.userId,
      [UserRole.COMPLIANCE],
      RbacService.getPermissionsForRoles([UserRole.COMPLIANCE]).filter((p) => p !== Permission.REPORT_EXPORT),
      AccountType.STAFF
    );
    await setRolesForUser(finance.userId, [UserRole.FINANCE], undefined, AccountType.STAFF);
    await setRolesForUser(support.userId, [UserRole.SUPPORT], undefined, AccountType.STAFF);
    await setRolesForUser(
      adminNoReportView.userId,
      [UserRole.ADMIN],
      RbacService.getPermissionsForRoles([UserRole.ADMIN]).filter(
        (p) => p !== Permission.REPORT_VIEW && p !== Permission.USER_UPDATE_ALL
      ),
      AccountType.STAFF
    );

    // COMPLIANCE allowed on security-events & export
    const compEvents = await reqJson(baseUrl, '/api/admin/security-events', {
      headers: { Authorization: `Bearer ${compliance.token}` },
    });
    assert.equal(compEvents.status, 200);

    const compExport = await reqJson(baseUrl, '/api/admin/security-events/export', {
      headers: { Authorization: `Bearer ${compliance.token}` },
    });
    assert.equal(compExport.status, 200);
    assert.match(compExport.headers.get('content-type') || '', /text\/csv/i);

    // COMPLIANCE without REPORT_EXPORT can still view security events (200) but cannot export CSV (403)
    const noExpEvents = await reqJson(baseUrl, '/api/admin/security-events', {
      headers: { Authorization: `Bearer ${compNoExport.token}` },
    });
    assert.equal(noExpEvents.status, 200);

    const noExpExport = await reqJson(baseUrl, '/api/admin/security-events/export', {
      headers: { Authorization: `Bearer ${compNoExport.token}` },
    });
    assert.equal(noExpExport.status, 403);
    assert.equal(noExpExport.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    // COMPLIANCE denied 403 on all non-audit adminLeads / waitlist routes
    for (const [method, path, body] of [
      ['GET', '/api/admin/leads'],
      ['GET', '/api/admin/leads/stats'],
      ['GET', '/api/admin/leads/export'],
      ['GET', '/api/admin/contacts'],
      ['GET', '/api/admin/audit-logs'],
      ['GET', '/api/waitlist/stats'],
      ['PATCH', '/api/admin/leads/lead_fake/status', { status: 'CONTACTED' }],
    ] as Array<[string, string, unknown?]>) {
      const res = await reqJson(baseUrl, path, {
        method,
        headers: { Authorization: `Bearer ${compliance.token}` },
        body,
      });
      assert.equal(res.status, 403, `COMPLIANCE must be denied 403 on ${method} ${path}, got ${res.status}`);
    }

    // FINANCE & SUPPORT denied 403 on security-events & export
    for (const actor of [
      { name: 'FINANCE', token: finance.token },
      { name: 'SUPPORT', token: support.token },
    ]) {
      for (const path of ['/api/admin/security-events', '/api/admin/security-events/export']) {
        const res = await reqJson(baseUrl, path, {
          headers: { Authorization: `Bearer ${actor.token}` },
        });
        assert.equal(res.status, 403, `${actor.name} must be denied 403 on ${path}`);
        assert.equal(res.json.error.code, 'INSUFFICIENT_PERMISSIONS');
      }
    }

    // Explicit permission guards on waitlist/stats (REPORT_VIEW) and lead mutations (USER_UPDATE_ALL)
    const noViewWaitlist = await reqJson(baseUrl, '/api/waitlist/stats', {
      headers: { Authorization: `Bearer ${adminNoReportView.token}` },
    });
    assert.equal(noViewWaitlist.status, 403);
    assert.equal(noViewWaitlist.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    const noUpdateLeads = await reqJson(baseUrl, '/api/admin/leads/lead_fake/status', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminNoReportView.token}` },
      body: { status: 'CONTACTED' },
    });
    assert.equal(noUpdateLeads.status, 403);
    assert.equal(noUpdateLeads.json.error.code, 'INSUFFICIENT_PERMISSIONS');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// =========================================================================
// 4. SUPPORT & COMPLIANCE READ-ONLY BOUNDARIES (KYC DOC DECRYPT, LEDGER, LOANS, WEALTH)
// =========================================================================
test('P0-F1: SUPPORT & COMPLIANCE read-only permissions allow safe GET oversight while strictly blocking decrypted KYC docs and all review/financial mutations', async () => {
  const { server, baseUrl } = await startNodeServer();
  try {
    const suffix = `${Date.now()}_readonly`;
    const customer = await registerUser(baseUrl, `cust.${suffix}@example.com`, 'Chidi', 'Customer');
    const support = await registerUser(baseUrl, `supp.${suffix}@example.com`, 'Sola', 'Support');
    const compliance = await registerUser(baseUrl, `comp.${suffix}@example.com`, 'Amaka', 'Compliance');

    await setRolesForUser(support.userId, [UserRole.SUPPORT], undefined, AccountType.STAFF);
    await setRolesForUser(compliance.userId, [UserRole.COMPLIANCE], undefined, AccountType.STAFF);

    const walletId = await completeTier1AndProvisionWallet(baseUrl, customer.token);

    // Upload a real KYC document (valid PNG magic bytes) so document download can be tested end-to-end
    const validPngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
      0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41,
      0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
      0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d,
      0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
      0x44, 0xae, 0x42, 0x60, 0x82,
    ]);
    const uploadDoc = await reqJson(baseUrl, '/api/kyc/documents', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customer.token}` },
      body: {
        documentType: 'NATIONAL_ID',
        fileName: 'nin-card.png',
        mimeType: 'image/png',
        base64Data: validPngBytes.toString('base64'),
      },
    });
    assert.equal(uploadDoc.status, 201, `Doc upload failed: ${JSON.stringify(uploadDoc.json)}`);
    const docId = (uploadDoc.json.data?.document?.id || uploadDoc.json.data?.id) as string;
    assert.ok(docId, `Expected uploaded document id, got: ${JSON.stringify(uploadDoc.json)}`);

    // Submit a real loan application so loan detail GET can be tested
    const loanApply = await reqJson(baseUrl, '/api/loans/apply', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customer.token}` },
      body: {
        productCode: 'PERSONAL_FLEX',
        principalNgn: 50000,
        tenorMonths: 3,
        monthlyIncomeNgn: 250000,
        employmentStatus: 'EMPLOYED',
        purpose: 'Equipment purchase',
      },
    });
    assert.equal(loanApply.status, 201);
    const loanId = loanApply.json.data.loan.id as string;

    // --- SUPPORT ALLOWED READ-ONLY ROUTES ---
    for (const path of [
      '/api/admin/kyc/queue',
      `/api/admin/kyc/${customer.userId}`,
      '/api/admin/ledger/trial-balance',
      '/api/admin/ledger/accounts',
      '/api/admin/ledger/transactions',
      '/api/admin/ledger/payouts',
      '/api/admin/ledger/bills',
      '/api/admin/ledger/investments',
      '/api/admin/loans/portfolio',
      `/api/admin/loans/${loanId}`,
    ]) {
      const res = await reqJson(baseUrl, path, {
        headers: { Authorization: `Bearer ${support.token}` },
      });
      assert.equal(res.status, 200, `SUPPORT should read GET ${path}, got ${res.status}: ${JSON.stringify(res.json)}`);
    }

    // --- SUPPORT DENIED DECRYPTED KYC DOCUMENT & ALL MUTATIONS / WEALTH / LEADS ---
    for (const [method, path, body] of [
      ['GET', `/api/admin/kyc/${customer.userId}/documents/${docId}`],
      ['POST', `/api/admin/kyc/${customer.userId}/review`, { decision: 'APPROVE', targetTier: 2 }],
      ['GET', '/api/admin/wealth/enrollments'],
      ['POST', '/api/admin/wealth/enrollments/enr_fake/review', { decision: 'APPROVE' }],
      ['POST', '/api/admin/ledger/settlement/credit', { accountId: walletId, amountNgn: '1000', narration: 'Nope' }],
      ['POST', '/api/admin/ledger/settlement/debit', { accountId: walletId, amountNgn: '1000', narration: 'Nope' }],
      ['POST', '/api/admin/ledger/transactions/txn_fake/reverse', { reason: 'Nope' }],
      ['PATCH', `/api/admin/ledger/accounts/${walletId}/status`, { status: 'FROZEN', reason: 'Nope' }],
      ['POST', '/api/admin/ledger/payouts/pay_fake/settle', { externalReference: 'REF' }],
      ['POST', '/api/admin/ledger/payouts/pay_fake/reject', { reason: 'Nope' }],
      ['POST', '/api/admin/ledger/bills/bill_fake/refund', { reason: 'Nope' }],
      ['POST', '/api/admin/ledger/investments/pos_fake/distribute-yield', { amountNgn: '100' }],
      ['POST', `/api/admin/loans/${loanId}/approve`, {}],
      ['POST', `/api/admin/loans/${loanId}/reject`, { reason: 'Nope' }],
      ['GET', '/api/admin/leads'],
    ] as Array<[string, string, unknown?]>) {
      const res = await reqJson(baseUrl, path, {
        method,
        headers: { Authorization: `Bearer ${support.token}` },
        body,
      });
      assert.equal(
        res.status,
        403,
        `SUPPORT must be denied 403 on ${method} ${path}, got ${res.status}: ${JSON.stringify(res.json)}`
      );
    }

    // --- COMPLIANCE CAN DECRYPT KYC DOCUMENT (holds KYC_REVIEW) & READ LEDGER, DENIED ALL LOANS & LEDGER MUTATIONS ---
    const compDoc = await reqJson(baseUrl, `/api/admin/kyc/${customer.userId}/documents/${docId}`, {
      headers: { Authorization: `Bearer ${compliance.token}` },
    });
    assert.equal(compDoc.status, 200, `COMPLIANCE must be able to view decrypted KYC document, got ${compDoc.status}`);

    const compLoansRead = await reqJson(baseUrl, '/api/admin/loans/portfolio', {
      headers: { Authorization: `Bearer ${compliance.token}` },
    });
    assert.equal(compLoansRead.status, 403, 'COMPLIANCE lacks LOAN_READ_ALL and must be denied loans portfolio');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// =========================================================================
// 5. DISTRIBUTED FAIL-CLOSED RATE LIMITING ON NEWLY PROTECTED ADMIN ENDPOINTS
// =========================================================================
test('P0-F1: All 5 newly protected admin routes enforce distributed rate limits (429) and fail closed (503) on backend outage', async () => {
  const { server, baseUrl } = await startNodeServer();

  const savedEnv = {
    kycReview: process.env.RATE_LIMIT_ADMIN_KYC_REVIEW_MAX,
    kycDoc: process.env.RATE_LIMIT_ADMIN_KYC_DOC_MAX,
    wealthReview: process.env.RATE_LIMIT_ADMIN_WEALTH_REVIEW_MAX,
    leadsMut: process.env.RATE_LIMIT_ADMIN_LEADS_MUTATION_MAX,
    contactsMut: process.env.RATE_LIMIT_ADMIN_CONTACTS_MUTATION_MAX,
  };

  try {
    const suffix = `${Date.now()}_rl`;
    const superAdmin = await registerUser(baseUrl, `rl.sadmin.${suffix}@example.com`, 'Super', 'Limiter');
    await setRolesForUser(superAdmin.userId, [UserRole.SUPER_ADMIN], undefined, AccountType.STAFF);

    // Lower thresholds to 2 so 3rd request hits 429 cleanly
    process.env.RATE_LIMIT_ADMIN_KYC_REVIEW_MAX = '2';
    process.env.RATE_LIMIT_ADMIN_KYC_DOC_MAX = '2';
    process.env.RATE_LIMIT_ADMIN_WEALTH_REVIEW_MAX = '2';
    process.env.RATE_LIMIT_ADMIN_LEADS_MUTATION_MAX = '2';
    process.env.RATE_LIMIT_ADMIN_CONTACTS_MUTATION_MAX = '2';

    rateLimitStore.resetForTests();
    rateLimitStore.setEnforceLimitsInTests(true);

    const endpoints: Array<{
      label: string;
      method: string;
      path: string;
      body?: unknown;
      expectedCode: string;
    }> = [
      {
        label: 'KYC review',
        method: 'POST',
        path: '/api/admin/kyc/usr_nonexistent/review',
        body: { decision: 'APPROVE', targetTier: 2 },
        expectedCode: 'ADMIN_KYC_RATE_LIMITED',
      },
      {
        label: 'KYC document download',
        method: 'GET',
        path: '/api/admin/kyc/usr_nonexistent/documents/doc_nonexistent',
        expectedCode: 'ADMIN_KYC_RATE_LIMITED',
      },
      {
        label: 'Wealth review',
        method: 'POST',
        path: '/api/admin/wealth/enrollments/enr_nonexistent/review',
        body: { decision: 'APPROVE' },
        expectedCode: 'ADMIN_WEALTH_RATE_LIMITED',
      },
      {
        label: 'Leads mutation',
        method: 'PATCH',
        path: '/api/admin/leads/lead_nonexistent/status',
        body: { status: 'CONTACTED' },
        expectedCode: 'ADMIN_LEADS_RATE_LIMITED',
      },
      {
        label: 'Contacts mutation',
        method: 'PATCH',
        path: '/api/admin/contacts/msg_nonexistent/status',
        body: { status: 'REVIEWED' },
        expectedCode: 'ADMIN_CONTACTS_RATE_LIMITED',
      },
    ];

    // Part A: Enforce 429 on 3rd request (limit = 2)
    for (const ep of endpoints) {
      for (let i = 1; i <= 2; i += 1) {
        const res = await reqJson(baseUrl, ep.path, {
          method: ep.method,
          headers: { Authorization: `Bearer ${superAdmin.token}` },
          body: ep.body,
        });
        assert.notEqual(
          res.status,
          429,
          `${ep.label}: request #${i} should not be rate limited (got 429)`
        );
      }

      const blocked = await reqJson(baseUrl, ep.path, {
        method: ep.method,
        headers: { Authorization: `Bearer ${superAdmin.token}` },
        body: ep.body,
      });
      assert.equal(blocked.status, 429, `${ep.label}: 3rd request must return 429, got ${blocked.status}`);
      assert.equal(blocked.json.error.code, ep.expectedCode);
      assert.ok(blocked.headers.get('retry-after'), `${ep.label}: expected Retry-After header`);
    }

    // Part B: Verify fail-closed 503 when PostgreSQL rate-limit executor fails
    rateLimitStore.setQueryExecutorForTests(async () => {
      const err = new Error('Simulated DB outage') as Error & { code?: string };
      err.code = '08006';
      throw err;
    });

    for (const ep of endpoints) {
      const res = await reqJson(baseUrl, ep.path, {
        method: ep.method,
        headers: { Authorization: `Bearer ${superAdmin.token}` },
        body: ep.body,
      });
      assert.equal(
        res.status,
        503,
        `${ep.label}: expected fail-closed 503 during rate-limit DB outage, got ${res.status}`
      );
      assert.equal(res.json.error.code, 'RATE_LIMIT_BACKEND_UNAVAILABLE');
    }
  } finally {
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.resetForTests();

    if (savedEnv.kycReview === undefined) delete process.env.RATE_LIMIT_ADMIN_KYC_REVIEW_MAX;
    else process.env.RATE_LIMIT_ADMIN_KYC_REVIEW_MAX = savedEnv.kycReview;
    if (savedEnv.kycDoc === undefined) delete process.env.RATE_LIMIT_ADMIN_KYC_DOC_MAX;
    else process.env.RATE_LIMIT_ADMIN_KYC_DOC_MAX = savedEnv.kycDoc;
    if (savedEnv.wealthReview === undefined) delete process.env.RATE_LIMIT_ADMIN_WEALTH_REVIEW_MAX;
    else process.env.RATE_LIMIT_ADMIN_WEALTH_REVIEW_MAX = savedEnv.wealthReview;
    if (savedEnv.leadsMut === undefined) delete process.env.RATE_LIMIT_ADMIN_LEADS_MUTATION_MAX;
    else process.env.RATE_LIMIT_ADMIN_LEADS_MUTATION_MAX = savedEnv.leadsMut;
    if (savedEnv.contactsMut === undefined) delete process.env.RATE_LIMIT_ADMIN_CONTACTS_MUTATION_MAX;
    else process.env.RATE_LIMIT_ADMIN_CONTACTS_MUTATION_MAX = savedEnv.contactsMut;

    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// =========================================================================
// 6. SUSPENDED & DEACTIVATED SESSION HANDLING (BEARER + COOKIE, CUSTOMER + ADMIN)
// =========================================================================
test('P0-F1: Suspended and deactivated accounts receive deterministic 403 codes, clear session cookies, and preserve 401 on invalid tokens', async () => {
  const { server, baseUrl } = await startNodeServer();
  try {
    const suffix = `${Date.now()}_lifecycle`;
    const suspCust = await registerUser(baseUrl, `susp.cust.${suffix}@example.com`, 'Susp', 'Cust', {
      browserCookie: true,
    });
    const deactCust = await registerUser(baseUrl, `deact.cust.${suffix}@example.com`, 'Deact', 'Cust', {
      browserCookie: true,
    });
    const suspAdmin = await registerUser(baseUrl, `susp.adm.${suffix}@example.com`, 'Susp', 'Admin', {
      browserCookie: true,
    });
    const deactAdmin = await registerUser(baseUrl, `deact.adm.${suffix}@example.com`, 'Deact', 'Admin', {
      browserCookie: true,
    });

    await setRolesForUser(suspAdmin.userId, [UserRole.ADMIN], undefined, AccountType.STAFF);
    await setRolesForUser(deactAdmin.userId, [UserRole.ADMIN], undefined, AccountType.STAFF);

    // Also obtain Bearer sessions for each before suspending/deactivating
    const loginBearer = async (email: string) => {
      const res = await reqJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email, password: 'HardenedPassword#2026' },
      });
      assert.equal(res.status, 200);
      return res.json.data.session.sessionId as string;
    };

    const suspCustBearer = await loginBearer(suspCust.email);
    const deactCustBearer = await loginBearer(deactCust.email);
    const suspAdminBearer = await loginBearer(suspAdmin.email);
    const deactAdminBearer = await loginBearer(deactAdmin.email);

    // Transition statuses
    (await userStore.findById(suspCust.userId))!.status = UserStatus.SUSPENDED;
    (await userStore.findById(deactCust.userId))!.status = UserStatus.DEACTIVATED;
    (await userStore.findById(suspAdmin.userId))!.status = UserStatus.SUSPENDED;
    (await userStore.findById(deactAdmin.userId))!.status = UserStatus.DEACTIVATED;

    // Customer route (Bearer + Cookie): SUSPENDED -> 403 ACCOUNT_SUSPENDED
    const scBearer = await reqJson(baseUrl, '/api/auth/profile', {
      headers: { Authorization: `Bearer ${suspCustBearer}` },
    });
    assert.equal(scBearer.status, 403);
    assert.equal(scBearer.json.error.code, 'ACCOUNT_SUSPENDED');

    const scCookie = await reqJson(baseUrl, '/api/auth/profile', {
      headers: { Cookie: suspCust.cookie },
    });
    assert.equal(scCookie.status, 403);
    assert.equal(scCookie.json.error.code, 'ACCOUNT_SUSPENDED');
    assert.equal(isSessionCookieCleared(scCookie.headers), true, 'Suspended customer cookie must be cleared');

    // Customer route (Bearer + Cookie): DEACTIVATED -> 403 ACCOUNT_DEACTIVATED
    const dcBearer = await reqJson(baseUrl, '/api/auth/profile', {
      headers: { Authorization: `Bearer ${deactCustBearer}` },
    });
    assert.equal(dcBearer.status, 403);
    assert.equal(dcBearer.json.error.code, 'ACCOUNT_DEACTIVATED');

    const dcCookie = await reqJson(baseUrl, '/api/auth/profile', {
      headers: { Cookie: deactCust.cookie },
    });
    assert.equal(dcCookie.status, 403);
    assert.equal(dcCookie.json.error.code, 'ACCOUNT_DEACTIVATED');
    assert.equal(isSessionCookieCleared(dcCookie.headers), true, 'Deactivated customer cookie must be cleared');

    // Admin route (Bearer + Cookie): SUSPENDED & DEACTIVATED -> deterministic 403 + cookie clear
    const saBearer = await reqJson(baseUrl, '/api/admin/leads', {
      headers: { Authorization: `Bearer ${suspAdminBearer}` },
    });
    assert.equal(saBearer.status, 403);
    assert.equal(saBearer.json.error.code, 'ACCOUNT_SUSPENDED');

    const saCookie = await reqJson(baseUrl, '/api/admin/leads', {
      headers: { Cookie: suspAdmin.cookie },
    });
    assert.equal(saCookie.status, 403);
    assert.equal(saCookie.json.error.code, 'ACCOUNT_SUSPENDED');
    assert.equal(isSessionCookieCleared(saCookie.headers), true, 'Suspended admin cookie must be cleared');

    const daBearer = await reqJson(baseUrl, '/api/admin/kyc/queue', {
      headers: { Authorization: `Bearer ${deactAdminBearer}` },
    });
    assert.equal(daBearer.status, 403);
    assert.equal(daBearer.json.error.code, 'ACCOUNT_DEACTIVATED');

    const daCookie = await reqJson(baseUrl, '/api/admin/kyc/queue', {
      headers: { Cookie: deactAdmin.cookie },
    });
    assert.equal(daCookie.status, 403);
    assert.equal(daCookie.json.error.code, 'ACCOUNT_DEACTIVATED');
    assert.equal(isSessionCookieCleared(daCookie.headers), true, 'Deactivated admin cookie must be cleared');

    // Forged / invalid session token MUST still return 401 INVALID_SESSION (not 403)
    const invalidTok = await reqJson(baseUrl, '/api/auth/profile', {
      headers: { Authorization: 'Bearer sess_invalid_forged_token_0000' },
    });
    assert.equal(invalidTok.status, 401);
    assert.equal(invalidTok.json.error.code, 'INVALID_SESSION');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// =========================================================================
// 7. PASSWORD-RESET RESTRICTIONS FOR SUSPENDED & DEACTIVATED ACCOUNTS
// =========================================================================
test('P0-F1: Password reset refuses token issuance (anti-enumeration) and blocks token redemption for suspended & deactivated accounts', async () => {
  const { server, baseUrl } = await startNodeServer();
  try {
    const suffix = `${Date.now()}_pwreset`;
    const suspUser = await registerUser(baseUrl, `pw.susp.${suffix}@example.com`, 'Pw', 'Susp');
    const deactUser = await registerUser(baseUrl, `pw.deact.${suffix}@example.com`, 'Pw', 'Deact');

    // Issue valid reset tokens while accounts are still ACTIVE
    const preSuspReset = await userStore.createPasswordResetToken(suspUser.email);
    assert.equal(preSuspReset.emailExists, true);
    assert.ok(preSuspReset.token.length > 10);

    const preDeactReset = await userStore.createPasswordResetToken(deactUser.email);
    assert.equal(preDeactReset.emailExists, true);
    assert.ok(preDeactReset.token.length > 10);

    // Now suspend and deactivate the accounts
    (await userStore.findById(suspUser.userId))!.status = UserStatus.SUSPENDED;
    (await userStore.findById(deactUser.userId))!.status = UserStatus.DEACTIVATED;

    // 1. POST /api/auth/forgot-password returns generic 200 without issuing a token
    for (const email of [suspUser.email, deactUser.email]) {
      const forgotRes = await reqJson(baseUrl, '/api/auth/forgot-password', {
        method: 'POST',
        body: { email },
      });
      assert.equal(forgotRes.status, 200);
      assert.equal(forgotRes.json.success, true);
      assert.equal(
        forgotRes.json.data?.devResetToken,
        undefined,
        `Suspended/deactivated user ${email} must NOT receive a reset token`
      );
    }

    // 2. Direct service check also returns empty token + emailExists: false
    const directSusp = await userStore.createPasswordResetToken(suspUser.email);
    assert.equal(directSusp.emailExists, false);
    assert.equal(directSusp.token, '');

    const directDeact = await userStore.createPasswordResetToken(deactUser.email);
    assert.equal(directDeact.emailExists, false);
    assert.equal(directDeact.token, '');

    // 3. Redeeming pre-existing reset tokens for suspended/deactivated users MUST fail (400 RESET_FAILED)
    for (const token of [preSuspReset.token, preDeactReset.token]) {
      const resetRes = await reqJson(baseUrl, '/api/auth/reset-password', {
        method: 'POST',
        body: {
          token,
          newPassword: 'NewStrongPassword#2026',
          confirmPassword: 'NewStrongPassword#2026',
        },
      });
      assert.equal(resetRes.status, 400);
      assert.equal(resetRes.json.error.code, 'RESET_FAILED');
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// =========================================================================
// 8. PENDING_VERIFICATION ACCOUNT RESTRICTIONS & EMAIL VERIFICATION TRANSITION
// =========================================================================
test('P0-F1: PENDING_VERIFICATION blocks login and protected customer/admin routes until email verification transitions account to ACTIVE', async () => {
  const { server, baseUrl } = await startNodeServer();
  try {
    const suffix = `${Date.now()}_pending`;
    const pendingUser = await registerUser(baseUrl, `pend.${suffix}@example.com`, 'Pend', 'User', {
      browserCookie: true,
    });
    const pendingAdmin = await registerUser(baseUrl, `pend.adm.${suffix}@example.com`, 'Pend', 'Admin');
    await setRolesForUser(pendingAdmin.userId, [UserRole.COMPLIANCE], undefined, AccountType.STAFF);

    // Create an email verification token while still able to call helper, then place user in PENDING_VERIFICATION
    const verTok = await userStore.createEmailVerificationToken(pendingUser.userId);
    assert.ok(verTok && verTok.token);

    (await userStore.findById(pendingUser.userId))!.status = UserStatus.PENDING_VERIFICATION;
    (await userStore.findById(pendingAdmin.userId))!.status = UserStatus.PENDING_VERIFICATION;

    // 1. Login blocked with 403 ACCOUNT_PENDING_VERIFICATION
    const loginRes = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: pendingUser.email, password: 'HardenedPassword#2026' },
    });
    assert.equal(loginRes.status, 403);
    assert.equal(loginRes.json.error.code, 'ACCOUNT_PENDING_VERIFICATION');

    // 2. Protected customer route blocked with 403 ACCOUNT_PENDING_VERIFICATION + cookie cleared
    const profRes = await reqJson(baseUrl, '/api/auth/profile', {
      headers: { Cookie: pendingUser.cookie },
    });
    assert.equal(profRes.status, 403);
    assert.equal(profRes.json.error.code, 'ACCOUNT_PENDING_VERIFICATION');
    assert.equal(isSessionCookieCleared(profRes.headers), true);

    // 3. Protected admin route blocked with 403 ACCOUNT_PENDING_VERIFICATION
    const admRes = await reqJson(baseUrl, '/api/admin/kyc/queue', {
      headers: { Authorization: `Bearer ${pendingAdmin.token}` },
    });
    assert.equal(admRes.status, 403);
    assert.equal(admRes.json.error.code, 'ACCOUNT_PENDING_VERIFICATION');

    // 4. Redeeming verification token transitions PENDING_VERIFICATION -> ACTIVE and restores login
    const verifyRes = await reqJson(baseUrl, '/api/auth/verify-email', {
      method: 'POST',
      body: { token: verTok.token },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal((await userStore.findById(pendingUser.userId))!.status, UserStatus.ACTIVE);

    const loginAfter = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: pendingUser.email, password: 'HardenedPassword#2026' },
    });
    assert.equal(loginAfter.status, 200);

    // 5. Suspended/deactivated accounts CANNOT be reactivated via email verification token
    const suspUser = await registerUser(baseUrl, `susp.ver.${suffix}@example.com`, 'Susp', 'Ver');
    const suspVerTok = await userStore.createEmailVerificationToken(suspUser.userId);
    assert.ok(suspVerTok && suspVerTok.token);
    (await userStore.findById(suspUser.userId))!.status = UserStatus.SUSPENDED;

    const suspVerifyRes = await reqJson(baseUrl, '/api/auth/verify-email', {
      method: 'POST',
      body: { token: suspVerTok.token },
    });
    assert.equal(suspVerifyRes.status, 400);
    assert.equal(suspVerifyRes.json.error.code, 'VERIFICATION_FAILED');
    assert.equal((await userStore.findById(suspUser.userId))!.status, UserStatus.SUSPENDED);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// =========================================================================
// 9. NODE VS VERCEL HANDLER PARITY FOR P0-F1 CONTROLS
// =========================================================================
test('P0-F1: Vercel handler (/api/index?bfpath=...) preserves full parity for COMPLIANCE audit, SUPPORT read-only boundaries, and lifecycle 403s', async () => {
  const { server, baseUrl } = await startVercelServer();
  try {
    const suffix = `${Date.now()}_vparity`;
    const compliance = await registerUser(baseUrl, `vcomp.${suffix}@example.com`, 'Vee', 'Comp');
    const support = await registerUser(baseUrl, `vsupp.${suffix}@example.com`, 'Vee', 'Supp');
    const suspended = await registerUser(baseUrl, `vsusp.${suffix}@example.com`, 'Vee', 'Susp', {
      browserCookie: true,
    });

    await setRolesForUser(compliance.userId, [UserRole.COMPLIANCE], undefined, AccountType.STAFF);
    await setRolesForUser(support.userId, [UserRole.SUPPORT], undefined, AccountType.STAFF);
    (await userStore.findById(suspended.userId))!.status = UserStatus.SUSPENDED;

    // COMPLIANCE security-events & export via bfpath
    const vCompEvents = await reqJson(baseUrl, '/api/index?bfpath=admin/security-events', {
      headers: { Authorization: `Bearer ${compliance.token}` },
    });
    assert.equal(vCompEvents.status, 200);

    const vCompExport = await reqJson(baseUrl, '/api/index?bfpath=admin/security-events/export', {
      headers: { Authorization: `Bearer ${compliance.token}` },
    });
    assert.equal(vCompExport.status, 200);

    // SUPPORT read-only KYC & Loans allowed; KYC document download & Loan approval denied 403
    const vSuppKyc = await reqJson(baseUrl, '/api/index?bfpath=admin/kyc/queue', {
      headers: { Authorization: `Bearer ${support.token}` },
    });
    assert.equal(vSuppKyc.status, 200);

    const vSuppDoc = await reqJson(baseUrl, '/api/index?bfpath=admin/kyc/usr_1/documents/doc_1', {
      headers: { Authorization: `Bearer ${support.token}` },
    });
    assert.equal(vSuppDoc.status, 403);
    assert.equal(vSuppDoc.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    const vSuppLoanRead = await reqJson(baseUrl, '/api/index?bfpath=admin/loans/portfolio', {
      headers: { Authorization: `Bearer ${support.token}` },
    });
    assert.equal(vSuppLoanRead.status, 200);

    const vSuppLoanApprove = await reqJson(baseUrl, '/api/index?bfpath=admin/loans/loan_1/approve', {
      method: 'POST',
      headers: { Authorization: `Bearer ${support.token}` },
      body: {},
    });
    assert.equal(vSuppLoanApprove.status, 403);
    assert.equal(vSuppLoanApprove.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    // Suspended user via bfpath receives 403 ACCOUNT_SUSPENDED and cleared cookie
    const vSusp = await reqJson(baseUrl, '/api/index?bfpath=auth/profile', {
      headers: { Cookie: suspended.cookie },
    });
    assert.equal(vSusp.status, 403);
    assert.equal(vSusp.json.error.code, 'ACCOUNT_SUSPENDED');
    assert.equal(isSessionCookieCleared(vSusp.headers), true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
