import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { createApp } from '../app';
import { userStore } from '../services/userStore';
import { RbacService } from '../services/rbacService';
import { Permission, UserRole } from '../types/auth';
import { resolvePrimaryRoleLabel } from '../middleware/adminAuth';
import {
  API_CONTENT_SECURITY_POLICY,
  HSTS_VALUE,
  PERMISSIONS_POLICY_VALUE,
  REFERRER_POLICY_VALUE,
  buildDocumentContentSecurityPolicy,
  securityHeadersMiddleware,
} from '../middleware/securityHeaders';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'console';
process.env.ADMIN_API_KEY = 'test-p0d-rbac-security-headers-2026';

async function startServer() {
  const app = createApp();
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

async function reqJson(
  baseUrl: string,
  routePath: string,
  options?: { method?: string; body?: unknown; headers?: Record<string, string> }
) {
  const res = await fetch(`${baseUrl}${routePath}`, {
    method: options?.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as any;
  return { status: res.status, headers: res.headers, json };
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

  const reg = await reqJson(baseUrl, '/api/auth/register', {
    method: 'POST',
    headers,
    body: {
      firstName,
      lastName,
      email,
      phone: '+2348035557701',
      password: 'StrongPassword#2026',
      confirmPassword: 'StrongPassword#2026',
      termsAccepted: true,
    },
  });
  assert.equal(reg.status, 201, `Register failed for ${email}: ${JSON.stringify(reg.json)}`);

  const setCookie = reg.headers.get('set-cookie') || '';
  const cookiePair = setCookie.split(';')[0] || '';

  return {
    userId: reg.json.data.user.id as string,
    token: (reg.json.data.session?.sessionId as string | undefined) || '',
    csrfToken: (reg.json.data.csrfToken as string | undefined) || '',
    cookie: cookiePair,
    email,
  };
}

async function setRolesForUser(userId: string, roles: UserRole[], customPermissions?: Permission[]) {
  const entity = await userStore.findById(userId);
  assert.ok(entity, `User ${userId} must exist`);
  entity.roles = [...roles];
  entity.permissions = customPermissions
    ? [...customPermissions]
    : RbacService.getPermissionsForRoles(roles);
  return entity;
}

async function completeTier1AndProvisionWallet(baseUrl: string, token: string) {
  const kyc = await reqJson(baseUrl, '/api/kyc/tier-1', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: {
      dateOfBirth: '1992-05-10',
      gender: 'FEMALE',
      residentialAddress: '10 Victoria Island Way, Lagos',
      city: 'Lagos',
      state: 'Lagos',
      nationality: 'NG',
      occupation: 'Product Engineer',
      sourceOfFunds: 'Salary',
    },
  });
  assert.equal(kyc.status, 200);

  const prov = await reqJson(baseUrl, '/api/wallet/provision', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(prov.status, 201);
}

test('P0-D: Loan RBAC boundaries — loan permissions separated from transaction permissions and cross-user isolation', async () => {
  const { server, baseUrl } = await startServer();

  try {
    const suffix = Date.now();
    const customer = await registerUser(baseUrl, `cust.p0d.loan.${suffix}@example.com`, 'Tolu', 'Ade');
    const otherCustomer = await registerUser(baseUrl, `other.p0d.loan.${suffix}@example.com`, 'Dami', 'Ojo');
    const merchant = await registerUser(baseUrl, `merch.p0d.loan.${suffix}@example.com`, 'Musa', 'Shop');
    const loanReadOnly = await registerUser(baseUrl, `readonly.p0d.loan.${suffix}@example.com`, 'Sade', 'Read');

    // MERCHANT has TRANSACTION_READ_OWN + TRANSACTION_INITIATE, but NO LOAN_* permissions
    await setRolesForUser(merchant.userId, [UserRole.MERCHANT]);
    // User with LOAN_READ_OWN only (no LOAN_APPLY, no TRANSACTION_INITIATE)
    await setRolesForUser(loanReadOnly.userId, [UserRole.CUSTOMER], [Permission.LOAN_READ_OWN]);

    await completeTier1AndProvisionWallet(baseUrl, customer.token);
    await completeTier1AndProvisionWallet(baseUrl, otherCustomer.token);

    // 1. Customer submits a valid loan application
    const applyRes = await reqJson(baseUrl, '/api/loans/apply', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customer.token}` },
      body: {
        productCode: 'PERSONAL_FLEX',
        principalNgn: 50000,
        tenorMonths: 3,
        monthlyIncomeNgn: 250000,
        employmentStatus: 'EMPLOYED',
        purpose: 'Workstation hardware purchase',
      },
    });
    assert.equal(applyRes.status, 201, `Customer apply failed: ${JSON.stringify(applyRes.json)}`);
    const loanId = applyRes.json.data.loan.id as string;

    // 2. Customer can inspect own loan, but another customer cannot read or repay it
    const ownRead = await reqJson(baseUrl, `/api/loans/${loanId}`, {
      headers: { Authorization: `Bearer ${customer.token}` },
    });
    assert.equal(ownRead.status, 200);
    assert.equal(ownRead.json.data.id, loanId);

    const crossRead = await reqJson(baseUrl, `/api/loans/${loanId}`, {
      headers: { Authorization: `Bearer ${otherCustomer.token}` },
    });
    assert.equal(crossRead.status, 404);

    const crossRepay = await reqJson(baseUrl, `/api/loans/${loanId}/repay`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${otherCustomer.token}` },
      body: { amountNgn: 5000 },
    });
    assert.equal(crossRepay.status, 404);

    // 3. Transaction permissions alone (MERCHANT) MUST NOT grant access to any loan endpoint
    const merchOverview = await reqJson(baseUrl, '/api/loans/overview', {
      headers: { Authorization: `Bearer ${merchant.token}` },
    });
    assert.equal(merchOverview.status, 403);
    assert.equal(merchOverview.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    const merchQuote = await reqJson(baseUrl, '/api/loans/quote', {
      method: 'POST',
      headers: { Authorization: `Bearer ${merchant.token}` },
      body: { productCode: 'PERSONAL_FLEX', principalNgn: 50000, tenorMonths: 3 },
    });
    assert.equal(merchQuote.status, 403);
    assert.equal(merchQuote.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    const merchApply = await reqJson(baseUrl, '/api/loans/apply', {
      method: 'POST',
      headers: { Authorization: `Bearer ${merchant.token}` },
      body: {
        productCode: 'PERSONAL_FLEX',
        principalNgn: 50000,
        tenorMonths: 3,
        monthlyIncomeNgn: 250000,
        employmentStatus: 'EMPLOYED',
        purpose: 'Unauthorized merchant loan attempt',
      },
    });
    assert.equal(merchApply.status, 403);
    assert.equal(merchApply.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    const merchDetail = await reqJson(baseUrl, `/api/loans/${loanId}`, {
      headers: { Authorization: `Bearer ${merchant.token}` },
    });
    assert.equal(merchDetail.status, 403);
    assert.equal(merchDetail.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    const merchRepay = await reqJson(baseUrl, `/api/loans/${loanId}/repay`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${merchant.token}` },
      body: { amountNgn: 1000 },
    });
    assert.equal(merchRepay.status, 403);
    assert.equal(merchRepay.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    // 4. LOAN_READ_OWN alone allows overview & quote, but denies apply & repay
    const roOverview = await reqJson(baseUrl, '/api/loans/overview', {
      headers: { Authorization: `Bearer ${loanReadOnly.token}` },
    });
    assert.equal(roOverview.status, 200);

    const roQuote = await reqJson(baseUrl, '/api/loans/quote', {
      method: 'POST',
      headers: { Authorization: `Bearer ${loanReadOnly.token}` },
      body: { productCode: 'PERSONAL_FLEX', principalNgn: 50000, tenorMonths: 3 },
    });
    assert.equal(roQuote.status, 200);

    const roApply = await reqJson(baseUrl, '/api/loans/apply', {
      method: 'POST',
      headers: { Authorization: `Bearer ${loanReadOnly.token}` },
      body: {
        productCode: 'PERSONAL_FLEX',
        principalNgn: 50000,
        tenorMonths: 3,
        monthlyIncomeNgn: 250000,
        employmentStatus: 'EMPLOYED',
        purpose: 'Read-only user attempting apply',
      },
    });
    assert.equal(roApply.status, 403);
    assert.equal(roApply.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    const roRepay = await reqJson(baseUrl, `/api/loans/${loanId}/repay`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${loanReadOnly.token}` },
      body: { amountNgn: 1000 },
    });
    assert.equal(roRepay.status, 403);
    assert.equal(roRepay.json.error.code, 'INSUFFICIENT_PERMISSIONS');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-D: Admin loan review enforces LOAN_REVIEW (denies TRANSACTION_REVIEW-only roles with 403) and fixes finance role label', async () => {
  const { server, baseUrl } = await startServer();

  try {
    const suffix = Date.now();
    const borrower = await registerUser(baseUrl, `borrower.p0d.${suffix}@example.com`, 'Kola', 'Babs');
    const complianceOfficer = await registerUser(baseUrl, `comp.p0d.${suffix}@example.com`, 'Ngozi', 'Comp');
    const supportAgent = await registerUser(baseUrl, `supp.p0d.${suffix}@example.com`, 'Tunde', 'Support');
    const financeOfficer = await registerUser(baseUrl, `fin.p0d.${suffix}@example.com`, 'Yemi', 'Finance');
    const adminOfficer = await registerUser(baseUrl, `adm.p0d.${suffix}@example.com`, 'Ayo', 'Admin');

    // COMPLIANCE has KYC_REVIEW + TRANSACTION_READ_ALL (NOT TRANSACTION_REVIEW or LOAN_REVIEW)
    await setRolesForUser(complianceOfficer.userId, [UserRole.COMPLIANCE]);
    // SUPPORT has LOAN_READ_ALL, NOT LOAN_REVIEW
    await setRolesForUser(supportAgent.userId, [UserRole.SUPPORT]);
    // FINANCE has LOAN_REVIEW + TRANSACTION_REVIEW
    await setRolesForUser(financeOfficer.userId, [UserRole.FINANCE]);
    // ADMIN has ADMIN role + LOAN_REVIEW
    await setRolesForUser(adminOfficer.userId, [UserRole.ADMIN]);

    await completeTier1AndProvisionWallet(baseUrl, borrower.token);
    const applyRes = await reqJson(baseUrl, '/api/loans/apply', {
      method: 'POST',
      headers: { Authorization: `Bearer ${borrower.token}` },
      body: {
        productCode: 'PERSONAL_FLEX',
        principalNgn: 40000,
        tenorMonths: 2,
        monthlyIncomeNgn: 250000,
        employmentStatus: 'EMPLOYED',
        purpose: 'Inventory restock',
      },
    });
    assert.equal(applyRes.status, 201);
    const loanId = applyRes.json.data.loan.id as string;

    // 1. Unauthenticated request returns 401
    const unauth = await reqJson(baseUrl, '/api/admin/loans/portfolio');
    assert.equal(unauth.status, 401);

    // 2. COMPLIANCE (TRANSACTION_REVIEW only) MUST be denied 403 on all admin loan review endpoints
    for (const [method, endpoint, body] of [
      ['POST', '/api/admin/loans/auth/verify', {}],
      ['GET', '/api/admin/loans/portfolio', undefined],
      ['GET', `/api/admin/loans/${loanId}`, undefined],
      ['POST', `/api/admin/loans/${loanId}/approve`, { decisionNotes: 'Unauthorized' }],
      ['POST', `/api/admin/loans/${loanId}/reject`, { reason: 'Unauthorized attempt' }],
    ] as const) {
      const res = await reqJson(baseUrl, endpoint, {
        method,
        headers: { Authorization: `Bearer ${complianceOfficer.token}` },
        body,
      });
      assert.equal(
        res.status,
        403,
        `Expected 403 for COMPLIANCE on ${method} ${endpoint}, got ${res.status}: ${JSON.stringify(res.json)}`
      );
      assert.equal(res.json.error.code, 'INSUFFICIENT_PERMISSIONS');
    }

    // 3. SUPPORT (LOAN_READ_ALL only) may read portfolio (200) but MUST be denied 403 on loan underwriting review mutations
    const suppPortfolio = await reqJson(baseUrl, '/api/admin/loans/portfolio', {
      headers: { Authorization: `Bearer ${supportAgent.token}` },
    });
    assert.equal(suppPortfolio.status, 200);

    const suppApprove = await reqJson(baseUrl, `/api/admin/loans/${loanId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${supportAgent.token}` },
      body: {},
    });
    assert.equal(suppApprove.status, 403);
    assert.equal(suppApprove.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    const custApprove = await reqJson(baseUrl, `/api/admin/loans/${loanId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${borrower.token}` },
      body: {},
    });
    assert.equal(custApprove.status, 403);

    // 4. COMPLIANCE still retains intended access to KYC and Compliance Wealth oversight
    const compKycVerify = await reqJson(baseUrl, '/api/admin/kyc/auth/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${complianceOfficer.token}` },
      body: {},
    });
    assert.equal(compKycVerify.status, 200);
    assert.equal(compKycVerify.json.data.role, 'COMPLIANCE');

    const compWealth = await reqJson(baseUrl, '/api/admin/wealth/enrollments', {
      headers: { Authorization: `Bearer ${complianceOfficer.token}` },
    });
    assert.equal(compWealth.status, 200);

    // 5. Finance-role label fallback fix: FINANCE returns role 'FINANCE' (NOT 'COMPLIANCE')
    const finLedgerVerify = await reqJson(baseUrl, '/api/admin/ledger/auth/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${financeOfficer.token}` },
      body: {},
    });
    assert.equal(finLedgerVerify.status, 200);
    assert.equal(finLedgerVerify.json.data.role, 'FINANCE');

    const finLoansVerify = await reqJson(baseUrl, '/api/admin/loans/auth/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${financeOfficer.token}` },
      body: {},
    });
    assert.equal(finLoansVerify.status, 200);
    assert.equal(finLoansVerify.json.data.role, 'FINANCE');

    // Unit verification of resolvePrimaryRoleLabel across combinations
    assert.equal(resolvePrimaryRoleLabel([UserRole.FINANCE]), 'FINANCE');
    assert.equal(resolvePrimaryRoleLabel([UserRole.CUSTOMER, UserRole.FINANCE], UserRole.FINANCE), 'FINANCE');
    assert.equal(resolvePrimaryRoleLabel([UserRole.COMPLIANCE, UserRole.FINANCE], UserRole.FINANCE), 'FINANCE');
    assert.equal(resolvePrimaryRoleLabel([UserRole.COMPLIANCE, UserRole.FINANCE], UserRole.COMPLIANCE), 'COMPLIANCE');
    assert.equal(resolvePrimaryRoleLabel([UserRole.ADMIN, UserRole.FINANCE], UserRole.FINANCE), 'ADMIN');
    assert.equal(resolvePrimaryRoleLabel([UserRole.SUPER_ADMIN, UserRole.FINANCE], UserRole.FINANCE), 'SUPER_ADMIN');

    // 6. FINANCE and ADMIN retain full loan review access
    const adminVerify = await reqJson(baseUrl, '/api/admin/loans/auth/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminOfficer.token}` },
      body: {},
    });
    assert.equal(adminVerify.status, 200);
    assert.equal(adminVerify.json.data.role, 'ADMIN');

    const finPortfolio = await reqJson(baseUrl, '/api/admin/loans/portfolio', {
      headers: { Authorization: `Bearer ${financeOfficer.token}` },
    });
    assert.equal(finPortfolio.status, 200);

    const finApprove = await reqJson(baseUrl, `/api/admin/loans/${loanId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${financeOfficer.token}` },
      body: { decisionNotes: 'Approved under LOAN_REVIEW permission.' },
    });
    assert.equal(finApprove.status, 200);
    assert.equal(finApprove.json.data.loan.status, 'ACTIVE');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-D: Wealth RBAC boundaries — WEALTH_READ_OWN vs WEALTH_MANAGE_OWN, cross-user isolation, and P0-C cookie+CSRF parity', async () => {
  const { server, baseUrl } = await startServer();

  try {
    const suffix = Date.now();
    const alice = await registerUser(baseUrl, `alice.p0d.w.${suffix}@example.com`, 'Alice', 'Wealth', {
      browserCookie: true,
    });
    const bob = await registerUser(baseUrl, `bob.p0d.w.${suffix}@example.com`, 'Bob', 'Other');
    const merchant = await registerUser(baseUrl, `merch.p0d.w.${suffix}@example.com`, 'Kemi', 'Merchant');
    const wealthReadOnly = await registerUser(baseUrl, `wro.p0d.w.${suffix}@example.com`, 'Femi', 'Viewer');

    // MERCHANT holds TRANSACTION_READ_OWN + TRANSACTION_INITIATE, NOT WEALTH_*
    await setRolesForUser(merchant.userId, [UserRole.MERCHANT]);
    // User with WEALTH_READ_OWN only (no WEALTH_MANAGE_OWN)
    await setRolesForUser(wealthReadOnly.userId, [UserRole.CUSTOMER], [Permission.WEALTH_READ_OWN]);

    // 1. MERCHANT (transaction permissions only) is denied 403 on ALL wealth read & mutation routes
    for (const [method, endpoint, body] of [
      ['GET', '/api/wealth/overview', undefined],
      ['GET', '/api/wealth/analytics?range=30D', undefined],
      [
        'PUT',
        '/api/wealth/suitability',
        {
          riskTolerance: 'MODERATE',
          investmentHorizon: 'MEDIUM_TERM',
          annualIncomeBand: '5M_TO_20M_NGN',
          sourceOfWealth: 'Commercial trading revenue',
          experienceLevel: 'INTERMEDIATE',
          pepDeclaration: false,
          sanctionsAttested: true,
        },
      ],
      [
        'POST',
        '/api/wealth/enrollments',
        {
          programCode: 'MULTI_CURRENCY_FX',
          intendedMonthlyVolumeBand: '1M_TO_5M_NGN',
          fundingCurrencyPreference: 'USD',
          objectives: 'Cross-border liquidity management',
          riskDisclosureAccepted: true,
        },
      ],
      ['POST', '/api/wealth/watchlist', { instrumentCode: 'USDC_REGULATED_VAULT' }],
      ['DELETE', '/api/wealth/watchlist/USDC_REGULATED_VAULT', undefined],
    ] as const) {
      const res = await reqJson(baseUrl, endpoint, {
        method,
        headers: { Authorization: `Bearer ${merchant.token}` },
        body,
      });
      assert.equal(res.status, 403, `Expected 403 for MERCHANT on ${method} ${endpoint}, got ${res.status}`);
      assert.equal(res.json.error.code, 'INSUFFICIENT_PERMISSIONS');
    }

    // 2. WEALTH_READ_OWN allows read endpoints, denies ALL mutations with 403
    const roOverview = await reqJson(baseUrl, '/api/wealth/overview', {
      headers: { Authorization: `Bearer ${wealthReadOnly.token}` },
    });
    assert.equal(roOverview.status, 200);

    const roAnalytics = await reqJson(baseUrl, '/api/wealth/analytics?range=7D', {
      headers: { Authorization: `Bearer ${wealthReadOnly.token}` },
    });
    assert.equal(roAnalytics.status, 200);

    const roSuitability = await reqJson(baseUrl, '/api/wealth/suitability', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${wealthReadOnly.token}` },
      body: {
        riskTolerance: 'MODERATE',
        investmentHorizon: 'MEDIUM_TERM',
        annualIncomeBand: '5M_TO_20M_NGN',
        sourceOfWealth: 'Salary income',
        experienceLevel: 'INTERMEDIATE',
        pepDeclaration: false,
        sanctionsAttested: true,
      },
    });
    assert.equal(roSuitability.status, 403);
    assert.equal(roSuitability.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    const roEnroll = await reqJson(baseUrl, '/api/wealth/enrollments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${wealthReadOnly.token}` },
      body: {
        programCode: 'MULTI_CURRENCY_FX',
        intendedMonthlyVolumeBand: '1M_TO_5M_NGN',
        fundingCurrencyPreference: 'USD',
        objectives: 'Global savings allocation',
        riskDisclosureAccepted: true,
      },
    });
    assert.equal(roEnroll.status, 403);
    assert.equal(roEnroll.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    const roWatchAdd = await reqJson(baseUrl, '/api/wealth/watchlist', {
      method: 'POST',
      headers: { Authorization: `Bearer ${wealthReadOnly.token}` },
      body: { instrumentCode: 'USDC_REGULATED_VAULT' },
    });
    assert.equal(roWatchAdd.status, 403);

    const roWatchDel = await reqJson(baseUrl, '/api/wealth/watchlist/USDC_REGULATED_VAULT', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${wealthReadOnly.token}` },
    });
    assert.equal(roWatchDel.status, 403);

    // 3. P0-C Cookie + CSRF parity on wealth mutations:
    // Missing CSRF token with HttpOnly cookie must be rejected 403 CSRF_TOKEN_MISSING
    assert.ok(alice.cookie.startsWith('bf_session='), 'Expected HttpOnly bf_session cookie');
    assert.ok(alice.csrfToken.length >= 32, 'Expected per-session CSRF token');

    const csrfMissing = await reqJson(baseUrl, '/api/wealth/suitability', {
      method: 'PUT',
      headers: {
        Cookie: alice.cookie,
        Origin: baseUrl,
      },
      body: {
        riskTolerance: 'GROWTH',
        investmentHorizon: 'LONG_TERM',
        annualIncomeBand: '20M_TO_50M_NGN',
        sourceOfWealth: 'Executive compensation',
        experienceLevel: 'EXPERIENCED',
        pepDeclaration: false,
        sanctionsAttested: true,
      },
    });
    assert.equal(csrfMissing.status, 403);
    assert.equal(csrfMissing.json.error.code, 'CSRF_TOKEN_MISSING');

    // Valid cookie + CSRF token succeeds
    const cookieSuitability = await reqJson(baseUrl, '/api/wealth/suitability', {
      method: 'PUT',
      headers: {
        Cookie: alice.cookie,
        Origin: baseUrl,
        'X-CSRF-Token': alice.csrfToken,
      },
      body: {
        riskTolerance: 'GROWTH',
        investmentHorizon: 'LONG_TERM',
        annualIncomeBand: '20M_TO_50M_NGN',
        sourceOfWealth: 'Executive compensation',
        experienceLevel: 'EXPERIENCED',
        pepDeclaration: false,
        sanctionsAttested: true,
      },
    });
    assert.equal(cookieSuitability.status, 200);

    const cookieWatch = await reqJson(baseUrl, '/api/wealth/watchlist', {
      method: 'POST',
      headers: {
        Cookie: alice.cookie,
        Origin: baseUrl,
        'X-CSRF-Token': alice.csrfToken,
      },
      body: { instrumentCode: 'USDC_REGULATED_VAULT', note: 'Alice private item' },
    });
    assert.equal(cookieWatch.status, 201);

    // 4. Cross-user wealth isolation: Bob cannot read Alice's wealth records even if passing userId query param
    const bobSpoofRead = await reqJson(
      baseUrl,
      `/api/wealth/overview?userId=${encodeURIComponent(alice.userId)}`,
      { headers: { Authorization: `Bearer ${bob.token}` } }
    );
    assert.equal(bobSpoofRead.status, 200);
    assert.equal(bobSpoofRead.json.data.investorProfile, null);
    assert.equal(bobSpoofRead.json.data.watchlist.length, 0);

    // Bob cannot delete Alice's watchlist item
    const bobDelAliceWatch = await reqJson(baseUrl, '/api/wealth/watchlist/USDC_REGULATED_VAULT', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(bobDelAliceWatch.status, 404);

    // Customer cannot access Compliance admin wealth queue (authenticated -> 403)
    const custAdminWealth = await reqJson(baseUrl, '/api/admin/wealth/enrollments', {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(custAdminWealth.status, 403);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-D: HTTP security headers and CSP policy on public, authenticated, API, and document routes', async () => {
  const { server, baseUrl } = await startServer();

  try {
    const suffix = Date.now();
    const user = await registerUser(baseUrl, `hdr.p0d.${suffix}@example.com`, 'Chika', 'Headers');

    // 1. Public API response headers
    const pubRes = await reqJson(baseUrl, '/api/health');
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(pubRes.headers.get('x-frame-options'), 'DENY');
    assert.equal(pubRes.headers.get('referrer-policy'), REFERRER_POLICY_VALUE);
    assert.equal(pubRes.headers.get('permissions-policy'), PERMISSIONS_POLICY_VALUE);
    assert.equal(pubRes.headers.get('content-security-policy'), API_CONTENT_SECURITY_POLICY);
    assert.equal(pubRes.headers.get('x-powered-by'), null);
    // HSTS MUST NOT be emitted in non-production environments (even if X-Forwarded-Proto: https is sent)
    assert.equal(pubRes.headers.get('strict-transport-security'), null);

    const devForwardedHttps = await reqJson(baseUrl, '/api/health', {
      headers: { 'X-Forwarded-Proto': 'https' },
    });
    assert.equal(devForwardedHttps.headers.get('strict-transport-security'), null);

    // 2. Authenticated API response headers
    const authRes = await reqJson(baseUrl, '/api/auth/session', {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    assert.equal(authRes.status, 200);
    assert.equal(authRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(authRes.headers.get('x-frame-options'), 'DENY');
    assert.equal(authRes.headers.get('referrer-policy'), REFERRER_POLICY_VALUE);
    assert.equal(authRes.headers.get('permissions-policy'), PERMISSIONS_POLICY_VALUE);
    assert.equal(authRes.headers.get('content-security-policy'), API_CONTENT_SECURITY_POLICY);

    // 3. Document CSP verification across dev, prod-HTTP, and prod-HTTPS
    const devCsp = buildDocumentContentSecurityPolicy({ isProduction: false, isHttps: false });
    assert.match(devCsp, /script-src 'self' 'unsafe-inline'/);
    assert.match(devCsp, /connect-src 'self' ws: wss:/);
    assert.doesNotMatch(devCsp, /unsafe-eval/);

    const prodHttpCsp = buildDocumentContentSecurityPolicy({ isProduction: true, isHttps: false });
    assert.match(prodHttpCsp, /script-src 'self';/);
    assert.doesNotMatch(prodHttpCsp, /script-src[^;]*unsafe-inline/);
    assert.doesNotMatch(prodHttpCsp, /unsafe-eval/);
    assert.match(prodHttpCsp, /style-src 'self' 'unsafe-inline' https:\/\/fonts\.googleapis\.com/);
    assert.match(prodHttpCsp, /font-src 'self' https:\/\/fonts\.gstatic\.com data:/);
    assert.match(prodHttpCsp, /img-src 'self' data: blob:/);
    assert.match(prodHttpCsp, /connect-src 'self';/);
    assert.match(prodHttpCsp, /frame-ancestors 'none'/);
    assert.doesNotMatch(prodHttpCsp, /upgrade-insecure-requests/);

    const prodHttpsCsp = buildDocumentContentSecurityPolicy({ isProduction: true, isHttps: true });
    assert.match(prodHttpsCsp, /upgrade-insecure-requests/);
    assert.match(prodHttpsCsp, /frame-ancestors 'none'/);

    // 4. Live Express middleware test for document routes in production (plain HTTP vs confirmed HTTPS)
    const docApp = express();
    docApp.set('trust proxy', 1);
    docApp.disable('x-powered-by');
    docApp.use(securityHeadersMiddleware);
    docApp.get('/', (_req, res) => {
      res.type('html').send('<!doctype html><html><body>ok</body></html>');
    });

    const docServer = docApp.listen(0);
    await new Promise<void>((resolve) => docServer.once('listening', () => resolve()));
    const docPort = (docServer.address() as AddressInfo).port;
    const prevNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';

      // Plain HTTP in production -> strict CSP & X-Frame-Options: DENY, but NO HSTS
      const plainProd = await fetch(`http://127.0.0.1:${docPort}/`);
      assert.equal(plainProd.status, 200);
      assert.equal(plainProd.headers.get('x-frame-options'), 'DENY');
      assert.equal(plainProd.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(plainProd.headers.get('strict-transport-security'), null);
      assert.match(plainProd.headers.get('content-security-policy') || '', /script-src 'self';/);
      assert.doesNotMatch(
        plainProd.headers.get('content-security-policy') || '',
        /upgrade-insecure-requests/
      );

      // Confirmed HTTPS via reverse proxy in production -> HSTS + upgrade-insecure-requests
      const httpsProd = await fetch(`http://127.0.0.1:${docPort}/`, {
        headers: { 'X-Forwarded-Proto': 'https' },
      });
      assert.equal(httpsProd.status, 200);
      assert.equal(httpsProd.headers.get('strict-transport-security'), HSTS_VALUE);
      assert.equal(httpsProd.headers.get('x-frame-options'), 'DENY');
      assert.match(
        httpsProd.headers.get('content-security-policy') || '',
        /upgrade-insecure-requests/
      );
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      await new Promise<void>((resolve) => docServer.close(() => resolve()));
    }

    // 5. Verify index.html has zero inline scripts & public/theme-init.js + vercel.json headers exist
    const indexHtml = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
    assert.match(indexHtml, /<script src="\/theme-init\.js"><\/script>/);
    const scriptTagMatches = [...indexHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    for (const match of scriptTagMatches) {
      assert.match(match[1], /\bsrc=/, 'All <script> tags in index.html must use external src');
      assert.equal(match[2].trim(), '', 'index.html must not contain inline script bodies');
    }

    const themeInitPath = path.join(process.cwd(), 'public', 'theme-init.js');
    assert.equal(fs.existsSync(themeInitPath), true, 'public/theme-init.js must exist');

    const vercelConfig = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8')
    );
    const rootHeaderRule = vercelConfig.headers?.find((h: any) => h.source === '/(.*)');
    assert.ok(rootHeaderRule, 'vercel.json must configure security headers on /(.*)');
    const headerKeys = new Set(rootHeaderRule.headers.map((h: any) => h.key));
    for (const requiredKey of [
      'Content-Security-Policy',
      'X-Content-Type-Options',
      'X-Frame-Options',
      'Referrer-Policy',
      'Permissions-Policy',
      'Strict-Transport-Security',
    ]) {
      assert.ok(headerKeys.has(requiredKey), `vercel.json missing required header: ${requiredKey}`);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Unified 403 admin errors and persistent ADMIN_ACCESS_DENIED audit trails across all admin desks', async () => {
  const { server, baseUrl } = await startServer();

  try {
    const suffix = Date.now();
    const customer = await registerUser(
      baseUrl,
      `unified403.cust.${suffix}@example.com`,
      'Kemi',
      'Customer'
    );
    const admin = await registerUser(
      baseUrl,
      `unified403.admin.${suffix}@example.com`,
      'Seyi',
      'SuperAdmin'
    );
    await setRolesForUser(admin.userId, [UserRole.ADMIN]);

    // 1. Unauthenticated callers continue receiving 401 across admin desks
    for (const unauthPath of [
      '/api/admin/leads',
      '/api/admin/kyc/queue',
      '/api/admin/ledger/trial-balance',
      '/api/admin/wealth/enrollments',
      '/api/admin/loans/portfolio',
      '/api/admin/security-events',
    ]) {
      const res = await reqJson(baseUrl, unauthPath);
      assert.equal(res.status, 401, `Unauthenticated GET ${unauthPath} should return 401`);
    }

    // 2. Authenticated customer lacking privileges consistently receives 403 Forbidden
    const guardedGets: Array<{ path: string; expectedCode: string; expectedAccess: string }> = [
      {
        path: '/api/admin/leads',
        expectedCode: 'INSUFFICIENT_ROLE_PRIVILEGES',
        expectedAccess: 'ADMIN_ROLE',
      },
      {
        path: '/api/admin/kyc/queue',
        expectedCode: 'INSUFFICIENT_PERMISSIONS',
        expectedAccess: Permission.KYC_READ_ALL,
      },
      {
        path: '/api/admin/ledger/trial-balance',
        expectedCode: 'INSUFFICIENT_PERMISSIONS',
        expectedAccess: Permission.TRANSACTION_READ_ALL,
      },
      {
        path: '/api/admin/wealth/enrollments',
        expectedCode: 'INSUFFICIENT_PERMISSIONS',
        expectedAccess: Permission.KYC_REVIEW,
      },
      {
        path: '/api/admin/loans/portfolio',
        expectedCode: 'INSUFFICIENT_PERMISSIONS',
        expectedAccess: Permission.LOAN_READ_ALL,
      },
      {
        path: '/api/admin/security-events',
        expectedCode: 'INSUFFICIENT_PERMISSIONS',
        expectedAccess: Permission.SECURITY_AUDIT_VIEW,
      },
    ];

    for (const check of guardedGets) {
      const res = await reqJson(baseUrl, check.path, {
        headers: { Authorization: `Bearer ${customer.token}` },
      });
      assert.equal(res.status, 403, `Customer GET ${check.path} must return 403`);
      assert.equal(res.json.error?.code, check.expectedCode);
    }

    // 3. Authenticated customer calling /auth/verify without adminKey also receives 403
    for (const verifyPath of [
      '/api/admin/auth/verify',
      '/api/admin/kyc/auth/verify',
      '/api/admin/ledger/auth/verify',
      '/api/admin/loans/auth/verify',
    ]) {
      const res = await reqJson(baseUrl, verifyPath, {
        method: 'POST',
        headers: { Authorization: `Bearer ${customer.token}` },
        body: {},
      });
      assert.equal(res.status, 403, `Customer POST ${verifyPath} must return 403`);
      assert.equal(res.json.data?.authenticated, false);
    }

    // 4. Admin inspects filtered ADMIN_ACCESS_DENIED audit trail for that customer
    const auditRes = await reqJson(
      baseUrl,
      `/api/admin/security-events?eventType=ADMIN_ACCESS_DENIED&actorUserId=${encodeURIComponent(customer.userId)}&limit=50`,
      { headers: { Authorization: `Bearer ${admin.token}` } }
    );
    assert.equal(auditRes.status, 200);
    assert.equal(auditRes.headers.get('cache-control'), 'no-store, private');
    const events = auditRes.json.data as Array<{
      eventType: string;
      actorUserId: string;
      metadata: { path?: string; method?: string; requiredAccess?: string; userRoles?: string[] };
    }>;
    assert.ok(Array.isArray(events) && events.length >= guardedGets.length + 4);

    for (const check of guardedGets) {
      const match = events.find(
        (evt) =>
          evt.eventType === 'ADMIN_ACCESS_DENIED' &&
          evt.actorUserId === customer.userId &&
          evt.metadata?.path === check.path &&
          evt.metadata?.requiredAccess === check.expectedAccess
      );
      assert.ok(match, `Expected ADMIN_ACCESS_DENIED audit event for ${check.path}`);
      assert.equal(match?.metadata?.method, 'GET');
      assert.deepEqual(match?.metadata?.userRoles, [UserRole.CUSTOMER]);
    }

    // 5. Invalid eventType filter returns 400
    const badFilter = await reqJson(
      baseUrl,
      '/api/admin/security-events?eventType=NON_EXISTENT_EVENT',
      { headers: { Authorization: `Bearer ${admin.token}` } }
    );
    assert.equal(badFilter.status, 400);
    assert.equal(badFilter.json.error?.code, 'INVALID_EVENT_TYPE');

    // 6. Free-text q search narrows security events server-side
    const searchRes = await reqJson(
      baseUrl,
      `/api/admin/security-events?eventType=ADMIN_ACCESS_DENIED&actorUserId=${encodeURIComponent(customer.userId)}&q=${encodeURIComponent('/api/admin/kyc/queue')}`,
      { headers: { Authorization: `Bearer ${admin.token}` } }
    );
    assert.equal(searchRes.status, 200);
    assert.ok(Array.isArray(searchRes.json.data) && searchRes.json.data.length >= 1);
    for (const evt of searchRes.json.data) {
      assert.equal(evt.metadata?.path, '/api/admin/kyc/queue');
    }

    // 7. Security events CSV export enforces 401/403 and emits RFC-4180 CSV with no-store
    const unauthExport = await fetch(`${baseUrl}/api/admin/security-events/export`);
    assert.equal(unauthExport.status, 401);

    const custExport = await fetch(`${baseUrl}/api/admin/security-events/export`, {
      headers: { Authorization: `Bearer ${customer.token}` },
    });
    assert.equal(custExport.status, 403);

    const adminExport = await fetch(
      `${baseUrl}/api/admin/security-events/export?eventType=ADMIN_ACCESS_DENIED&actorUserId=${encodeURIComponent(customer.userId)}`,
      { headers: { Authorization: `Bearer ${admin.token}` } }
    );
    assert.equal(adminExport.status, 200);
    assert.equal(adminExport.headers.get('cache-control'), 'no-store, private');
    assert.match(adminExport.headers.get('content-type') || '', /text\/csv/i);
    assert.match(
      adminExport.headers.get('content-disposition') || '',
      /beyond-financials-security-events-/
    );
    const csvBody = await adminExport.text();
    assert.match(csvBody, /"Event ID","Timestamp \(UTC\)","Event Type","Severity"/);
    assert.match(csvBody, /"ADMIN_ACCESS_DENIED","CRITICAL"/);
    assert.match(csvBody, /"\/api\/admin\/kyc\/queue"/);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
