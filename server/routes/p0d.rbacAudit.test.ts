/**
 * Beyond Financials — P0-D RBAC & Admin Authorization Audit Test Suite
 *
 * Covers:
 * 1. Separation of duties (COMPLIANCE vs FINANCE vs SUPPORT vs ADMIN vs SUPER_ADMIN vs CUSTOMER)
 * 2. Strict x-session-id precedence in adminAuth (closes cookie CSRF-exemption bypass)
 * 3. Cookie-session vs Bearer-session authorization & CSRF parity on admin and customer routes
 * 4. Production fail-closed Super Admin bootstrap & privilege escalation / mass-assignment defenses
 * 5. Loan statement LOAN_READ_OWN permission enforcement
 * 6. adminAuth fail-closed 503 AUTH_BACKEND_UNAVAILABLE, 423 ACCOUNT_LOCKED, and stale cookie clearing
 * 7. Customer A vs Customer B ownership isolation across all customer resource domains
 * 8. Node (createApp) vs Vercel (createVercelApp /api/index?bfpath=...) RBAC enforcement parity
 *
 * NOTE: Runs against the in-memory store fallback when DATABASE_URL is unset (no live PostgreSQL).
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../app';
import { createVercelApp } from '../vercelHandler';
import { userStore } from '../services/userStore';
import { RbacService } from '../services/rbacService';
import { customerNotificationStore } from '../services/customerNotificationStore';
import { NotificationCategory, NotificationSeverity } from '../types/notificationsStatements';
import { Permission, UserRole, UserStatus } from '../types/auth';
import { SESSION_COOKIE_NAME } from '../services/sessionCookie';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'console';
process.env.ADMIN_API_KEY = 'test-p0d-rbac-audit-2026';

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
  path: string,
  options: { method?: string; headers?: Record<string, string>; body?: unknown } = {}
) {
  const response = await fetch(`${baseUrl}${path}`, {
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

async function registerBearerUser(
  baseUrl: string,
  email: string,
  firstName: string,
  lastName: string,
  extraBody: Record<string, unknown> = {}
): Promise<{ token: string; sessionId: string; userId: string; user: any }> {
  const res = await reqJson(baseUrl, '/api/auth/register', {
    method: 'POST',
    body: {
      firstName,
      lastName,
      email,
      phone: '+2348012345678',
      password: 'AuditPassword2026!',
      confirmPassword: 'AuditPassword2026!',
      termsAccepted: true,
      ...extraBody,
    },
  });
  assert.equal(res.status, 201, `Register failed: ${JSON.stringify(res.json)}`);
  const token = (res.json.data.session?.sessionId as string | undefined) || '';
  assert.ok(token.startsWith('sess_'), `Expected Bearer sess_ token, got ${JSON.stringify(res.json.data)}`);
  return {
    token,
    sessionId: (res.json.data.session?.id as string | undefined) || '',
    userId: res.json.data.user.id as string,
    user: res.json.data.user,
  };
}

async function loginCookieUser(
  baseUrl: string,
  email: string,
  password = 'AuditPassword2026!'
): Promise<{ cookie: string; csrfToken: string; userId: string }> {
  const res = await reqJson(baseUrl, '/api/auth/login', {
    method: 'POST',
    headers: {
      'X-Auth-Client': 'browser',
      Origin: baseUrl,
      'Sec-Fetch-Site': 'same-origin',
    },
    body: { email, password },
  });
  assert.equal(res.status, 200, `Cookie login failed: ${JSON.stringify(res.json)}`);
  const cookie = extractSetCookiePair(res.headers);
  assert.ok(cookie, 'Expected HttpOnly bf_session Set-Cookie header');
  const csrfToken = res.json.data.csrfToken as string;
  assert.ok(csrfToken && csrfToken.startsWith('csrf_'));
  return {
    cookie,
    csrfToken,
    userId: res.json.data.user.id as string,
  };
}

async function setRolesForUser(
  userId: string,
  roles: UserRole[],
  customPermissions?: Permission[]
): Promise<void> {
  const user = await userStore.findById(userId);
  assert.ok(user, `User ${userId} not found`);
  user.roles = [...roles];
  user.permissions = customPermissions
    ? [...customPermissions]
    : RbacService.getPermissionsForRoles(roles);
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

test('P0-D Audit: Separation of duties denies COMPLIANCE on treasury/ledger mutations, FINANCE on KYC/Wealth/Leads, and restricted ADMIN on stripped permissions', async () => {
  const { server, baseUrl } = await startNodeServer();

  try {
    const suffix = `${Date.now()}_sod`;
    const customer = await registerBearerUser(baseUrl, `cust.${suffix}@example.com`, 'Chika', 'Obi');
    const compliance = await registerBearerUser(baseUrl, `comp.${suffix}@example.com`, 'Ngozi', 'Comp');
    const finance = await registerBearerUser(baseUrl, `fin.${suffix}@example.com`, 'Tunde', 'Fin');
    const txReviewOnly = await registerBearerUser(baseUrl, `txonly.${suffix}@example.com`, 'Kola', 'TxOnly');
    const restrictedAdmin = await registerBearerUser(baseUrl, `radmin.${suffix}@example.com`, 'Sade', 'Admin');
    const superAdmin = await registerBearerUser(baseUrl, `sadmin.${suffix}@example.com`, 'Dami', 'Super');

    await setRolesForUser(compliance.userId, [UserRole.COMPLIANCE]);
    await setRolesForUser(finance.userId, [UserRole.FINANCE]);
    await setRolesForUser(txReviewOnly.userId, [UserRole.FINANCE], [Permission.TRANSACTION_REVIEW]);
    await setRolesForUser(
      restrictedAdmin.userId,
      [UserRole.ADMIN],
      RbacService.getPermissionsForRoles([UserRole.ADMIN]).filter(
        (p) => p !== Permission.REPORT_EXPORT && p !== Permission.LOAN_REVIEW
      )
    );
    await setRolesForUser(superAdmin.userId, [UserRole.SUPER_ADMIN]);

    const walletId = await completeTier1AndProvisionWallet(baseUrl, customer.token);

    // 1. COMPLIANCE holds TRANSACTION_READ_ALL (read-only oversight) and must NOT hold TRANSACTION_REVIEW:
    //    allowed 200 on read-only ledger GETs, denied 403 on finance auth verify and ALL 8 treasury/ledger mutations.
    assert.equal(
      RbacService.getPermissionsForRoles([UserRole.COMPLIANCE]).includes(Permission.TRANSACTION_REVIEW),
      false
    );
    assert.equal(
      RbacService.getPermissionsForRoles([UserRole.COMPLIANCE]).includes(Permission.TRANSACTION_READ_ALL),
      true
    );

    const ledgerReadChecks = [
      '/api/admin/ledger/trial-balance',
      '/api/admin/ledger/accounts',
      '/api/admin/ledger/transactions',
      '/api/admin/ledger/payouts',
      '/api/admin/ledger/bills',
      '/api/admin/ledger/investments',
    ];
    for (const path of ledgerReadChecks) {
      const res = await reqJson(baseUrl, path, {
        headers: { Authorization: `Bearer ${compliance.token}` },
      });
      assert.equal(
        res.status,
        200,
        `COMPLIANCE holds TRANSACTION_READ_ALL and should read GET ${path}, got ${res.status}: ${JSON.stringify(res.json)}`
      );
    }

    const ledgerMutationChecks: Array<[string, string, unknown?]> = [
      ['POST', '/api/admin/ledger/auth/verify', {}],
      ['POST', '/api/admin/ledger/settlement/credit', { accountId: walletId, amountNgn: '5000', narration: 'Unauthorized' }],
      ['POST', '/api/admin/ledger/settlement/debit', { accountId: walletId, amountNgn: '1000', narration: 'Unauthorized' }],
      ['POST', '/api/admin/ledger/transactions/txn_fake/reverse', { reason: 'Unauthorized' }],
      ['PATCH', `/api/admin/ledger/accounts/${walletId}/status`, { status: 'FROZEN', reason: 'Unauthorized' }],
      ['POST', '/api/admin/ledger/payouts/pay_fake/settle', { externalReference: 'REF-1' }],
      ['POST', '/api/admin/ledger/payouts/pay_fake/reject', { reason: 'Unauthorized' }],
      ['POST', '/api/admin/ledger/bills/bill_fake/refund', { reason: 'Unauthorized' }],
      ['POST', '/api/admin/ledger/investments/pos_fake/distribute-yield', { amountNgn: '100' }],
    ];

    for (const [method, path, body] of ledgerMutationChecks) {
      const res = await reqJson(baseUrl, path, {
        method,
        headers: { Authorization: `Bearer ${compliance.token}` },
        body,
      });
      assert.equal(
        res.status,
        403,
        `COMPLIANCE must be denied 403 on ${method} ${path}, got ${res.status}: ${JSON.stringify(res.json)}`
      );
      assert.equal(res.json.error.code, 'INSUFFICIENT_PERMISSIONS');
    }

    // COMPLIANCE retains legitimate KYC and Wealth review access
    const compKyc = await reqJson(baseUrl, '/api/admin/kyc/queue', {
      headers: { Authorization: `Bearer ${compliance.token}` },
    });
    assert.equal(compKyc.status, 200);
    const compWealth = await reqJson(baseUrl, '/api/admin/wealth/enrollments', {
      headers: { Authorization: `Bearer ${compliance.token}` },
    });
    assert.equal(compWealth.status, 200);

    // 2. FINANCE retains Treasury + Loan Review, but MUST be denied 403 on KYC, Wealth, Leads, Security Audit, Waitlist Stats
    const finTb = await reqJson(baseUrl, '/api/admin/ledger/trial-balance', {
      headers: { Authorization: `Bearer ${finance.token}` },
    });
    assert.equal(finTb.status, 200);
    const finLoans = await reqJson(baseUrl, '/api/admin/loans/portfolio', {
      headers: { Authorization: `Bearer ${finance.token}` },
    });
    assert.equal(finLoans.status, 200);

    for (const [method, path, body] of [
      ['GET', '/api/admin/kyc/queue'],
      ['POST', `/api/admin/kyc/${customer.userId}/review`, { decision: 'APPROVE', targetTier: 2 }],
      ['GET', '/api/admin/wealth/enrollments'],
      ['POST', '/api/admin/wealth/enrollments/enr_fake/review', { decision: 'APPROVE' }],
      ['GET', '/api/admin/leads'],
      ['GET', '/api/admin/security-events'],
      ['GET', '/api/waitlist/stats'],
    ] as Array<[string, string, unknown?]>) {
      const res = await reqJson(baseUrl, path, {
        method,
        headers: { Authorization: `Bearer ${finance.token}` },
        body,
      });
      assert.equal(res.status, 403, `FINANCE must be denied 403 on ${method} ${path}, got ${res.status}`);
    }

    // 3. TRANSACTION_REVIEW without LOAN_REVIEW is denied 403 on admin loans
    const txOnlyLoans = await reqJson(baseUrl, '/api/admin/loans/portfolio', {
      headers: { Authorization: `Bearer ${txReviewOnly.token}` },
    });
    assert.equal(txOnlyLoans.status, 403);
    assert.equal(txOnlyLoans.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    // 4. Restricted ADMIN without REPORT_EXPORT / LOAN_REVIEW cannot bypass via ADMIN role
    const rAdminExport = await reqJson(baseUrl, '/api/admin/leads/export', {
      headers: { Authorization: `Bearer ${restrictedAdmin.token}` },
    });
    assert.equal(rAdminExport.status, 403);
    assert.equal(rAdminExport.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    const rAdminSecExport = await reqJson(baseUrl, '/api/admin/security-events/export', {
      headers: { Authorization: `Bearer ${restrictedAdmin.token}` },
    });
    assert.equal(rAdminSecExport.status, 403);
    assert.equal(rAdminSecExport.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    // Restricted ADMIN retains LOAN_READ_ALL (can read portfolio) but WITHOUT LOAN_REVIEW is denied 403 on loan mutations
    const rAdminLoanApprove = await reqJson(baseUrl, '/api/admin/loans/loan_fake/approve', {
      method: 'POST',
      headers: { Authorization: `Bearer ${restrictedAdmin.token}` },
      body: {},
    });
    assert.equal(rAdminLoanApprove.status, 403);
    assert.equal(rAdminLoanApprove.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    // 5. SUPER_ADMIN retains full authorized access across desks and exports
    for (const path of [
      '/api/admin/leads/export',
      '/api/admin/security-events/export',
      '/api/admin/loans/portfolio',
      '/api/admin/ledger/trial-balance',
      '/api/admin/kyc/queue',
      '/api/admin/wealth/enrollments',
    ]) {
      const res = await reqJson(baseUrl, path, {
        headers: { Authorization: `Bearer ${superAdmin.token}` },
      });
      assert.equal(res.status, 200, `SUPER_ADMIN expected 200 on ${path}, got ${res.status}`);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-D Audit: x-session-id strict precedence blocks cookie CSRF-exemption bypass on admin mutations and enforces cookie/Bearer parity', async () => {
  const { server, baseUrl } = await startNodeServer();

  try {
    const suffix = `${Date.now()}_csrf_prec`;
    const customer = await registerBearerUser(baseUrl, `cust.${suffix}@example.com`, 'Ada', 'User');
    const financeEmail = `fin.${suffix}@example.com`;
    const financeBearer = await registerBearerUser(baseUrl, financeEmail, 'Femi', 'Finance');
    await setRolesForUser(financeBearer.userId, [UserRole.FINANCE]);

    const walletId = await completeTier1AndProvisionWallet(baseUrl, customer.token);
    const financeCookie = await loginCookieUser(baseUrl, financeEmail);

    // 1. Cookie admin mutation WITHOUT X-CSRF-Token is blocked (403 CSRF_TOKEN_MISSING)
    const noCsrf = await reqJson(baseUrl, '/api/admin/ledger/settlement/credit', {
      method: 'POST',
      headers: {
        Cookie: financeCookie.cookie,
        Origin: baseUrl,
        'Sec-Fetch-Site': 'same-origin',
      },
      body: { accountId: walletId, amountNgn: '1000', narration: 'Missing CSRF' },
    });
    assert.equal(noCsrf.status, 403);
    assert.equal(noCsrf.json.error.code, 'CSRF_TOKEN_MISSING');

    // 2. Forged x-session-id + valid admin bf_session cookie (attempting to skip CSRF and fall back to cookie)
    //    MUST be rejected (401) — never fall back to cookie!
    const prevKey = process.env.ADMIN_API_KEY;
    process.env.ADMIN_API_KEY = 'TestAdminKeyForAudit_2026_Secret!';
    try {
      const bypassAttempt = await reqJson(baseUrl, '/api/admin/ledger/settlement/credit', {
        method: 'POST',
        headers: {
          Cookie: financeCookie.cookie,
          'x-session-id': 'forged-header-no-csrf',
        },
        body: { accountId: walletId, amountNgn: '1000', narration: 'CSRF bypass attempt' },
      });
      assert.equal(
        bypassAttempt.status,
        401,
        `Expected 401 when x-session-id is invalid alongside admin cookie, got ${bypassAttempt.status}`
      );

      // Even a sess_-prefixed invalid x-session-id must NEVER fall back to cookie
      const sessBypassAttempt = await reqJson(baseUrl, '/api/admin/ledger/settlement/credit', {
        method: 'POST',
        headers: {
          Cookie: financeCookie.cookie,
          'x-session-id': 'sess_invalid_token_value',
        },
        body: { accountId: walletId, amountNgn: '1000', narration: 'sess_ CSRF bypass attempt' },
      });
      assert.equal(sessBypassAttempt.status, 401);
    } finally {
      if (prevKey === undefined) delete process.env.ADMIN_API_KEY;
      else process.env.ADMIN_API_KEY = prevKey;
    }

    // 3. Valid cookie session + matching X-CSRF-Token succeeds on admin mutation
    const validCookieCredit = await reqJson(baseUrl, '/api/admin/ledger/settlement/credit', {
      method: 'POST',
      headers: {
        Cookie: financeCookie.cookie,
        'X-CSRF-Token': financeCookie.csrfToken,
        Origin: baseUrl,
        'Sec-Fetch-Site': 'same-origin',
      },
      body: { accountId: walletId, amountNgn: '2500', narration: 'Valid cookie settlement' },
    });
    assert.equal(validCookieCredit.status, 201, JSON.stringify(validCookieCredit.json));

    // 4. Valid Bearer session parity succeeds without CSRF header
    const validBearerCredit = await reqJson(baseUrl, '/api/admin/ledger/settlement/credit', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${financeBearer.token}`,
      },
      body: { accountId: walletId, amountNgn: '1500', narration: 'Valid bearer settlement' },
    });
    assert.equal(validBearerCredit.status, 201, JSON.stringify(validBearerCredit.json));

    // 5. Valid x-session-id carrying a real bearer token also works on admin routes
    const validXSessionId = await reqJson(baseUrl, '/api/admin/ledger/trial-balance', {
      headers: { 'x-session-id': financeBearer.token },
    });
    assert.equal(validXSessionId.status, 200);

    // 6. Cookie session for CUSTOMER on admin desk receives 403 AND does NOT clear customer's cookie
    const custCookie = await loginCookieUser(baseUrl, `cust.${suffix}@example.com`);
    const custOnAdmin = await reqJson(baseUrl, '/api/admin/ledger/trial-balance', {
      headers: { Cookie: custCookie.cookie },
    });
    assert.equal(custOnAdmin.status, 403);
    assert.equal(extractSetCookiePair(custOnAdmin.headers), null);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-D Audit: Production Super Admin bootstrap fails closed without ADMIN_API_KEY, mass-assignment blocked, and maintenance secrets isolated', async () => {
  const { server, baseUrl } = await startNodeServer();

  try {
    const suffix = `${Date.now()}_esc`;

    // 1. Mass-assignment on register and profile update cannot escalate roles or permissions
    const attacker = await registerBearerUser(baseUrl, `esc.${suffix}@example.com`, 'Eve', 'Test', {
      roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN],
      permissions: Object.values(Permission),
      status: UserStatus.ACTIVE,
    });
    assert.deepEqual(attacker.user.roles, [UserRole.CUSTOMER]);

    const patchRes = await reqJson(baseUrl, '/api/auth/profile', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${attacker.token}` },
      body: {
        firstName: 'Evelyn',
        roles: [UserRole.SUPER_ADMIN],
        permissions: [Permission.ADMIN_MANAGE, Permission.TRANSACTION_REVIEW],
        status: UserStatus.ACTIVE,
      },
    });
    assert.equal(patchRes.status, 200);
    const patchedProfile = patchRes.json.data.user || patchRes.json.data;
    assert.deepEqual(patchedProfile.roles, [UserRole.CUSTOMER]);
    assert.equal(patchedProfile.permissions.includes(Permission.ADMIN_MANAGE), false);

    // 2. Production/Vercel context without ADMIN_API_KEY fails closed (503 ADMIN_UNCONFIGURED) on admin-bootstrap
    const prevVercel = process.env.VERCEL;
    const prevAdminKey = process.env.ADMIN_API_KEY;
    process.env.VERCEL = '1';
    delete process.env.ADMIN_API_KEY;
    try {
      const statusRes = await reqJson(baseUrl, '/api/auth/admin-bootstrap/status');
      assert.equal(statusRes.status, 200);
      assert.equal(statusRes.headers.get('cache-control'), 'no-store, private');
      assert.equal(statusRes.json.data.available, false);
      assert.equal(statusRes.json.data.requiresAdminKey, true);

      const claimRes = await reqJson(baseUrl, '/api/auth/admin-bootstrap', {
        method: 'POST',
        body: {
          firstName: 'Rogue',
          lastName: 'Actor',
          email: `rogue.${suffix}@example.com`,
          phone: '+2348099999999',
          password: 'RoguePassword2026!',
          confirmPassword: 'RoguePassword2026!',
        },
      });
      assert.equal(claimRes.status, 503);
      assert.equal(claimRes.json.error.code, 'ADMIN_UNCONFIGURED');
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevAdminKey === undefined) delete process.env.ADMIN_API_KEY;
      else process.env.ADMIN_API_KEY = prevAdminKey;
    }

    // 3. Internal maintenance route rejects ADMIN_API_KEY and SUPER_ADMIN Bearer tokens
    const superUser = await registerBearerUser(baseUrl, `sup.${suffix}@example.com`, 'Super', 'One');
    await setRolesForUser(superUser.userId, [UserRole.SUPER_ADMIN]);
    const prevCron = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'SuperLongDedicatedCronSecret_2026_Value!';
    try {
      const withSuperToken = await reqJson(baseUrl, '/api/internal/maintenance/rate-limits/prune', {
        method: 'POST',
        headers: { Authorization: `Bearer ${superUser.token}` },
      });
      assert.equal(withSuperToken.status, 401);

      const withAdminKey = await reqJson(baseUrl, '/api/internal/maintenance/rate-limits/prune', {
        method: 'POST',
        headers: { 'x-admin-key': 'TestAdminKey_2026!' },
      });
      assert.equal(withAdminKey.status, 401);
    } finally {
      if (prevCron === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevCron;
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-D Audit: Loan statements enforce LOAN_READ_OWN and Customer A vs Customer B ownership isolation holds across domains', async () => {
  const { server, baseUrl } = await startNodeServer();

  try {
    const suffix = `${Date.now()}_iso`;
    const custA = await registerBearerUser(baseUrl, `custa.${suffix}@example.com`, 'Amaka', 'Alpha');
    const custB = await registerBearerUser(baseUrl, `custb.${suffix}@example.com`, 'Bola', 'Beta');
    const merchant = await registerBearerUser(baseUrl, `merch.${suffix}@example.com`, 'Musa', 'Merchant');
    await setRolesForUser(merchant.userId, [UserRole.MERCHANT]);

    await completeTier1AndProvisionWallet(baseUrl, custA.token);
    await completeTier1AndProvisionWallet(baseUrl, custB.token);
    await completeTier1AndProvisionWallet(baseUrl, merchant.token);

    // Customer A creates a loan, a savings vault, a saved biller, a KYC document, and a notification
    const loanRes = await reqJson(baseUrl, '/api/loans/apply', {
      method: 'POST',
      headers: { Authorization: `Bearer ${custA.token}` },
      body: {
        productCode: 'PERSONAL_FLEX',
        principalNgn: 30000,
        tenorMonths: 2,
        monthlyIncomeNgn: 250000,
        employmentStatus: 'EMPLOYED',
        purpose: 'Working capital',
      },
    });
    assert.equal(loanRes.status, 201);
    const loanId = loanRes.json.data.loan.id as string;

    const vaultRes = await reqJson(baseUrl, '/api/savings/vaults', {
      method: 'POST',
      headers: { Authorization: `Bearer ${custA.token}` },
      body: {
        name: 'Emergency Reserve',
        vaultType: 'FLEXIBLE',
        targetNgn: 100000,
      },
    });
    assert.equal(vaultRes.status, 201);
    const vaultId = vaultRes.json.data.vault.id as string;

    const savedBillerRes = await reqJson(baseUrl, '/api/bills/saved', {
      method: 'POST',
      headers: { Authorization: `Bearer ${custA.token}` },
      body: {
        billerCode: 'MTN_AIRTIME',
        customerIdentifier: '08031234567',
        nickname: 'My MTN',
      },
    });
    assert.equal(savedBillerRes.status, 201);
    const savedBillerId = (savedBillerRes.json.data.savedBiller?.id || savedBillerRes.json.data.id) as string;
    assert.ok(savedBillerId);

    const kycDocRes = await reqJson(baseUrl, '/api/kyc/documents', {
      method: 'POST',
      headers: { Authorization: `Bearer ${custA.token}` },
      body: {
        documentType: 'NATIONAL_ID',
        fileName: 'nin-slip.png',
        mimeType: 'image/png',
        base64Data: Buffer.from([
          0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
        ]).toString('base64'),
      },
    });
    assert.equal(kycDocRes.status, 201);
    const kycDocId = (kycDocRes.json.data.document?.id || kycDocRes.json.data.id) as string;
    assert.ok(kycDocId);

    const notif = await customerNotificationStore.dispatch({
      userId: custA.userId,
      category: NotificationCategory.SECURITY,
      severity: NotificationSeverity.INFO,
      title: 'Private Alert',
      message: 'Only Customer A should see or mark this read.',
    });
    assert.ok(notif, 'Expected notification to be dispatched for Customer A');

    // 1. MERCHANT (TRANSACTION_READ_OWN without LOAN_READ_OWN) denied 403 on loan statements
    const merchLoanStmt = await reqJson(baseUrl, `/api/statements/loans/${loanId}`, {
      headers: { Authorization: `Bearer ${merchant.token}` },
    });
    assert.equal(merchLoanStmt.status, 403);
    assert.equal(merchLoanStmt.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    const merchLoanCsv = await reqJson(baseUrl, `/api/statements/loans/${loanId}/csv`, {
      headers: { Authorization: `Bearer ${merchant.token}` },
    });
    assert.equal(merchLoanCsv.status, 403);
    assert.equal(merchLoanCsv.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    // MERCHANT still allowed on wallet statement
    const merchWalletStmt = await reqJson(baseUrl, '/api/statements/wallet', {
      headers: { Authorization: `Bearer ${merchant.token}` },
    });
    assert.equal(merchWalletStmt.status, 200);

    // Customer A can access own loan statement and CSV
    const ownLoanStmt = await reqJson(baseUrl, `/api/statements/loans/${loanId}`, {
      headers: { Authorization: `Bearer ${custA.token}` },
    });
    assert.equal(ownLoanStmt.status, 200);
    const ownLoanCsv = await reqJson(baseUrl, `/api/statements/loans/${loanId}/csv`, {
      headers: { Authorization: `Bearer ${custA.token}` },
    });
    assert.equal(ownLoanCsv.status, 200);

    // 2. Customer B cannot read or mutate ANY of Customer A's resources
    assert.equal(
      (await reqJson(baseUrl, `/api/loans/${loanId}`, { headers: { Authorization: `Bearer ${custB.token}` } })).status,
      404
    );
    assert.equal(
      (
        await reqJson(baseUrl, `/api/loans/${loanId}/repay`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${custB.token}` },
          body: { amountNgn: 1000 },
        })
      ).status,
      404
    );
    assert.equal(
      (
        await reqJson(baseUrl, `/api/statements/loans/${loanId}`, {
          headers: { Authorization: `Bearer ${custB.token}` },
        })
      ).status,
      404
    );
    assert.equal(
      (
        await reqJson(baseUrl, `/api/statements/loans/${loanId}/csv`, {
          headers: { Authorization: `Bearer ${custB.token}` },
        })
      ).status,
      404
    );
    assert.equal(
      (
        await reqJson(baseUrl, `/api/savings/vaults/${vaultId}/deposit`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${custB.token}` },
          body: { amountNgn: 1000 },
        })
      ).status,
      404
    );
    assert.equal(
      (
        await reqJson(baseUrl, `/api/savings/vaults/${vaultId}/withdraw`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${custB.token}` },
          body: { amountNgn: 1000 },
        })
      ).status,
      404
    );
    assert.equal(
      (
        await reqJson(baseUrl, `/api/savings/vaults/${vaultId}/close`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${custB.token}` },
          body: {},
        })
      ).status,
      404
    );
    assert.equal(
      (
        await reqJson(baseUrl, `/api/bills/saved/${savedBillerId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${custB.token}` },
        })
      ).status,
      404
    );
    assert.equal(
      (
        await reqJson(baseUrl, `/api/kyc/documents/${kycDocId}`, {
          headers: { Authorization: `Bearer ${custB.token}` },
        })
      ).status,
      404
    );
    assert.equal(
      (
        await reqJson(baseUrl, `/api/notifications/${notif.id}/read`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${custB.token}` },
        })
      ).status,
      404
    );
    const custASessionsRes = await reqJson(baseUrl, '/api/auth/sessions', {
      headers: { Authorization: `Bearer ${custA.token}` },
    });
    assert.equal(custASessionsRes.status, 200);
    const custAPublicSessionId = custASessionsRes.json.data[0]?.sessionId as string;
    assert.ok(custAPublicSessionId);

    assert.equal(
      (
        await reqJson(baseUrl, `/api/auth/sessions/${custAPublicSessionId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${custB.token}` },
        })
      ).status,
      404
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-D Audit: adminAuth fails closed with 503 on DB outage and 423 on locked admin accounts (clearing stale cookies)', async () => {
  const { server, baseUrl } = await startNodeServer();

  try {
    const suffix = `${Date.now()}_failclosed`;
    const adminEmail = `adm.${suffix}@example.com`;
    const adminBearer = await registerBearerUser(baseUrl, adminEmail, 'Kemi', 'Admin');
    await setRolesForUser(adminBearer.userId, [UserRole.ADMIN]);
    const adminCookie = await loginCookieUser(baseUrl, adminEmail);

    // 1. Auth backend outage -> 503 AUTH_BACKEND_UNAVAILABLE (not 500)
    userStore.setSessionDbErrorForTests(new Error('Simulated PostgreSQL outage'));
    try {
      const outageLeads = await reqJson(baseUrl, '/api/admin/leads', {
        headers: { Authorization: `Bearer ${adminBearer.token}` },
      });
      assert.equal(outageLeads.status, 503);
      assert.equal(outageLeads.json.error.code, 'AUTH_BACKEND_UNAVAILABLE');

      const outageLedger = await reqJson(baseUrl, '/api/admin/ledger/trial-balance', {
        headers: { Cookie: adminCookie.cookie },
      });
      assert.equal(outageLedger.status, 503);
      assert.equal(outageLedger.json.error.code, 'AUTH_BACKEND_UNAVAILABLE');
    } finally {
      userStore.setSessionDbErrorForTests(null);
    }

    // 2. Locked admin account -> 423 ACCOUNT_LOCKED and clears session cookie
    const adminEntity = await userStore.findById(adminBearer.userId);
    assert.ok(adminEntity);
    adminEntity.status = UserStatus.LOCKED;
    adminEntity.lockedUntil = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const lockedRes = await reqJson(baseUrl, '/api/admin/leads', {
      headers: { Cookie: adminCookie.cookie },
    });
    assert.equal(lockedRes.status, 423);
    assert.equal(lockedRes.json.error.code, 'ACCOUNT_LOCKED');
    const cleared = extractSetCookiePair(lockedRes.headers);
    assert.ok(
      cleared === `${SESSION_COOKIE_NAME}=` ||
        (lockedRes.headers.get('set-cookie') || '').includes('Max-Age=0'),
      'Expected locked admin cookie to be cleared'
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-D Audit: Vercel handler (/api/index?bfpath=...) preserves identical RBAC and CSRF enforcement parity with Node', async () => {
  const { server, baseUrl } = await startVercelServer();

  try {
    const suffix = `${Date.now()}_vercel`;
    const customer = await registerBearerUser(baseUrl, `vcust.${suffix}@example.com`, 'Vee', 'Cust');
    const compliance = await registerBearerUser(baseUrl, `vcomp.${suffix}@example.com`, 'Vee', 'Comp');
    const financeEmail = `vfin.${suffix}@example.com`;
    const finance = await registerBearerUser(baseUrl, financeEmail, 'Vee', 'Fin');
    await setRolesForUser(compliance.userId, [UserRole.COMPLIANCE]);
    await setRolesForUser(finance.userId, [UserRole.FINANCE]);

    const financeCookie = await loginCookieUser(baseUrl, financeEmail);

    const prevKey = process.env.ADMIN_API_KEY;
    process.env.ADMIN_API_KEY = 'VercelParityKey_2026_Secret!';
    try {
      // Unauthenticated -> 401 via bfpath rewrite
      const unauth = await reqJson(baseUrl, '/api/index?bfpath=admin/ledger/trial-balance');
      assert.equal(unauth.status, 401);

      // COMPLIANCE allowed read-only 200 on ledger GET and security events, denied 403 on ledger mutations via bfpath rewrite
      const compLedgerRead = await reqJson(baseUrl, '/api/index?bfpath=admin/ledger/trial-balance', {
        headers: { Authorization: `Bearer ${compliance.token}` },
      });
      assert.equal(compLedgerRead.status, 200);

      const compLedgerMut = await reqJson(baseUrl, '/api/index?bfpath=admin/ledger/settlement/credit', {
        method: 'POST',
        headers: { Authorization: `Bearer ${compliance.token}` },
        body: { accountId: 'acc_fake', amountNgn: '100', narration: 'Unauthorized' },
      });
      assert.equal(compLedgerMut.status, 403);
      assert.equal(compLedgerMut.json.error.code, 'INSUFFICIENT_PERMISSIONS');

      const compSecEvents = await reqJson(baseUrl, '/api/index?bfpath=admin/security-events', {
        headers: { Authorization: `Bearer ${compliance.token}` },
      });
      assert.equal(compSecEvents.status, 200);

      // COMPLIANCE allowed 200 on KYC via bfpath rewrite
      const compKyc = await reqJson(baseUrl, '/api/index?bfpath=admin/kyc/queue', {
        headers: { Authorization: `Bearer ${compliance.token}` },
      });
      assert.equal(compKyc.status, 200);

      // FINANCE allowed 200 on ledger and loans, denied 403 on KYC via bfpath rewrite
      const finLedger = await reqJson(baseUrl, '/api/index?bfpath=admin/ledger/trial-balance', {
        headers: { Authorization: `Bearer ${finance.token}` },
      });
      assert.equal(finLedger.status, 200);
      const finKyc = await reqJson(baseUrl, '/api/index?bfpath=admin/kyc/queue', {
        headers: { Authorization: `Bearer ${finance.token}` },
      });
      assert.equal(finKyc.status, 403);

      // CUSTOMER denied 403 on admin leads via bfpath rewrite
      const custLeads = await reqJson(baseUrl, '/api/index?bfpath=admin/leads', {
        headers: { Authorization: `Bearer ${customer.token}` },
      });
      assert.equal(custLeads.status, 403);

      // Forged x-session-id + admin cookie fails closed (401) via bfpath rewrite
      const bypass = await reqJson(baseUrl, '/api/index?bfpath=admin/ledger/settlement/credit', {
        method: 'POST',
        headers: {
          Cookie: financeCookie.cookie,
          'x-session-id': 'forged-vercel-bypass',
        },
        body: { accountId: 'acc_fake', amountNgn: '100', narration: 'Bypass' },
      });
      assert.equal(bypass.status, 401);
    } finally {
      if (prevKey === undefined) delete process.env.ADMIN_API_KEY;
      else process.env.ADMIN_API_KEY = prevKey;
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
