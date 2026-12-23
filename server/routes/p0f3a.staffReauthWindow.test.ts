import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../app';
import { UserStore, userStore } from '../services/userStore';
import { RbacService } from '../services/rbacService';
import { AccountType, UserRole, UserSession } from '../types/auth';

process.env.NODE_ENV = 'test';
delete process.env.DATABASE_URL;
delete process.env.ADMIN_API_KEY;
delete process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS;

async function startNodeServer() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

async function reqJson(
  baseUrl: string,
  path: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, json, text };
}

function extractSetCookies(headers: Headers): string[] {
  const anyHeaders = headers as any;
  if (typeof anyHeaders.getSetCookie === 'function') {
    return anyHeaders.getSetCookie();
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

function cookiePair(setCookies: string[], name: string): string | null {
  for (const c of setCookies) {
    const first = c.split(';')[0];
    const eq = first.indexOf('=');
    if (eq > 0 && first.slice(0, eq).trim() === name) {
      return first.trim();
    }
  }
  return null;
}

async function createStaffWithRoles(
  baseUrl: string,
  email: string,
  roles: UserRole[],
  password = 'SuperAdmin#2026!Secure'
) {
  const reg = await reqJson(baseUrl, '/api/auth/register', {
    method: 'POST',
    body: {
      firstName: 'Ada',
      lastName: 'Governor',
      email,
      phone: '+2348011223344',
      password,
      confirmPassword: password,
      termsAccepted: true,
    },
  });
  assert.equal(reg.status, 201, `register failed: ${reg.text}`);
  const userId = reg.json.data.user.id as string;
  const token = reg.json.data.session.sessionId as string;

  const entity = await userStore.findById(userId);
  assert.ok(entity);
  entity.accountType = AccountType.STAFF;
  entity.roles = [...roles];
  entity.permissions = RbacService.getPermissionsForRoles(roles);

  const sessionRes = await reqJson(baseUrl, '/api/auth/session', {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(sessionRes.status, 200);
  const publicSessionId = sessionRes.json.data.session.sessionId as string;
  assert.ok(publicSessionId, 'Expected public sessionId from GET /api/auth/session');

  return {
    userId,
    email,
    password,
    token,
    sessionId: publicSessionId,
  };
}

test('P0-F3A.1: STAFF_REAUTH_WINDOW_MS enforces 5-minute default, hard 5-minute cap, and safe invalid-config handling', () => {
  const prev = process.env.STAFF_REAUTH_WINDOW_MS;
  try {
    delete process.env.STAFF_REAUTH_WINDOW_MS;
    assert.equal(UserStore.MAX_STAFF_REAUTH_WINDOW_MS, 5 * 60 * 1000);
    assert.equal(UserStore.getStaffReauthWindowMs(), 300_000);

    // Attempts to extend beyond 5 minutes must be strictly capped at 300,000 ms
    for (const oversized of ['300001', '600000', '900000', '1800000', '86400000']) {
      process.env.STAFF_REAUTH_WINDOW_MS = oversized;
      assert.equal(
        UserStore.getStaffReauthWindowMs(),
        300_000,
        `STAFF_REAUTH_WINDOW_MS=${oversized} must never exceed 5 minutes`
      );
    }

    // Invalid, partial, negative, zero, non-numeric, or below-minimum values must fall back safely to 5 minutes
    for (const invalid of [
      '',
      '   ',
      'abc',
      '300000ms',
      '600000px',
      '-300000',
      '+300000',
      '0',
      '59999',
      '120000.5',
      '1e5',
      'NaN',
      'Infinity',
      '999999999999999999999999',
    ]) {
      process.env.STAFF_REAUTH_WINDOW_MS = invalid;
      assert.equal(
        UserStore.getStaffReauthWindowMs(),
        300_000,
        `STAFF_REAUTH_WINDOW_MS=${JSON.stringify(invalid)} must fall back to 300000`
      );
    }

    // Valid tightening configurations in [60_000, 300_000] are honored
    for (const valid of ['60000', '120000', '240000', '300000', ' 180000 ']) {
      process.env.STAFF_REAUTH_WINDOW_MS = valid;
      assert.equal(UserStore.getStaffReauthWindowMs(), Number(valid.trim()));
    }
  } finally {
    if (prev === undefined) delete process.env.STAFF_REAUTH_WINDOW_MS;
    else process.env.STAFF_REAUTH_WINDOW_MS = prev;
  }
});

test('P0-F3A.2: isSessionRecentlyReauthenticated rejects missing, invalid, future, predating, expired, revoked, and mismatched-user timestamps', () => {
  const prev = process.env.STAFF_REAUTH_WINDOW_MS;
  delete process.env.STAFF_REAUTH_WINDOW_MS;
  userStore.resetSessionTestClock();

  try {
    const now = Date.now();
    const makeSession = (overrides: Partial<UserSession> = {}): UserSession => ({
      id: 'sid_test_reauth_check',
      userId: 'usr_super_admin_1',
      tokenHash: 'hash_value',
      csrfToken: 'csrf_value',
      authTransport: 'bearer',
      createdAt: new Date(now - 600_000).toISOString(),
      lastActiveAt: new Date(now - 10_000).toISOString(),
      lastReauthAt: new Date(now - 1_000).toISOString(),
      expiresAt: new Date(now + 3_600_000).toISOString(),
      absoluteExpiresAt: new Date(now + 86_400_000).toISOString(),
      isRevoked: false,
      ...overrides,
    });

    // Valid fresh re-authentication
    assert.equal(userStore.isSessionRecentlyReauthenticated(makeSession(), 'usr_super_admin_1'), true);

    // Exact 5-minute boundary: 299,900 ms ago is valid; 300,001 ms ago is expired
    assert.equal(
      userStore.isSessionRecentlyReauthenticated(
        makeSession({ lastReauthAt: new Date(now - 299_900).toISOString() }),
        'usr_super_admin_1'
      ),
      true
    );
    assert.equal(
      userStore.isSessionRecentlyReauthenticated(
        makeSession({ lastReauthAt: new Date(now - 300_001).toISOString() }),
        'usr_super_admin_1'
      ),
      false
    );

    // Missing / undefined session or missing lastReauthAt
    assert.equal(userStore.isSessionRecentlyReauthenticated(undefined), false);
    assert.equal(userStore.isSessionRecentlyReauthenticated(makeSession({ lastReauthAt: null })), false);
    assert.equal(userStore.isSessionRecentlyReauthenticated(makeSession({ lastReauthAt: '' })), false);
    assert.equal(userStore.isSessionRecentlyReauthenticated(makeSession({ lastReauthAt: '   ' })), false);

    // Malformed / non-ISO / impossible-calendar timestamps
    for (const badTs of [
      'not-a-timestamp',
      '2026-02-30T12:00:00.000Z',
      '2026-13-01T00:00:00.000Z',
      '2026-12-22',
      String(now),
      'Tue, 22 Dec 2026 12:00:00 GMT',
    ]) {
      assert.equal(
        userStore.isSessionRecentlyReauthenticated(makeSession({ lastReauthAt: badTs }), 'usr_super_admin_1'),
        false,
        `Invalid timestamp ${JSON.stringify(badTs)} must be rejected`
      );
    }

    // Future-dated / unverifiable timestamps MUST be rejected (fixes prior nowMs < reauthMs bug)
    for (const futureOffset of [5_000, 60_000, 86_400_000, 365 * 86_400_000]) {
      assert.equal(
        userStore.isSessionRecentlyReauthenticated(
          makeSession({ lastReauthAt: new Date(now + futureOffset).toISOString() }),
          'usr_super_admin_1'
        ),
        false,
        `Future timestamp (+${futureOffset}ms) must be rejected`
      );
    }

    // Timestamp predating session creation (unverifiable / copied from an older session)
    assert.equal(
      userStore.isSessionRecentlyReauthenticated(
        makeSession({
          createdAt: new Date(now - 10_000).toISOString(),
          lastReauthAt: new Date(now - 20_000).toISOString(),
        }),
        'usr_super_admin_1'
      ),
      false
    );

    // Revoked session or expired session or mismatched user ID
    assert.equal(
      userStore.isSessionRecentlyReauthenticated(makeSession({ isRevoked: true }), 'usr_super_admin_1'),
      false
    );
    assert.equal(
      userStore.isSessionRecentlyReauthenticated(
        makeSession({ expiresAt: new Date(now - 1_000).toISOString() }),
        'usr_super_admin_1'
      ),
      false
    );
    assert.equal(
      userStore.isSessionRecentlyReauthenticated(makeSession(), 'usr_different_admin'),
      false
    );
  } finally {
    if (prev === undefined) delete process.env.STAFF_REAUTH_WINDOW_MS;
    else process.env.STAFF_REAUTH_WINDOW_MS = prev;
  }
});

test('P0-F3A.3: HTTP boundary enforcement, no stale reuse after 5 minutes, and over-cap STAFF_REAUTH_WINDOW_MS cannot extend window', async () => {
  const prevWindow = process.env.STAFF_REAUTH_WINDOW_MS;
  userStore.resetSessionTestClock();
  const { server, baseUrl } = await startNodeServer();
  const suffix = `${Date.now()}_f3a_boundary`;

  try {
    const sa = await createStaffWithRoles(baseUrl, `sa.f3a.bound.${suffix}@beyondfinancials.ng`, [
      UserRole.SUPER_ADMIN,
    ]);

    // Configure an oversized STAFF_REAUTH_WINDOW_MS = 30 minutes to verify hard 5-minute ceiling
    process.env.STAFF_REAUTH_WINDOW_MS = String(30 * 60 * 1000);

    const reauth = await reqJson(baseUrl, '/api/auth/reauthenticate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: { password: sa.password },
    });
    assert.equal(reauth.status, 200);
    assert.equal(reauth.json.data.windowSeconds, 300);
    const reauthMs = Date.parse(reauth.json.data.reauthenticatedAt);
    const validUntilMs = Date.parse(reauth.json.data.validUntil);
    assert.equal(validUntilMs - reauthMs, 5 * 60 * 1000);

    // At +4m 58s (inside 5-minute window) -> ALLOWED
    userStore.advanceSessionTestClockMs(4 * 60 * 1000 + 58 * 1000);
    const beforeBoundary = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: {
        firstName: 'Inside',
        lastName: 'Window',
        email: `inside.window.${suffix}@beyondfinancials.ng`,
        roles: [UserRole.SUPPORT],
      },
    });
    assert.equal(beforeBoundary.status, 201);

    // Advance +3s (now 5m 1s past reauth) -> REJECTED even though STAFF_REAUTH_WINDOW_MS=1800000
    userStore.advanceSessionTestClockMs(3 * 1000);
    const afterBoundary1 = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: {
        firstName: 'Past',
        lastName: 'Window',
        email: `past.window1.${suffix}@beyondfinancials.ng`,
        roles: [UserRole.SUPPORT],
      },
    });
    assert.equal(afterBoundary1.status, 403);
    assert.equal(afterBoundary1.json.error.code, 'REAUTH_REQUIRED');

    // Repeated attempt with stale re-auth must continue to fail (cannot be reused)
    const afterBoundary2 = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: {
        firstName: 'PastAgain',
        lastName: 'Window',
        email: `past.window2.${suffix}@beyondfinancials.ng`,
        roles: [UserRole.SUPPORT],
      },
    });
    assert.equal(afterBoundary2.status, 403);
    assert.equal(afterBoundary2.json.error.code, 'REAUTH_REQUIRED');

    // Failed password attempt during expired state must NOT refresh lastReauthAt
    const badRetry = await reqJson(baseUrl, '/api/auth/reauthenticate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: { password: 'WrongPassword#2026!' },
    });
    assert.equal(badRetry.status, 401);
    assert.equal(badRetry.json.error.code, 'INVALID_CREDENTIALS');

    const stillBlocked = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: {
        firstName: 'StillBlocked',
        lastName: 'Window',
        email: `still.blocked.${suffix}@beyondfinancials.ng`,
        roles: [UserRole.SUPPORT],
      },
    });
    assert.equal(stillBlocked.status, 403);
    assert.equal(stillBlocked.json.error.code, 'REAUTH_REQUIRED');

    // Tighter STAFF_REAUTH_WINDOW_MS = 2 minutes is honored and expires at 2m + 1s
    process.env.STAFF_REAUTH_WINDOW_MS = String(2 * 60 * 1000);
    const tightReauth = await reqJson(baseUrl, '/api/auth/reauthenticate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: { password: sa.password },
    });
    assert.equal(tightReauth.status, 200);
    assert.equal(tightReauth.json.data.windowSeconds, 120);

    userStore.advanceSessionTestClockMs(2 * 60 * 1000 + 1000);
    const tightExpired = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: {
        firstName: 'TightExpired',
        lastName: 'Window',
        email: `tight.expired.${suffix}@beyondfinancials.ng`,
        roles: [UserRole.SUPPORT],
      },
    });
    assert.equal(tightExpired.status, 403);
    assert.equal(tightExpired.json.error.code, 'REAUTH_REQUIRED');
  } finally {
    if (prevWindow === undefined) delete process.env.STAFF_REAUTH_WINDOW_MS;
    else process.env.STAFF_REAUTH_WINDOW_MS = prevWindow;
    userStore.resetSessionTestClock();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-F3A.4: Unverifiable stored timestamps (future, malformed, predating) are rejected over HTTP and all sensitive staff mutations enforce the 5-minute window + session isolation', async () => {
  const prevWindow = process.env.STAFF_REAUTH_WINDOW_MS;
  delete process.env.STAFF_REAUTH_WINDOW_MS;
  userStore.resetSessionTestClock();
  const { server, baseUrl } = await startNodeServer();
  const suffix = `${Date.now()}_f3a_all_ops`;

  try {
    const sa = await createStaffWithRoles(baseUrl, `sa.f3a.ops.${suffix}@beyondfinancials.ng`, [
      UserRole.SUPER_ADMIN,
    ]);
    const targetStaff = await createStaffWithRoles(
      baseUrl,
      `target.f3a.${suffix}@beyondfinancials.ng`,
      [UserRole.SUPPORT]
    );
    const secondSuperAdmin = await createStaffWithRoles(
      baseUrl,
      `sa2.f3a.${suffix}@beyondfinancials.ng`,
      [UserRole.SUPER_ADMIN]
    );

    // Open a second independent cookie session for the SAME SUPER_ADMIN to test session isolation & CSRF
    const cookieLogin = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      headers: { Origin: baseUrl, 'X-Auth-Client': 'web' },
      body: { email: sa.email, password: sa.password },
    });
    assert.equal(cookieLogin.status, 200);
    const sessionCookie = cookiePair(extractSetCookies(cookieLogin.headers), 'bf_session')
      || extractSetCookies(cookieLogin.headers)[0]?.split(';')[0]
      || null;
    assert.ok(sessionCookie, 'Expected session cookie on web login');
    const csrfToken = cookieLogin.json.data.csrfToken as string;
    assert.ok(csrfToken);

    // Re-authenticate Session A (Bearer) only
    const reauthA = await reqJson(baseUrl, '/api/auth/reauthenticate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: { password: sa.password },
    });
    assert.equal(reauthA.status, 200);

    // Create a pending invitation using fresh Session A so we can test resend & revoke endpoints too
    const createdInv = await reqJson(baseUrl, '/api/admin/staff/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: {
        firstName: 'Pending',
        lastName: 'Invitee',
        email: `pending.inv.${suffix}@beyondfinancials.ng`,
        roles: [UserRole.COMPLIANCE],
      },
    });
    assert.equal(createdInv.status, 201);
    const invitationId = createdInv.json.data.invitation.id as string;

    // Session B (cookie) MUST NOT inherit Session A's re-authentication
    const cookieBlocked = await reqJson(baseUrl, `/api/admin/staff/${targetStaff.userId}/roles`, {
      method: 'PATCH',
      headers: {
        Origin: baseUrl,
        Cookie: sessionCookie!,
        'X-CSRF-Token': csrfToken,
      },
      body: { roles: [UserRole.COMPLIANCE] },
    });
    assert.equal(cookieBlocked.status, 403);
    assert.equal(cookieBlocked.json.error.code, 'REAUTH_REQUIRED');

    // Cookie re-authentication still enforces CSRF protection
    const cookieReauthNoCsrf = await reqJson(baseUrl, '/api/auth/reauthenticate', {
      method: 'POST',
      headers: { Origin: baseUrl, Cookie: sessionCookie! },
      body: { password: sa.password },
    });
    assert.equal(cookieReauthNoCsrf.status, 403);
    assert.equal(cookieReauthNoCsrf.json.error.code, 'CSRF_TOKEN_MISSING');

    // Tamper Session A with unverifiable timestamps and verify HTTP middleware rejects each one
    for (const badTs of [
      null,
      'corrupted-timestamp',
      '2026-02-30T10:00:00.000Z',
      new Date(Date.now() + 60_000).toISOString(), // future timestamp
      new Date(Date.now() - 60_000).toISOString(), // predates session creation
    ]) {
      userStore.setSessionLastReauthAtForTests(sa.sessionId, badTs);
      const res = await reqJson(baseUrl, `/api/admin/staff/${targetStaff.userId}/roles`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${sa.token}` },
        body: { roles: [UserRole.COMPLIANCE] },
      });
      assert.equal(res.status, 403, `Expected 403 for tampered lastReauthAt=${JSON.stringify(badTs)}`);
      assert.equal(res.json.error.code, 'REAUTH_REQUIRED');
    }

    // Re-authenticate cleanly on Session A, then expire past 5 minutes and test ALL 8 sensitive endpoints
    const freshReauth = await reqJson(baseUrl, '/api/auth/reauthenticate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sa.token}` },
      body: { password: sa.password },
    });
    assert.equal(freshReauth.status, 200);

    userStore.advanceSessionTestClockMs(5 * 60 * 1000 + 1000);

    const sensitiveMutations: Array<{ label: string; method: string; path: string; body?: unknown }> = [
      {
        label: 'create invitation',
        method: 'POST',
        path: '/api/admin/staff/invitations',
        body: {
          firstName: 'Expired',
          lastName: 'Invite',
          email: `exp.inv.${suffix}@beyondfinancials.ng`,
          roles: [UserRole.SUPPORT],
        },
      },
      {
        label: 'resend invitation',
        method: 'POST',
        path: `/api/admin/staff/invitations/${invitationId}/resend`,
      },
      {
        label: 'revoke invitation',
        method: 'POST',
        path: `/api/admin/staff/invitations/${invitationId}/revoke`,
      },
      {
        label: 'assign/change staff roles',
        method: 'PATCH',
        path: `/api/admin/staff/${targetStaff.userId}/roles`,
        body: { roles: [UserRole.COMPLIANCE] },
      },
      {
        label: 'suspend staff',
        method: 'POST',
        path: `/api/admin/staff/${targetStaff.userId}/suspend`,
        body: { reason: 'Audit check' },
      },
      {
        label: 'reactivate staff',
        method: 'POST',
        path: `/api/admin/staff/${targetStaff.userId}/reactivate`,
      },
      {
        label: 'deactivate staff (including SUPER_ADMIN governance)',
        method: 'POST',
        path: `/api/admin/staff/${secondSuperAdmin.userId}/deactivate`,
        body: { reason: 'Governance check' },
      },
      {
        label: 'revoke staff sessions',
        method: 'POST',
        path: `/api/admin/staff/${targetStaff.userId}/sessions/revoke`,
      },
    ];

    for (const op of sensitiveMutations) {
      const res = await reqJson(baseUrl, op.path, {
        method: op.method,
        headers: { Authorization: `Bearer ${sa.token}` },
        body: op.body,
      });
      assert.equal(
        res.status,
        403,
        `Expected 403 REAUTH_REQUIRED after 5m expiry for ${op.label}, got ${res.status}`
      );
      assert.equal(res.json.error.code, 'REAUTH_REQUIRED', `Expected REAUTH_REQUIRED for ${op.label}`);
    }
  } finally {
    if (prevWindow === undefined) delete process.env.STAFF_REAUTH_WINDOW_MS;
    else process.env.STAFF_REAUTH_WINDOW_MS = prevWindow;
    userStore.resetSessionTestClock();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
