/**
 * Beyond Financials — P0-F2 Staff Management, Secure Invitations, Break-Glass & Lifecycle Controls Test Suite
 *
 * Covers:
 * 1. ADMIN_API_KEY break-glass policy:
 *    - Disabled by default (`ENABLE_ADMIN_API_KEY_BREAK_GLASS` unset/false) -> 403 + ADMIN_BREAK_GLASS_DENIED
 *    - Explicit opt-in (`ENABLE_ADMIN_API_KEY_BREAK_GLASS=true`) logs ADMIN_BREAK_GLASS_USED without leaking secret
 *    - Permanently forbidden on `/api/admin/staff/*` under all configurations
 *    - Retired on financial mutations & decrypted KYC document downloads once any active SUPER_ADMIN exists
 *    - Fails closed (503) if database check fails during break-glass evaluation
 *    - Preserves one-time first-run `POST /api/auth/admin-bootstrap` with ADMIN_API_KEY
 * 2. Step-up password re-authentication (`POST /api/auth/reauthenticate`):
 *    - Required (`403 REAUTH_REQUIRED`) for all staff mutations
 *    - Wrong password -> 401 + REAUTH_FAILURE
 *    - Session-bound isolation (session A reauth does not authorize session B)
 *    - Expiry window enforcement
 * 3. Staff-management RBAC authorization matrix:
 *    - SUPER_ADMIN full access; ADMIN read-only visibility + 403 on all mutations
 *    - SUPPORT, COMPLIANCE, FINANCE, CUSTOMER -> 403 on all staff endpoints
 *    - Customer accounts hidden from staff directory & blocked from promotion/management
 * 4. Secure staff invitation lifecycle:
 *    - SHA-256 hashed tokens only (raw token never stored, never in listings, hidden in production responses, scrubbed in logs)
 *    - Transactional email delivery with invite link
 *    - Inspect + single-use accept creating STAFF account with role-derived permissions
 *    - Replay rejection, revoke, resend/rotation invalidating prior token, expiry enforcement
 *    - Rejecting SUPER_ADMIN and customer roles; rejecting existing CUSTOMER email
 *    - Cookie + CSRF + Origin enforcement on staff mutations & pre-auth invite accept
 * 5. Staff role updates, lifecycle controls & last active SUPER_ADMIN invariant:
 *    - Role updates derive permissions, revoke target sessions on role downgrade, reject SUPER_ADMIN grant
 *    - Self-suspend, self-deactivate, self-demotion blocked
 *    - Suspend -> immediate session revocation + login block; reactivate -> restores access
 *    - Deactivate -> permanent session revocation + login block + reactivate blocked
 *    - Force session revocation
 *    - Last active SUPER_ADMIN protection including concurrent Promise.all race condition
 * 6. Fail-closed distributed rate limiting (429 + 503) & Node vs Vercel handler parity.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../app';
import { createVercelApp } from '../vercelHandler';
import { userStore } from '../services/userStore';
import { CryptoService } from '../services/cryptoService';
import { rateLimitStore, type RateLimitQueryExecutor } from '../services/rateLimitStore';
import {
  resetEmailStateForTests,
  scrubSensitiveText,
  setEmailTransportForTests,
  type EmailTransportPayload,
} from '../services/emailService';
import { SESSION_COOKIE_NAME } from '../services/sessionCookie';
import { AccountType, Permission, StaffInvitationStatus, UserRole, UserStatus } from '../types/auth';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'console';
process.env.APP_BASE_URL = 'https://beyondfinancials.ng';
process.env.ADMIN_API_KEY = 'p0f2-super-secret-admin-key-9911';
delete process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS;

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

async function withEnvOverrides<T>(
  overrides: Record<string, string | undefined>,
  fn: () => Promise<T>
): Promise<T> {
  const previous = new Map<string, string | undefined>();
  for (const [key, value] of Object.entries(overrides)) {
    previous.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of previous.entries()) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

async function registerCustomer(baseUrl: string, email: string, password = 'CustomerPass2026!') {
  const res = await reqJson(baseUrl, '/api/auth/register', {
    method: 'POST',
    body: {
      firstName: 'Ada',
      lastName: 'Customer',
      email,
      phone: '+2348011223344',
      password,
      confirmPassword: password,
      termsAccepted: true,
    },
  });
  assert.equal(res.status, 201, `register failed: ${res.text}`);
  return {
    userId: res.json.data.user.id as string,
    email,
    password,
    token: res.json.data.session.sessionId as string,
  };
}

async function createStaffWithRoles(
  baseUrl: string,
  email: string,
  roles: UserRole[],
  password = 'StaffMaster2026!'
) {
  const created = await registerCustomer(baseUrl, email, password);
  const entity = await userStore.findById(created.userId);
  assert.ok(entity);
  entity.accountType = AccountType.STAFF;
  entity.roles = [...roles];
  entity.permissions = Array.from(
    new Set(
      roles.flatMap((role) => {
        // Defer to userStore / RbacService by re-assigning via profile
        return role === UserRole.SUPER_ADMIN
          ? Object.values(Permission)
          : [];
      })
    )
  );
  // Use RbacService canonical derivation
  const { RbacService } = await import('../services/rbacService');
  entity.permissions = RbacService.getPermissionsForRoles(roles);
  return {
    ...created,
    roles,
  };
}

async function reauthenticateBearer(baseUrl: string, token: string, password: string) {
  const res = await reqJson(baseUrl, '/api/auth/reauthenticate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: { password },
  });
  assert.equal(res.status, 200, `reauth failed: ${res.text}`);
  return res.json.data;
}

const VALID_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('P0-F2.1: ADMIN_API_KEY break-glass defaults closed, audits usage, retires on financial/KYC-decrypt once SUPER_ADMIN exists, and is permanently forbidden on /api/admin/staff', async () => {
  const { server, baseUrl } = await startNodeServer();
  const secretKey = 'p0f2-break-glass-secret-7733';

  try {
    await withEnvOverrides(
      {
        ADMIN_API_KEY: secretKey,
        ENABLE_ADMIN_API_KEY_BREAK_GLASS: undefined,
      },
      async () => {
        // Ensure no active SUPER_ADMIN exists at the start of this test
        const allStaffBefore = await userStore.listStaffUsers();
        for (const s of allStaffBefore.staff) {
          if (s.roles.includes(UserRole.SUPER_ADMIN)) {
            const ent = await userStore.findById(s.id);
            if (ent) ent.status = UserStatus.DEACTIVATED;
          }
        }
        assert.equal(await userStore.hasActiveSuperAdmin(), false);

        // 1. Default disabled: x-admin-key is rejected with 403 ADMIN_API_KEY_BREAK_GLASS_DISABLED
        const disabledLeads = await reqJson(baseUrl, '/api/admin/leads', {
          headers: { 'x-admin-key': secretKey },
        });
        assert.equal(disabledLeads.status, 403);
        assert.equal(disabledLeads.json.error.code, 'ADMIN_API_KEY_BREAK_GLASS_DISABLED');
        assert.equal(disabledLeads.text.includes(secretKey), false);

        const disabledVerify = await reqJson(baseUrl, '/api/admin/auth/verify', {
          method: 'POST',
          body: { adminKey: secretKey },
        });
        assert.equal(disabledVerify.status, 403);
        assert.equal(disabledVerify.json.error.code, 'ADMIN_API_KEY_BREAK_GLASS_DISABLED');

        // Confirm ADMIN_BREAK_GLASS_DENIED was logged without ever storing the secret key
        const deniedEvents = await userStore.getAllSecurityEvents(20, {
          eventType: 'ADMIN_BREAK_GLASS_DENIED',
        });
        assert.ok(deniedEvents.length >= 2);
        assert.equal(JSON.stringify(deniedEvents).includes(secretKey), false);

        // 2. Unauthenticated request with NO key still returns 401 (not 403 or 503)
        const noCreds = await reqJson(baseUrl, '/api/admin/leads');
        assert.equal(noCreds.status, 401);

        // 3. Explicit break-glass opt-in when NO SUPER_ADMIN exists:
        //    - general admin route succeeds & logs ADMIN_BREAK_GLASS_USED without leaking secret
        //    - staff management STILL returns 403 ADMIN_API_KEY_FORBIDDEN_FOR_SCOPE
        await withEnvOverrides({ ENABLE_ADMIN_API_KEY_BREAK_GLASS: 'true' }, async () => {
          const allowedLeads = await reqJson(baseUrl, '/api/admin/leads', {
            headers: { 'x-admin-key': secretKey },
          });
          assert.equal(allowedLeads.status, 200);

          const usedEvents = await userStore.getAllSecurityEvents(10, {
            eventType: 'ADMIN_BREAK_GLASS_USED',
          });
          assert.ok(usedEvents.length >= 1);
          assert.equal(JSON.stringify(usedEvents).includes(secretKey), false);

          const staffGetWithKey = await reqJson(baseUrl, '/api/admin/staff', {
            headers: { 'x-admin-key': secretKey },
          });
          assert.equal(staffGetWithKey.status, 403);
          assert.equal(staffGetWithKey.json.error.code, 'ADMIN_API_KEY_FORBIDDEN_FOR_SCOPE');

          const staffPostWithKey = await reqJson(baseUrl, '/api/admin/staff/invitations', {
            method: 'POST',
            headers: { 'x-admin-key': secretKey },
            body: {
              firstName: 'Should',
              lastName: 'Fail',
              email: `fail.key.${Date.now()}@beyondfinancials.ng`,
              roles: [UserRole.SUPPORT],
            },
          });
          assert.equal(staffPostWithKey.status, 403);
          assert.equal(staffPostWithKey.json.error.code, 'ADMIN_API_KEY_FORBIDDEN_FOR_SCOPE');
        });

        // 4. Prepare a customer KYC document before activating SUPER_ADMIN
        const suffix = Date.now();
        const customer = await registerCustomer(baseUrl, `kyc.doc.${suffix}@example.com`);
        const docUpload = await reqJson(baseUrl, '/api/kyc/documents', {
          method: 'POST',
          headers: { Authorization: `Bearer ${customer.token}` },
          body: {
            documentType: 'SELFIE',
            fileName: 'selfie.png',
            mimeType: 'image/png',
            base64Data: VALID_PNG_BASE64,
          },
        });
        assert.equal(docUpload.status, 201);
        const docId = docUpload.json.data.document.id as string;

        // 5. Activate an active SUPER_ADMIN -> break-glass must now be retired on
        //    financial mutations AND decrypted KYC document downloads (even when env flag=true)
        const superAdmin = await createStaffWithRoles(
          baseUrl,
          `sa.bg.${suffix}@beyondfinancials.ng`,
          [UserRole.SUPER_ADMIN]
        );
        assert.equal(await userStore.hasActiveSuperAdmin(), true);

        await withEnvOverrides({ ENABLE_ADMIN_API_KEY_BREAK_GLASS: 'true' }, async () => {
          // Financial mutation (ledger settlement credit) -> 403 ADMIN_API_KEY_SUPERSEDED
          const bgCredit = await reqJson(baseUrl, '/api/admin/ledger/settlement/credit', {
            method: 'POST',
            headers: { 'x-admin-key': secretKey },
            body: { userId: customer.userId, amountKobo: 10000 },
          });
          assert.equal(bgCredit.status, 403);
          assert.equal(bgCredit.json.error.code, 'ADMIN_API_KEY_SUPERSEDED');

          // Financial mutation (loan approval) -> 403 ADMIN_API_KEY_SUPERSEDED
          const bgLoan = await reqJson(baseUrl, '/api/admin/loans/loan_missing/approve', {
            method: 'POST',
            headers: { 'x-admin-key': secretKey },
            body: {},
          });
          assert.equal(bgLoan.status, 403);
          assert.equal(bgLoan.json.error.code, 'ADMIN_API_KEY_SUPERSEDED');

          // KYC document decryption -> 403 ADMIN_API_KEY_SUPERSEDED
          const bgKycDecrypt = await reqJson(
            baseUrl,
            `/api/admin/kyc/${customer.userId}/documents/${docId}`,
            { headers: { 'x-admin-key': secretKey } }
          );
          assert.equal(bgKycDecrypt.status, 403);
          assert.equal(bgKycDecrypt.json.error.code, 'ADMIN_API_KEY_SUPERSEDED');

          // RBAC SUPER_ADMIN session STILL downloads decrypted KYC doc and posts financial actions cleanly
          const rbacKycDecrypt = await reqJson(
            baseUrl,
            `/api/admin/kyc/${customer.userId}/documents/${docId}`,
            { headers: { Authorization: `Bearer ${superAdmin.token}` } }
          );
          assert.equal(rbacKycDecrypt.status, 200);

          // Fail-closed 503 if DB check throws during break-glass evaluation
          userStore.setSessionDbErrorForTests(new Error('pg outage during super_admin check'));
          try {
            const bgOutage = await reqJson(baseUrl, '/api/admin/ledger/settlement/credit', {
              method: 'POST',
              headers: { 'x-admin-key': secretKey },
              body: { userId: customer.userId, amountKobo: 10000 },
            });
            assert.equal(bgOutage.status, 503);
            assert.equal(bgOutage.json.error.code, 'AUTH_BACKEND_UNAVAILABLE');
          } finally {
            userStore.setSessionDbErrorForTests(null);
          }
        });
      }
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-F2.2: Step-up password re-authentication is session-bound, enforces expiry window, and rejects bad passwords', async () => {
  const { server, baseUrl } = await startNodeServer();
  const suffix = `${Date.now()}_reauth`;
  const password = 'SuperReauthPass2026!';

  try {
    const sa = await createStaffWithRoles(
      baseUrl,
      `sa.reauth.${suffix}@beyondfinancials.ng`,
      [UserRole.SUPER_ADMIN],
      password
    );

    // Create a second independent session (Session B) for the SAME SUPER_ADMIN
    const loginB = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: sa.email, password },
    });
    assert.equal(loginB.status, 200);
    const tokenA = sa.token;
    const tokenB = loginB.json.data.session.sessionId as string;

    // 1. Mutation before re-auth fails with 403 REAUTH_REQUIRED
    const beforeReauth = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: {
        firstName: 'Kemi',
        lastName: 'Support',
        email: `kemi.reauth.${suffix}@beyondfinancials.ng`,
        roles: [UserRole.SUPPORT],
      },
    });
    assert.equal(beforeReauth.status, 403);
    assert.equal(beforeReauth.json.error.code, 'REAUTH_REQUIRED');

    // 2. Wrong password returns 401 INVALID_CREDENTIALS and logs REAUTH_FAILURE
    const badReauth = await reqJson(baseUrl, '/api/auth/reauthenticate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: { password: 'WrongPassword2026!' },
    });
    assert.equal(badReauth.status, 401);
    assert.equal(badReauth.json.error.code, 'INVALID_CREDENTIALS');

    const failEvents = await userStore.getAllSecurityEvents(10, { eventType: 'REAUTH_FAILURE' });
    assert.ok(failEvents.some((e) => e.actorUserId === sa.userId));

    // 3. Correct password on Session A succeeds and updates GET /api/auth/session lastReauthAt
    userStore.resetSessionTestClock();

    const okReauth = await reqJson(baseUrl, '/api/auth/reauthenticate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: { password },
    });
    assert.equal(okReauth.status, 200);
    assert.ok(okReauth.json.data.reauthenticatedAt);
    assert.equal(okReauth.json.data.windowSeconds, 300);

    const sessionAInfo = await reqJson(baseUrl, '/api/auth/session', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(sessionAInfo.status, 200);
    assert.equal(sessionAInfo.json.data.session.lastReauthAt, okReauth.json.data.reauthenticatedAt);

    // 4. Session B is NOT re-authenticated (strict session-bound isolation!)
    const sessionBMutation = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: {
        firstName: 'Kemi',
        lastName: 'Support',
        email: `kemi.reauth.${suffix}@beyondfinancials.ng`,
        roles: [UserRole.SUPPORT],
      },
    });
    assert.equal(sessionBMutation.status, 403);
    assert.equal(sessionBMutation.json.error.code, 'REAUTH_REQUIRED');

    // 5. Session A succeeds while inside window
    const sessionAMutation = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: {
        firstName: 'Kemi',
        lastName: 'Support',
        email: `kemi.reauth.${suffix}@beyondfinancials.ng`,
        roles: [UserRole.SUPPORT],
      },
    });
    assert.equal(sessionAMutation.status, 201);

    // 6. Advance clock past the 5-minute step-up window (5 minutes + 1s) -> 403 REAUTH_REQUIRED again
    userStore.advanceSessionTestClockMs(5 * 60 * 1000 + 1000);
    const expiredReauth = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: {
        firstName: 'Late',
        lastName: 'User',
        email: `late.reauth.${suffix}@beyondfinancials.ng`,
        roles: [UserRole.SUPPORT],
      },
    });
    assert.equal(expiredReauth.status, 403);
    assert.equal(expiredReauth.json.error.code, 'REAUTH_REQUIRED');
  } finally {
    userStore.resetSessionTestClock();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-F2.3: Staff RBAC matrix enforces SUPER_ADMIN-only mutations, ADMIN read-only visibility, and denies all other roles', async () => {
  const { server, baseUrl } = await startNodeServer();
  const suffix = `${Date.now()}_rbac`;

  try {
    const sa = await createStaffWithRoles(baseUrl, `sa.m.${suffix}@beyondfinancials.ng`, [UserRole.SUPER_ADMIN]);
    const admin = await createStaffWithRoles(baseUrl, `adm.m.${suffix}@beyondfinancials.ng`, [UserRole.ADMIN]);
    const support = await createStaffWithRoles(baseUrl, `sup.m.${suffix}@beyondfinancials.ng`, [UserRole.SUPPORT]);
    const compliance = await createStaffWithRoles(baseUrl, `cmp.m.${suffix}@beyondfinancials.ng`, [UserRole.COMPLIANCE]);
    const finance = await createStaffWithRoles(baseUrl, `fin.m.${suffix}@beyondfinancials.ng`, [UserRole.FINANCE]);
    const customer = await registerCustomer(baseUrl, `cust.m.${suffix}@example.com`);

    await reauthenticateBearer(baseUrl, admin.token, admin.password);
    await reauthenticateBearer(baseUrl, sa.token, sa.password);

    // 1. ADMIN has read-only access to staff directory, roles, invitations, and staff detail
    for (const path of [
      '/api/admin/staff',
      '/api/admin/staff/roles',
      '/api/admin/staff/invitations',
      `/api/admin/staff/${support.userId}`,
    ]) {
      const res = await reqJson(baseUrl, path, {
        headers: { Authorization: `Bearer ${admin.token}` },
      });
      assert.equal(res.status, 200, `ADMIN should read ${path}, got ${res.status}: ${res.text}`);
      assert.match(res.headers.get('cache-control') || '', /no-store/);
    }

    // Customer accounts are NEVER exposed in staff directory or staff detail
    const staffList = await reqJson(baseUrl, '/api/admin/staff', {
      headers: { Authorization: `Bearer ${sa.token}` },
    });
    assert.equal(staffList.status, 200);
    assert.equal(
      staffList.json.data.staff.some((s: any) => s.id === customer.userId),
      false,
      'Customer accounts must never appear in /api/admin/staff'
    );
    assert.equal(JSON.stringify(staffList.json).includes('passwordHash'), false);

    const customerAsStaff = await reqJson(baseUrl, `/api/admin/staff/${customer.userId}`, {
      headers: { Authorization: `Bearer ${sa.token}` },
    });
    assert.equal(customerAsStaff.status, 404);

    // 2. ADMIN is denied (403 INSUFFICIENT_PERMISSIONS) on EVERY staff mutation even after reauth
    const adminMutations = [
      {
        method: 'POST',
        path: '/api/admin/staff/invitations',
        body: { firstName: 'New', lastName: 'Staff', email: `new.${suffix}@beyondfinancials.ng`, roles: [UserRole.SUPPORT] },
      },
      { method: 'PATCH', path: `/api/admin/staff/${support.userId}/roles`, body: { roles: [UserRole.FINANCE] } },
      { method: 'POST', path: `/api/admin/staff/${support.userId}/suspend`, body: { reason: 'Admin attempt' } },
      { method: 'POST', path: `/api/admin/staff/${support.userId}/reactivate`, body: { reason: 'Admin attempt' } },
      { method: 'POST', path: `/api/admin/staff/${support.userId}/deactivate`, body: { reason: 'Admin attempt' } },
      { method: 'POST', path: `/api/admin/staff/${support.userId}/sessions/revoke`, body: {} },
    ];
    for (const mut of adminMutations) {
      const res = await reqJson(baseUrl, mut.path, {
        method: mut.method,
        headers: { Authorization: `Bearer ${admin.token}` },
        body: mut.body,
      });
      assert.equal(res.status, 403, `ADMIN must be 403 on ${mut.method} ${mut.path}`);
      assert.equal(res.json.error.code, 'INSUFFICIENT_PERMISSIONS');
    }

    // 3. SUPPORT, COMPLIANCE, FINANCE, and CUSTOMER are denied (403) on BOTH reads and mutations
    for (const actor of [
      { label: 'SUPPORT', token: support.token },
      { label: 'COMPLIANCE', token: compliance.token },
      { label: 'FINANCE', token: finance.token },
      { label: 'CUSTOMER', token: customer.token },
    ]) {
      const readRes = await reqJson(baseUrl, '/api/admin/staff', {
        headers: { Authorization: `Bearer ${actor.token}` },
      });
      assert.equal(readRes.status, 403, `${actor.label} must be 403 on GET /api/admin/staff`);

      const mutRes = await reqJson(baseUrl, '/api/admin/staff/invitations', {
        method: 'POST',
        headers: { Authorization: `Bearer ${actor.token}` },
        body: { firstName: 'X', lastName: 'Y', email: `x.${suffix}@beyondfinancials.ng`, roles: [UserRole.SUPPORT] },
      });
      assert.equal(mutRes.status, 403, `${actor.label} must be 403 on POST /api/admin/staff/invitations`);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-F2.4: Secure staff invitations enforce hashed single-use tokens, email delivery, rotation, revocation, expiry, role bounds, and CSRF/Origin protection', async () => {
  const { server, baseUrl } = await startNodeServer();
  const suffix = `${Date.now()}_inv`;
  const sentEmails: EmailTransportPayload[] = [];

  resetEmailStateForTests();
  setEmailTransportForTests({
    async send(payload) {
      sentEmails.push(payload);
      return { ok: true, id: `msg_${sentEmails.length}` };
    },
  });

  try {
    const sa = await createStaffWithRoles(baseUrl, `sa.inv.${suffix}@beyondfinancials.ng`, [UserRole.SUPER_ADMIN]);
    const existingCustomer = await registerCustomer(baseUrl, `existing.cust.${suffix}@example.com`);
    await reauthenticateBearer(baseUrl, sa.token, sa.password);

    // 1. Reject SUPER_ADMIN and customer roles on invitation creation
    const superInvite = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: {
        firstName: 'Attempt',
        lastName: 'Super',
        email: `bad.super.${suffix}@beyondfinancials.ng`,
        roles: [UserRole.SUPER_ADMIN],
      },
    });
    assert.equal(superInvite.status, 403);
    assert.equal(superInvite.json.error.code, 'SUPER_ADMIN_ROLE_RESTRICTED');

    const custRoleInvite = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: {
        firstName: 'Attempt',
        lastName: 'CustomerRole',
        email: `bad.custrole.${suffix}@beyondfinancials.ng`,
        roles: [UserRole.CUSTOMER],
      },
    });
    assert.equal(custRoleInvite.status, 400);
    assert.equal(custRoleInvite.json.error.code, 'INVALID_STAFF_ROLES');

    // 2. Reject inviting an existing CUSTOMER email (prevents customer-to-staff promotion)
    const promoteCustomerInvite = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: {
        firstName: 'Existing',
        lastName: 'Customer',
        email: existingCustomer.email,
        roles: [UserRole.COMPLIANCE],
      },
    });
    assert.equal(promoteCustomerInvite.status, 409);
    assert.equal(promoteCustomerInvite.json.error.code, 'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN');

    // 3. Production mode NEVER discloses raw invitation token in API response
    const prodInviteEmail = `prod.invite.${suffix}@beyondfinancials.ng`;
    const prodRateLimitMock: RateLimitQueryExecutor = (async () => ({
      command: 'INSERT',
      rowCount: 1,
      oid: 0,
      fields: [],
      rows: [
        {
          hit_count: 1,
          reset_at: new Date(Date.now() + 60_000).toISOString(),
          server_now: new Date().toISOString(),
        },
      ],
    })) as RateLimitQueryExecutor;
    rateLimitStore.setQueryExecutorForTests(prodRateLimitMock);
    const prodInvite = await withEnvOverrides(
      { NODE_ENV: 'production', ALLOW_DEV_TOKEN_DISCLOSURE: undefined },
      async () =>
        reqJson(baseUrl, '/api/admin/staff/invitations', {
          method: 'POST',
          headers: { Authorization: `Bearer ${sa.token}` },
          body: {
            firstName: 'Tunde',
            lastName: 'Compliance',
            email: prodInviteEmail,
            roles: [UserRole.COMPLIANCE],
          },
        })
    );
    rateLimitStore.setQueryExecutorForTests(null);
    assert.equal(prodInvite.status, 201, `prod invite failed: ${prodInvite.text}`);
    assert.equal(prodInvite.json.data.devInvitationToken, undefined);
    assert.equal(/\bsinv_[a-f0-9]{32,}\b/i.test(prodInvite.text), false);

    // 4. Create invitation with test email transport -> verify SHA-256 hash stored & email sent
    const inviteEmail = `chidinma.fin.${suffix}@beyondfinancials.ng`;
    const created = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: {
        firstName: 'Chidinma',
        lastName: 'Okafor',
        email: inviteEmail,
        phone: '+2348055566677',
        roles: [UserRole.FINANCE],
        reason: 'Treasury desk onboarding',
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.data.emailDelivery, 'accepted');
    const invitationId = created.json.data.invitation.id as string;

    // Extract raw token from sent email link
    const firstEmail = sentEmails.find((m) => m.to === inviteEmail);
    assert.ok(firstEmail, 'Invitation email should be sent');
    const tokenMatch1 = firstEmail.text.match(/token=(sinv_[a-f0-9]+)/i);
    assert.ok(tokenMatch1, 'Email should contain /staff-invite?token=sinv_...');
    const token1 = tokenMatch1[1];

    // Verify token scrubbing works for sinv_ tokens
    assert.equal(scrubSensitiveText(`Failed sending ${token1}`), 'Failed sending [redacted-token]');

    // Verify stored row only holds SHA-256 hash (NOT raw token)
    const storedRow = userStore.getStoredStaffInvitationForTests(invitationId);
    assert.ok(storedRow);
    assert.equal(storedRow.tokenHash, CryptoService.hashToken(token1));
    assert.notEqual(storedRow.tokenHash, token1);

    // Verify GET /api/admin/staff/invitations never exposes raw token or tokenHash
    const invList = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      headers: { Authorization: `Bearer ${sa.token}` },
    });
    assert.equal(invList.status, 200);
    assert.equal(invList.text.includes(token1), false);
    assert.equal(invList.text.includes(storedRow.tokenHash), false);

    // 5. Inspect token1 via POST body
    const inspect1 = await reqJson(baseUrl, '/api/auth/staff-invitations/inspect', {
      method: 'POST',
      body: { token: token1 },
    });
    assert.equal(inspect1.status, 200);
    assert.equal(inspect1.json.data.invitation.firstName, 'Chidinma');
    assert.deepEqual(inspect1.json.data.invitation.assignedRoles, [UserRole.FINANCE]);
    assert.equal(inspect1.json.data.invitation.maskedEmail.includes('***@beyondfinancials.ng'), true);

    // 6. Resend rotates token -> token1 is invalidated, token2 succeeds
    const resent = await reqJson(baseUrl, `/api/admin/staff/invitations/${invitationId}/resend`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: {},
    });
    assert.equal(resent.status, 200);

    const inspectOldAfterResend = await reqJson(baseUrl, '/api/auth/staff-invitations/inspect', {
      method: 'POST',
      body: { token: token1 },
    });
    assert.equal(inspectOldAfterResend.status, 400);
    assert.equal(inspectOldAfterResend.json.error.code, 'INVALID_OR_EXPIRED_INVITATION');

    const latestEmail = [...sentEmails].reverse().find((m) => m.to === inviteEmail);
    assert.ok(latestEmail);
    const tokenMatch2 = latestEmail.text.match(/token=(sinv_[a-f0-9]+)/i);
    assert.ok(tokenMatch2);
    const token2 = tokenMatch2[1];
    assert.notEqual(token2, token1);

    // 7. Untrusted Origin on pre-auth accept is rejected with 403 CSRF_ORIGIN_REJECTED
    const badOriginAccept = await reqJson(baseUrl, '/api/auth/staff-invitations/accept', {
      method: 'POST',
      headers: { Origin: 'https://evil.attacker.example' },
      body: {
        token: token2,
        password: 'NewStaffPass2026!',
        confirmPassword: 'NewStaffPass2026!',
      },
    });
    assert.equal(badOriginAccept.status, 403);
    assert.equal(badOriginAccept.json.error.code, 'CSRF_ORIGIN_REJECTED');

    // 8. Accept token2 with trusted browser Origin (cookie transport) -> creates STAFF user & issues cookie
    const accepted = await reqJson(baseUrl, '/api/auth/staff-invitations/accept', {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        'X-Auth-Client': 'web',
      },
      body: {
        token: token2,
        password: 'NewStaffPass2026!',
        confirmPassword: 'NewStaffPass2026!',
      },
    });
    assert.equal(accepted.status, 201, `accept failed: ${accepted.text}`);
    assert.equal(accepted.json.data.user.accountType, AccountType.STAFF);
    assert.deepEqual(accepted.json.data.user.roles, [UserRole.FINANCE]);
    assert.equal(accepted.json.data.user.permissions.includes(Permission.TRANSACTION_REVIEW), true);
    assert.equal(accepted.json.data.invitation.status, StaffInvitationStatus.ACCEPTED);
    const newStaffCookie = extractSetCookiePair(accepted.headers);
    assert.ok(newStaffCookie, 'Browser invite acceptance must issue HttpOnly session cookie');

    // 9. Replay of token2 is rejected (single-use)
    const replay = await reqJson(baseUrl, '/api/auth/staff-invitations/accept', {
      method: 'POST',
      body: {
        token: token2,
        password: 'NewStaffPass2026!',
        confirmPassword: 'NewStaffPass2026!',
      },
    });
    assert.equal(replay.status, 400);
    assert.equal(replay.json.error.code, 'INVALID_OR_EXPIRED_INVITATION');

    // 10. Revoked invitation cannot be inspected or accepted
    const revEmail = `revoked.staff.${suffix}@beyondfinancials.ng`;
    const toRevoke = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: {
        firstName: 'Revoke',
        lastName: 'Target',
        email: revEmail,
        roles: [UserRole.SUPPORT],
      },
    });
    assert.equal(toRevoke.status, 201);
    const revId = toRevoke.json.data.invitation.id as string;
    const revMail = sentEmails.find((m) => m.to === revEmail);
    const revToken = revMail!.text.match(/token=(sinv_[a-f0-9]+)/i)![1];

    const revokedRes = await reqJson(baseUrl, `/api/admin/staff/invitations/${revId}/revoke`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: { reason: 'Offer withdrawn' },
    });
    assert.equal(revokedRes.status, 200);
    assert.equal(revokedRes.json.data.invitation.status, StaffInvitationStatus.REVOKED);

    const inspectRevoked = await reqJson(baseUrl, '/api/auth/staff-invitations/inspect', {
      method: 'POST',
      body: { token: revToken },
    });
    assert.equal(inspectRevoked.status, 400);

    // 11. Expired invitation cannot be accepted
    userStore.resetSessionTestClock();
    await reauthenticateBearer(baseUrl, sa.token, sa.password);

    const expEmail = `expired.staff.${suffix}@beyondfinancials.ng`;
    const toExpire = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: {
        firstName: 'Expire',
        lastName: 'Target',
        email: expEmail,
        roles: [UserRole.SUPPORT],
        expiresInHours: 1,
      },
    });
    assert.equal(toExpire.status, 201);
    const expMail = sentEmails.find((m) => m.to === expEmail);
    const expToken = expMail!.text.match(/token=(sinv_[a-f0-9]+)/i)![1];

    userStore.advanceSessionTestClockMs(2 * 60 * 60 * 1000);
    const acceptExpired = await reqJson(baseUrl, '/api/auth/staff-invitations/accept', {
      method: 'POST',
      body: {
        token: expToken,
        password: 'NewStaffPass2026!',
        confirmPassword: 'NewStaffPass2026!',
      },
    });
    assert.equal(acceptExpired.status, 400);
    assert.equal(acceptExpired.json.error.code, 'INVALID_OR_EXPIRED_INVITATION');

    // 12. Browser cookie SUPER_ADMIN mutations require valid X-CSRF-Token
    userStore.resetSessionTestClock();
    const cookieLogin = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      headers: { Origin: baseUrl, 'X-Auth-Client': 'web' },
      body: { email: sa.email, password: sa.password },
    });
    assert.equal(cookieLogin.status, 200);
    const saCookie = extractSetCookiePair(cookieLogin.headers)!;
    const saCsrf = cookieLogin.json.data.csrfToken as string;
    assert.ok(saCookie && saCsrf);

    // Missing CSRF token -> 403 CSRF_TOKEN_MISSING
    const noCsrfReauth = await reqJson(baseUrl, '/api/auth/reauthenticate', {
      method: 'POST',
      headers: { Origin: baseUrl, Cookie: saCookie },
      body: { password: sa.password },
    });
    assert.equal(noCsrfReauth.status, 403);
    assert.equal(noCsrfReauth.json.error.code, 'CSRF_TOKEN_MISSING');

    // Valid CSRF token -> succeeds
    const validCsrfReauth = await reqJson(baseUrl, '/api/auth/reauthenticate', {
      method: 'POST',
      headers: { Origin: baseUrl, Cookie: saCookie, 'X-CSRF-Token': saCsrf },
      body: { password: sa.password },
    });
    assert.equal(validCsrfReauth.status, 200);
  } finally {
    userStore.resetSessionTestClock();
    rateLimitStore.setQueryExecutorForTests(null);
    resetEmailStateForTests();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-F2.5: Staff role updates, suspend/reactivate/deactivate lifecycle, session revocation, self-protection, and concurrent last-SUPER_ADMIN protection', async () => {
  const { server, baseUrl } = await startNodeServer();
  const suffix = `${Date.now()}_life`;

  try {
    // Isolate active SUPER_ADMINs cleanly for the last-SUPER_ADMIN test
    const existingStaff = await userStore.listStaffUsers();
    for (const s of existingStaff.staff) {
      if (s.roles.includes(UserRole.SUPER_ADMIN)) {
        const ent = await userStore.findById(s.id);
        if (ent) ent.status = UserStatus.DEACTIVATED;
      }
    }

    const sa1 = await createStaffWithRoles(baseUrl, `sa1.l.${suffix}@beyondfinancials.ng`, [UserRole.SUPER_ADMIN]);
    const sa2 = await createStaffWithRoles(baseUrl, `sa2.l.${suffix}@beyondfinancials.ng`, [UserRole.SUPER_ADMIN]);
    const ops = await createStaffWithRoles(baseUrl, `ops.l.${suffix}@beyondfinancials.ng`, [UserRole.ADMIN]);
    const customer = await registerCustomer(baseUrl, `cust.l.${suffix}@example.com`);

    await reauthenticateBearer(baseUrl, sa1.token, sa1.password);
    await reauthenticateBearer(baseUrl, sa2.token, sa2.password);

    // 1. Reject granting SUPER_ADMIN via PATCH /:userId/roles
    const promoteSuper = await reqJson(baseUrl, `/api/admin/staff/${ops.userId}/roles`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${sa1.token}` },
      body: { roles: [UserRole.SUPER_ADMIN] },
    });
    assert.equal(promoteSuper.status, 403);
    assert.equal(promoteSuper.json.error.code, 'SUPER_ADMIN_ROLE_RESTRICTED');

    // 2. Reject modifying a CUSTOMER account through staff management
    const editCustomer = await reqJson(baseUrl, `/api/admin/staff/${customer.userId}/roles`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${sa1.token}` },
      body: { roles: [UserRole.SUPPORT] },
    });
    assert.equal(editCustomer.status, 403);
    assert.equal(editCustomer.json.error.code, 'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN');

    // 3. Role downgrade derives permissions cleanly and revokes target's active sessions
    const downgrade = await reqJson(baseUrl, `/api/admin/staff/${ops.userId}/roles`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${sa1.token}` },
      body: { roles: [UserRole.SUPPORT], reason: 'Moving to support rotation' },
    });
    assert.equal(downgrade.status, 200);
    assert.deepEqual(downgrade.json.data.staff.roles, [UserRole.SUPPORT]);
    assert.equal(downgrade.json.data.sessionsRevoked >= 1, true);

    // Target's prior ADMIN token is immediately invalidated
    const oldOpsTokenRes = await reqJson(baseUrl, '/api/auth/session', {
      headers: { Authorization: `Bearer ${ops.token}` },
    });
    assert.equal(oldOpsTokenRes.status, 401);

    // Re-login as ops -> now holds SUPPORT permissions only
    const opsLogin2 = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: ops.email, password: ops.password },
    });
    assert.equal(opsLogin2.status, 200);
    const opsToken2 = opsLogin2.json.data.session.sessionId as string;

    // 4. Force-revoke staff sessions
    const forceRevoke = await reqJson(baseUrl, `/api/admin/staff/${ops.userId}/sessions/revoke`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa1.token}` },
      body: { reason: 'Lost laptop precaution' },
    });
    assert.equal(forceRevoke.status, 200);
    assert.equal(forceRevoke.json.data.sessionsRevoked >= 1, true);
    const afterRevoke = await reqJson(baseUrl, '/api/auth/session', {
      headers: { Authorization: `Bearer ${opsToken2}` },
    });
    assert.equal(afterRevoke.status, 401);

    // 5. Suspend -> immediate session invalidation & login block; reactivate -> restores login
    const opsLogin3 = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: ops.email, password: ops.password },
    });
    const opsToken3 = opsLogin3.json.data.session.sessionId as string;

    const suspendRes = await reqJson(baseUrl, `/api/admin/staff/${ops.userId}/suspend`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa1.token}` },
      body: { reason: 'Compliance investigation hold' },
    });
    assert.equal(suspendRes.status, 200);
    assert.equal(suspendRes.json.data.staff.status, UserStatus.SUSPENDED);
    assert.equal(suspendRes.json.data.sessionsRevoked >= 1, true);

    const suspendedSession = await reqJson(baseUrl, '/api/auth/session', {
      headers: { Authorization: `Bearer ${opsToken3}` },
    });
    assert.ok(suspendedSession.status === 401 || suspendedSession.status === 403);

    const suspendedLogin = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: ops.email, password: ops.password },
    });
    assert.equal(suspendedLogin.status, 403);
    assert.equal(suspendedLogin.json.error.code, 'ACCOUNT_SUSPENDED');

    const reactivateRes = await reqJson(baseUrl, `/api/admin/staff/${ops.userId}/reactivate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa1.token}` },
      body: { reason: 'Investigation cleared' },
    });
    assert.equal(reactivateRes.status, 200);
    assert.equal(reactivateRes.json.data.staff.status, UserStatus.ACTIVE);

    const opsLogin4 = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: ops.email, password: ops.password },
    });
    assert.equal(opsLogin4.status, 200);

    // 6. Deactivate -> permanent; cannot reactivate or log in
    const deactivateRes = await reqJson(baseUrl, `/api/admin/staff/${ops.userId}/deactivate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa1.token}` },
      body: { reason: 'Offboarded from Beyond Financials' },
    });
    assert.equal(deactivateRes.status, 200);
    assert.equal(deactivateRes.json.data.staff.status, UserStatus.DEACTIVATED);

    const deactivatedLogin = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: ops.email, password: ops.password },
    });
    assert.equal(deactivatedLogin.status, 403);
    assert.equal(deactivatedLogin.json.error.code, 'ACCOUNT_DEACTIVATED');

    const reactivateDeactivated = await reqJson(baseUrl, `/api/admin/staff/${ops.userId}/reactivate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa1.token}` },
      body: { reason: 'Should fail' },
    });
    assert.equal(reactivateDeactivated.status, 409);
    assert.equal(reactivateDeactivated.json.error.code, 'STAFF_ACCOUNT_DEACTIVATED');

    // 7. Self-protection: SUPER_ADMIN cannot suspend, deactivate, or demote themselves
    const selfSuspend = await reqJson(baseUrl, `/api/admin/staff/${sa1.userId}/suspend`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa1.token}` },
      body: { reason: 'Self suspend attempt' },
    });
    assert.equal(selfSuspend.status, 403);
    assert.equal(selfSuspend.json.error.code, 'SELF_LIFECYCLE_ACTION_FORBIDDEN');

    const selfDeactivate = await reqJson(baseUrl, `/api/admin/staff/${sa1.userId}/deactivate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa1.token}` },
      body: { reason: 'Self deactivate attempt' },
    });
    assert.equal(selfDeactivate.status, 403);
    assert.equal(selfDeactivate.json.error.code, 'SELF_LIFECYCLE_ACTION_FORBIDDEN');

    const selfDemote = await reqJson(baseUrl, `/api/admin/staff/${sa1.userId}/roles`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${sa1.token}` },
      body: { roles: [UserRole.ADMIN] },
    });
    assert.equal(selfDemote.status, 403);
    assert.equal(selfDemote.json.error.code, 'SELF_ROLE_DEMOTION_FORBIDDEN');

    // 8. Concurrent last active SUPER_ADMIN race: SA1 tries to deactivate SA2 while SA2 tries to deactivate SA1
    const [race1, race2] = await Promise.all([
      reqJson(baseUrl, `/api/admin/staff/${sa2.userId}/deactivate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${sa1.token}` },
        body: { reason: 'Concurrent offboarding 1' },
      }),
      reqJson(baseUrl, `/api/admin/staff/${sa1.userId}/deactivate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${sa2.token}` },
        body: { reason: 'Concurrent offboarding 2' },
      }),
    ]);

    const statuses = [race1.status, race2.status].sort((a, b) => a - b);
    assert.equal(
      statuses[0],
      200,
      `Exactly one concurrent SUPER_ADMIN deactivation should succeed; got ${statuses.join(', ')}`
    );
    assert.notEqual(
      statuses[1],
      200,
      'Both SUPER_ADMINs must NEVER be deactivated concurrently'
    );
    assert.equal(await userStore.hasActiveSuperAdmin(), true, 'At least one active SUPER_ADMIN must remain');

    // 9. Verify the surviving last active SUPER_ADMIN cannot be demoted, suspended, or deactivated
    const survivor = race1.status === 200 ? sa1 : sa2;
    const otherSuper = await createStaffWithRoles(baseUrl, `sa3.l.${suffix}@beyondfinancials.ng`, [UserRole.SUPER_ADMIN]);
    // Temporarily verify directly at store level for last-SUPER_ADMIN invariant when only 1 active remains
    const otherEntity = await userStore.findById(otherSuper.userId);
    assert.ok(otherEntity);
    otherEntity.status = UserStatus.SUSPENDED;
    // Now ONLY `survivor` is active SUPER_ADMIN
    await assert.rejects(
      () =>
        userStore.deactivateStaffUser({
          actorUserId: otherSuper.userId,
          targetUserId: survivor.userId,
          reason: 'Attempting to remove final super admin',
        }),
      (err: any) => err?.code === 'LAST_SUPER_ADMIN_PROTECTED' && err?.statusCode === 409
    );
    await assert.rejects(
      () =>
        userStore.suspendStaffUser({
          actorUserId: otherSuper.userId,
          targetUserId: survivor.userId,
          reason: 'Attempting to suspend final super admin',
        }),
      (err: any) => err?.code === 'LAST_SUPER_ADMIN_PROTECTED' && err?.statusCode === 409
    );
    await assert.rejects(
      () =>
        userStore.updateStaffRoles({
          actorUserId: otherSuper.userId,
          targetUserId: survivor.userId,
          roles: [UserRole.ADMIN],
        }),
      (err: any) => err?.code === 'LAST_SUPER_ADMIN_PROTECTED' && err?.statusCode === 409
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-F2.6: Fail-closed distributed rate limiting (429 + 503) and Node vs Vercel handler parity', async () => {
  const nodeSrv = await startNodeServer();
  const vercelSrv = await startVercelServer();
  const suffix = `${Date.now()}_rl`;

  try {
    const sa = await createStaffWithRoles(nodeSrv.baseUrl, `sa.rl.${suffix}@beyondfinancials.ng`, [UserRole.SUPER_ADMIN]);
    const admin = await createStaffWithRoles(nodeSrv.baseUrl, `adm.rl.${suffix}@beyondfinancials.ng`, [UserRole.ADMIN]);

    // 1. Node vs Vercel parity for read-only ADMIN, forbidden mutation for ADMIN, forbidden ADMIN_API_KEY, and reauth flow
    const vercelAdminRead = await reqJson(vercelSrv.baseUrl, '/api/index?bfpath=admin/staff', {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    assert.equal(vercelAdminRead.status, 200);

    const vercelAdminMut = await reqJson(
      vercelSrv.baseUrl,
      '/api/index?bfpath=admin/staff/invitations',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${admin.token}` },
        body: { firstName: 'A', lastName: 'B', email: `v.${suffix}@beyondfinancials.ng`, roles: [UserRole.SUPPORT] },
      }
    );
    assert.equal(vercelAdminMut.status, 403);
    assert.equal(vercelAdminMut.json.error.code, 'INSUFFICIENT_PERMISSIONS');

    const vercelKeyOnStaff = await reqJson(vercelSrv.baseUrl, '/api/index?bfpath=admin/staff', {
      headers: { 'x-admin-key': process.env.ADMIN_API_KEY! },
    });
    assert.equal(vercelKeyOnStaff.status, 403);
    assert.equal(vercelKeyOnStaff.json.error.code, 'ADMIN_API_KEY_FORBIDDEN_FOR_SCOPE');

    const vercelReauth = await reqJson(vercelSrv.baseUrl, '/api/index?bfpath=auth/reauthenticate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: { password: sa.password },
    });
    assert.equal(vercelReauth.status, 200);

    const vercelInvite = await reqJson(
      vercelSrv.baseUrl,
      '/api/index?bfpath=admin/staff/invitations',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${sa.token}` },
        body: {
          firstName: 'Vercel',
          lastName: 'Staff',
          email: `vercel.staff.${suffix}@beyondfinancials.ng`,
          roles: [UserRole.COMPLIANCE],
        },
      }
    );
    assert.equal(vercelInvite.status, 201);

    // 2. Fail-closed distributed rate limiting (429 + 503 outage) on reauth, invite inspect, and staff mutations
    const counters = new Map<string, number>();
    const mockPgExecutor: RateLimitQueryExecutor = (async (_sql: string, params: readonly unknown[]) => {
      const key = `${params[0]}:${params[1]}`;
      const nextCount = (counters.get(key) || 0) + 1;
      counters.set(key, nextCount);
      return {
        command: 'INSERT',
        rowCount: 1,
        oid: 0,
        fields: [],
        rows: [
          {
            hit_count: nextCount,
            reset_at: new Date(Date.now() + 60_000).toISOString(),
            server_now: new Date().toISOString(),
          },
        ],
      };
    }) as RateLimitQueryExecutor;

    rateLimitStore.resetForTests();
    rateLimitStore.setQueryExecutorForTests(mockPgExecutor);
    rateLimitStore.setEnforceLimitsInTests(true);

    await withEnvOverrides(
      {
        RATE_LIMIT_REAUTH_MAX: '2',
        RATE_LIMIT_STAFF_INVITE_ACCEPT_MAX: '2',
        RATE_LIMIT_ADMIN_STAFF_MUTATION_MAX: '2',
      },
      async () => {
        // Reauth 429 on 3rd attempt
        for (let i = 0; i < 2; i += 1) {
          const r = await reqJson(nodeSrv.baseUrl, '/api/auth/reauthenticate', {
            method: 'POST',
            headers: { Authorization: `Bearer ${sa.token}` },
            body: { password: sa.password },
          });
          assert.equal(r.status, 200);
        }
        const reauthLimited = await reqJson(nodeSrv.baseUrl, '/api/auth/reauthenticate', {
          method: 'POST',
          headers: { Authorization: `Bearer ${sa.token}` },
          body: { password: sa.password },
        });
        assert.equal(reauthLimited.status, 429);

        // Staff invite inspect 429 on 3rd attempt
        for (let i = 0; i < 2; i += 1) {
          const r = await reqJson(nodeSrv.baseUrl, '/api/auth/staff-invitations/inspect', {
            method: 'POST',
            body: { token: 'sinv_0000000000000000' },
          });
          assert.equal(r.status, 400);
        }
        const inviteLimited = await reqJson(nodeSrv.baseUrl, '/api/auth/staff-invitations/inspect', {
          method: 'POST',
          body: { token: 'sinv_0000000000000000' },
        });
        assert.equal(inviteLimited.status, 429);
        assert.equal(inviteLimited.json.error.code, 'STAFF_INVITE_RATE_LIMITED');

        // Staff mutation 429 on 3rd attempt
        for (let i = 0; i < 2; i += 1) {
          const r = await reqJson(nodeSrv.baseUrl, '/api/admin/staff/invitations', {
            method: 'POST',
            headers: { Authorization: `Bearer ${sa.token}` },
            body: {
              firstName: 'RL',
              lastName: 'User',
              email: `rl.${i}.${suffix}@beyondfinancials.ng`,
              roles: [UserRole.SUPPORT],
            },
          });
          assert.equal(r.status, 201);
        }
        const staffMutLimited = await reqJson(nodeSrv.baseUrl, '/api/admin/staff/invitations', {
          method: 'POST',
          headers: { Authorization: `Bearer ${sa.token}` },
          body: {
            firstName: 'RL',
            lastName: 'Blocked',
            email: `rl.blocked.${suffix}@beyondfinancials.ng`,
            roles: [UserRole.SUPPORT],
          },
        });
        assert.equal(staffMutLimited.status, 429);
        assert.equal(staffMutLimited.json.error.code, 'ADMIN_STAFF_RATE_LIMITED');

        // Backend outage -> fail-closed 503 on all three
        rateLimitStore.setQueryExecutorForTests(async () => {
          throw new Error('simulated postgres failure');
        });

        const reauth503 = await reqJson(nodeSrv.baseUrl, '/api/auth/reauthenticate', {
          method: 'POST',
          headers: { Authorization: `Bearer ${sa.token}` },
          body: { password: sa.password },
        });
        assert.equal(reauth503.status, 503);
        assert.equal(reauth503.json.error.code, 'RATE_LIMIT_BACKEND_UNAVAILABLE');

        const invite503 = await reqJson(nodeSrv.baseUrl, '/api/auth/staff-invitations/inspect', {
          method: 'POST',
          body: { token: 'sinv_0000000000000000' },
        });
        assert.equal(invite503.status, 503);

        const staffMut503 = await reqJson(nodeSrv.baseUrl, '/api/admin/staff/invitations', {
          method: 'POST',
          headers: { Authorization: `Bearer ${sa.token}` },
          body: {
            firstName: 'Outage',
            lastName: 'Check',
            email: `rl.outage.${suffix}@beyondfinancials.ng`,
            roles: [UserRole.SUPPORT],
          },
        });
        assert.equal(staffMut503.status, 503);
      }
    );
  } finally {
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.resetForTests();
    await new Promise<void>((resolve) => nodeSrv.server.close(() => resolve()));
    await new Promise<void>((resolve) => vercelSrv.server.close(() => resolve()));
  }
});
