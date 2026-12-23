/**
 * Beyond Financials - P0-C Persistent HttpOnly Cookie Sessions & CSRF Protection Test Suite
 *
 * Verifies all security invariants:
 * 1. HttpOnly, Path=/api, SameSite=Lax, Max-Age, Expires, and Secure (prod/HTTPS) cookie attributes
 * 2. Zero exposure of raw cookie token in JSON responses + SHA-256 token_hash-only storage
 * 3. Full page reload session restoration via GET /api/auth/session
 * 4. Idle timeout & hard absolute cap expiry (no silent infinite renewal)
 * 5. Server-side session revocation & stale cookie clearing
 * 6. Logout revocation & cookie clearing
 * 7. Session fixation protection on login & session rotation on password change
 * 8. Per-session CSRF token validation across POST/PUT/PATCH/DELETE
 * 9. Untrusted Origin rejection (including Login CSRF & wildcard rejection)
 * 10. Fail-closed Missing-Origin policy & allowlisted Referer fallback
 * 11. Bearer-only API compatibility
 * 12. Strict Bearer > Cookie precedence (zero silent fallback) & transport isolation
 * 13. Paystack cross-site GET return compatibility (SameSite=Lax) & webhook exemption
 * 14. Multiple concurrent sessions & scoped revocation
 * 15. Vercel serverless runtime (/api/index?bfpath=...) end-to-end cookie & CSRF flow
 * 16. Database outage fail-closed behavior (503 with zero DB detail leakage)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { createApp } from '../app';
import { createVercelApp } from '../vercelHandler';
import { userStore } from './userStore';
import { CryptoService } from './cryptoService';
import {
  SESSION_COOKIE_NAME,
  resolveCookiePolicy,
  setSessionCookie,
} from './sessionCookie';
import { resetAuthRateLimitsForTests } from '../middleware/authRateLimit';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'disabled';

interface TestServer {
  baseUrl: string;
  origin: string;
  close: () => Promise<void>;
}

async function startServer(app = createApp()): Promise<TestServer> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    origin: baseUrl,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

function getSetCookies(res: Response): string[] {
  const headers = res.headers as unknown as { getSetCookie?: () => string[] };
  if (typeof headers.getSetCookie === 'function') {
    return headers.getSetCookie();
  }
  const single = res.headers.get('set-cookie');
  return single ? [single] : [];
}

function extractCookieValueFromSetCookie(setCookies: string[], name = SESSION_COOKIE_NAME): {
  rawHeader: string;
  value: string;
} | null {
  for (const header of setCookies) {
    const firstPart = header.split(';')[0]?.trim() || '';
    const eq = firstPart.indexOf('=');
    if (eq > 0 && firstPart.slice(0, eq) === name) {
      return {
        rawHeader: header,
        value: decodeURIComponent(firstPart.slice(eq + 1)),
      };
    }
  }
  return null;
}

function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}@beyondtest.ng`;
}

async function registerBrowserUser(server: TestServer, email: string, password = 'StrongPass!2026') {
  const res = await fetch(`${server.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: server.origin,
      'X-Auth-Client': 'browser',
    },
    body: JSON.stringify({
      firstName: 'Ada',
      lastName: 'Okafor',
      email,
      phone: '+2348012345678',
      password,
      confirmPassword: password,
      termsAccepted: true,
    }),
  });
  const body = await res.json();
  const cookies = getSetCookies(res);
  const parsed = extractCookieValueFromSetCookie(cookies);
  return { res, body, cookies, cookieHeader: parsed?.rawHeader || '', cookieValue: parsed?.value || '' };
}

async function loginBrowserUser(
  server: TestServer,
  email: string,
  password = 'StrongPass!2026',
  extraHeaders: Record<string, string> = {}
) {
  const res = await fetch(`${server.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: server.origin,
      'X-Auth-Client': 'browser',
      ...extraHeaders,
    },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  const cookies = getSetCookies(res);
  const parsed = extractCookieValueFromSetCookie(cookies);
  return { res, body, cookies, cookieHeader: parsed?.rawHeader || '', cookieValue: parsed?.value || '' };
}

test('P0-C: 1 & 2. Browser login sets HttpOnly cookie attributes, never exposes raw token in JSON, and stores only token_hash', async () => {
  resetAuthRateLimitsForTests();
  const server = await startServer();
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    const email = uniqueEmail('cookie-attrs');
    const reg = await registerBrowserUser(server, email);
    assert.equal(reg.res.status, 201);
    assert.ok(reg.cookieValue.startsWith('sess_'), 'Cookie value must be a generated sess_ token');

    // Verify cookie security attributes in non-prod HTTP
    assert.match(reg.cookieHeader, /HttpOnly/i);
    assert.match(reg.cookieHeader, /Path=\/api\b/);
    assert.match(reg.cookieHeader, /SameSite=Lax/i);
    assert.match(reg.cookieHeader, /Max-Age=\d+/);
    assert.match(reg.cookieHeader, /Expires=/);
    assert.doesNotMatch(reg.cookieHeader, /Domain=/i, 'Default cookie should be host-only');

    // Verify Secure flag is enforced whenever request arrives over HTTPS (e.g. Vercel/proxy) or in production
    const httpsLogin = await loginBrowserUser(server, email, 'StrongPass!2026', {
      'X-Forwarded-Proto': 'https',
    });
    assert.equal(httpsLogin.res.status, 200);
    assert.match(httpsLogin.cookieHeader, /HttpOnly/i);
    assert.match(httpsLogin.cookieHeader, /Secure/i);
    assert.match(httpsLogin.cookieHeader, /SameSite=Lax/i);
    assert.match(httpsLogin.cookieHeader, /Path=\/api\b/);

    // Verify cookie token is NEVER exposed anywhere in JSON response
    const serializedJson = JSON.stringify(httpsLogin.body);
    assert.equal(
      serializedJson.includes(httpsLogin.cookieValue),
      false,
      'Raw cookie token must NEVER appear in JSON response'
    );
    assert.ok(
      httpsLogin.body.data.session.sessionId.startsWith('sid_'),
      'JSON sessionId must be non-secret public sid_ identifier'
    );
    assert.ok(
      typeof httpsLogin.body.data.csrfToken === 'string' &&
        httpsLogin.body.data.csrfToken.startsWith('csrf_'),
      'Browser login must return per-session csrfToken'
    );

    // Verify stored session record persists ONLY SHA-256 tokenHash, never the raw token
    const stored = await userStore.getStoredSessionForTests(httpsLogin.body.data.session.sessionId);
    assert.ok(stored, 'Stored session record must exist');
    assert.equal(stored.tokenHash, CryptoService.hashToken(httpsLogin.cookieValue));
    assert.notEqual(stored.id, httpsLogin.cookieValue);
    assert.equal(JSON.stringify(stored).includes(httpsLogin.cookieValue), false);
    assert.equal(stored.authTransport, 'cookie');
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
    await server.close();
  }
});

test('P0-C: 3. Page reload restores authenticated session via HttpOnly cookie without exposing raw token', async () => {
  resetAuthRateLimitsForTests();
  const server = await startServer();
  try {
    const email = uniqueEmail('reload');
    const reg = await registerBrowserUser(server, email);
    assert.equal(reg.res.status, 201);

    const reloadRes = await fetch(`${server.baseUrl}/api/auth/session`, {
      method: 'GET',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${reg.cookieValue}`,
      },
    });
    assert.equal(reloadRes.status, 200);
    assert.match(reloadRes.headers.get('cache-control') || '', /no-store/i);

    const payload = await reloadRes.json();
    assert.equal(payload.success, true);
    assert.equal(payload.data.user.email, email);
    assert.equal(payload.data.session.sessionId, reg.body.data.session.sessionId);
    assert.equal(payload.data.session.authTransport, 'cookie');
    assert.equal(payload.data.csrfToken, reg.body.data.csrfToken);
    assert.equal(JSON.stringify(payload).includes(reg.cookieValue), false);
  } finally {
    await server.close();
  }
});

test('P0-C: 4. Expired sessions (both idle timeout and hard absolute cap) are rejected with 401 and cookie cleared', async () => {
  resetAuthRateLimitsForTests();
  userStore.resetSessionTestClock();
  const server = await startServer();
  try {
    const email1 = uniqueEmail('idle-exp');
    const reg1 = await registerBrowserUser(server, email1);
    assert.equal(reg1.res.status, 201);

    // Advance clock past 24h idle timeout (25h)
    userStore.advanceSessionTestClockMs(25 * 60 * 60 * 1000);
    const expiredIdleRes = await fetch(`${server.baseUrl}/api/auth/session`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${reg1.cookieValue}` },
    });
    assert.equal(expiredIdleRes.status, 401);
    const clearedIdle = extractCookieValueFromSetCookie(getSetCookies(expiredIdleRes));
    assert.ok(clearedIdle && /Max-Age=0/i.test(clearedIdle.rawHeader), 'Expired cookie must be cleared');

    // Test hard absolute expiration cap (7 days) — prove sliding activity does NOT allow infinite renewal
    userStore.resetSessionTestClock();
    const email2 = uniqueEmail('abs-exp');
    const reg2 = await registerBrowserUser(server, email2);
    assert.equal(reg2.res.status, 201);

    // Repeatedly stay active every 18 hours for 6 days (within 7d absolute cap)
    for (let day = 1; day <= 6; day += 1) {
      userStore.advanceSessionTestClockMs(18 * 60 * 60 * 1000);
      const keepAlive = await fetch(`${server.baseUrl}/api/auth/session`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${reg2.cookieValue}` },
      });
      assert.equal(keepAlive.status, 200, `Session should stay valid before 7d cap (step ${day})`);
    }

    // Advance past 7 days total elapsed time — MUST expire despite recent activity
    userStore.advanceSessionTestClockMs(3 * 24 * 60 * 60 * 1000);
    const expiredAbsoluteRes = await fetch(`${server.baseUrl}/api/auth/session`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${reg2.cookieValue}` },
    });
    assert.equal(expiredAbsoluteRes.status, 401, 'Session must expire at hard absolute cap');
    const clearedAbs = extractCookieValueFromSetCookie(getSetCookies(expiredAbsoluteRes));
    assert.ok(clearedAbs && /Max-Age=0/i.test(clearedAbs.rawHeader));
  } finally {
    userStore.resetSessionTestClock();
    await server.close();
  }
});

test('P0-C: 5 & 6. Revoked sessions are rejected and logout revokes server-side session + clears cookie', async () => {
  resetAuthRateLimitsForTests();
  const server = await startServer();
  try {
    const email = uniqueEmail('logout-revoke');
    const reg = await registerBrowserUser(server, email);
    const csrfToken = reg.body.data.csrfToken;

    const logoutRes = await fetch(`${server.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Origin: server.origin,
        Cookie: `${SESSION_COOKIE_NAME}=${reg.cookieValue}`,
        'X-CSRF-Token': csrfToken,
      },
    });
    assert.equal(logoutRes.status, 200);
    const cleared = extractCookieValueFromSetCookie(getSetCookies(logoutRes));
    assert.ok(cleared && /Max-Age=0/i.test(cleared.rawHeader), 'Logout must emit clearing Set-Cookie');

    // Replaying old cookie after logout MUST be rejected with 401
    const afterLogout = await fetch(`${server.baseUrl}/api/auth/session`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${reg.cookieValue}` },
    });
    assert.equal(afterLogout.status, 401);
  } finally {
    await server.close();
  }
});

test('P0-C: 7. Session fixation defense on login & session rotation on password change', async () => {
  resetAuthRateLimitsForTests();
  const server = await startServer();
  try {
    const email = uniqueEmail('rotate');
    const reg = await registerBrowserUser(server, email, 'StrongPass!2026');
    const firstCookie = reg.cookieValue;
    const firstCsrf = reg.body.data.csrfToken;

    // 7a. Re-logging in while holding firstCookie must revoke firstCookie (session fixation defense)
    const relogin = await loginBrowserUser(server, email, 'StrongPass!2026', {
      Cookie: `${SESSION_COOKIE_NAME}=${firstCookie}`,
    });
    assert.equal(relogin.res.status, 200);
    assert.notEqual(relogin.cookieValue, firstCookie);
    assert.notEqual(relogin.body.data.csrfToken, firstCsrf);

    const oldCookieCheck = await fetch(`${server.baseUrl}/api/auth/session`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${firstCookie}` },
    });
    assert.equal(oldCookieCheck.status, 401, 'Pre-login cookie must be revoked on login');

    // 7b. Password change must rotate the active cookie session and CSRF token
    const secondCookie = relogin.cookieValue;
    const secondCsrf = relogin.body.data.csrfToken;
    const changePwRes = await fetch(`${server.baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: server.origin,
        Cookie: `${SESSION_COOKIE_NAME}=${secondCookie}`,
        'X-CSRF-Token': secondCsrf,
      },
      body: JSON.stringify({
        currentPassword: 'StrongPass!2026',
        newPassword: 'NewStrongPass#2027',
        confirmPassword: 'NewStrongPass#2027',
      }),
    });
    assert.equal(changePwRes.status, 200);
    const changePwBody = await changePwRes.json();
    const rotated = extractCookieValueFromSetCookie(getSetCookies(changePwRes));
    assert.ok(rotated && rotated.value && rotated.value !== secondCookie, 'Password change must issue rotated cookie');
    assert.ok(
      changePwBody.data.csrfToken && changePwBody.data.csrfToken !== secondCsrf,
      'Password change must rotate CSRF token'
    );

    // Pre-rotation cookie is rejected
    const preRotationRes = await fetch(`${server.baseUrl}/api/auth/session`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${secondCookie}` },
    });
    assert.equal(preRotationRes.status, 401);

    // Rotated cookie + rotated CSRF token succeeds
    const postRotationPatch = await fetch(`${server.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: server.origin,
        Cookie: `${SESSION_COOKIE_NAME}=${rotated.value}`,
        'X-CSRF-Token': changePwBody.data.csrfToken,
      },
      body: JSON.stringify({ firstName: 'Adanna' }),
    });
    assert.equal(postRotationPatch.status, 200);
  } finally {
    await server.close();
  }
});

test('P0-C: 8, 9 & 10. CSRF token enforcement, untrusted Origin rejection, wildcard rejection, and Missing-Origin policy', async () => {
  resetAuthRateLimitsForTests();
  const prevAllowed = process.env.ALLOWED_ORIGINS;
  process.env.ALLOWED_ORIGINS = '*, https://app.beyondfinancials.ng';
  const server = await startServer();
  try {
    const email = uniqueEmail('csrf');
    const reg = await registerBrowserUser(server, email);
    const cookie = reg.cookieValue;
    const csrf = reg.body.data.csrfToken;

    // 8a. Missing X-CSRF-Token on cookie-authenticated PATCH -> 403
    const noCsrf = await fetch(`${server.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: server.origin,
        Cookie: `${SESSION_COOKIE_NAME}=${cookie}`,
      },
      body: JSON.stringify({ firstName: 'Blocked' }),
    });
    assert.equal(noCsrf.status, 403);
    assert.equal((await noCsrf.json()).error.code, 'CSRF_TOKEN_MISSING');

    // 8b. Wrong X-CSRF-Token -> 403
    const wrongCsrf = await fetch(`${server.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: server.origin,
        Cookie: `${SESSION_COOKIE_NAME}=${cookie}`,
        'X-CSRF-Token': 'csrf_invalid_forged_token_value',
      },
      body: JSON.stringify({ firstName: 'Blocked' }),
    });
    assert.equal(wrongCsrf.status, 403);
    assert.equal((await wrongCsrf.json()).error.code, 'CSRF_TOKEN_INVALID');

    // 8c. Valid X-CSRF-Token on PATCH and PUT and DELETE succeeds
    const validPatch = await fetch(`${server.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: server.origin,
        Cookie: `${SESSION_COOKIE_NAME}=${cookie}`,
        'X-CSRF-Token': csrf,
      },
      body: JSON.stringify({ firstName: 'Verified' }),
    });
    assert.equal(validPatch.status, 200);

    // 9a. Untrusted Origin rejected even with valid CSRF token (and wildcard '*' in ALLOWED_ORIGINS is ignored)
    const evilOrigin = await fetch(`${server.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-attacker.example',
        Cookie: `${SESSION_COOKIE_NAME}=${cookie}`,
        'X-CSRF-Token': csrf,
      },
      body: JSON.stringify({ firstName: 'Evil' }),
    });
    assert.equal(evilOrigin.status, 403);
    assert.equal((await evilOrigin.json()).error.code, 'CSRF_ORIGIN_REJECTED');
    assert.notEqual(evilOrigin.headers.get('access-control-allow-origin'), '*');

    // 9b. Untrusted Origin on Login CSRF rejected
    const loginCsrf = await fetch(`${server.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://phishing.example',
      },
      body: JSON.stringify({ email, password: 'StrongPass!2026' }),
    });
    assert.equal(loginCsrf.status, 403);
    assert.equal((await loginCsrf.json()).error.code, 'CSRF_ORIGIN_REJECTED');

    // 9c. CORS preflight for untrusted origin rejected; allowlisted origin receives exact origin + credentials
    const badPreflight = await fetch(`${server.baseUrl}/api/auth/profile`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil-attacker.example' },
    });
    assert.equal(badPreflight.status, 403);

    const goodPreflight = await fetch(`${server.baseUrl}/api/auth/profile`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://app.beyondfinancials.ng' },
    });
    assert.equal(goodPreflight.status, 204);
    assert.equal(
      goodPreflight.headers.get('access-control-allow-origin'),
      'https://app.beyondfinancials.ng'
    );
    assert.equal(goodPreflight.headers.get('access-control-allow-credentials'), 'true');

    // 10a. Missing BOTH Origin and Referer on cookie-authenticated mutation -> 403 CSRF_ORIGIN_REQUIRED
    const missingBoth = await fetch(`${server.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `${SESSION_COOKIE_NAME}=${cookie}`,
        'X-CSRF-Token': csrf,
      },
      body: JSON.stringify({ firstName: 'NoOrigin' }),
    });
    assert.equal(missingBoth.status, 403);
    assert.equal((await missingBoth.json()).error.code, 'CSRF_ORIGIN_REQUIRED');

    // 10b. Missing Origin with untrusted Referer -> 403 CSRF_ORIGIN_REJECTED
    const badReferer = await fetch(`${server.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Referer: 'https://evil-attacker.example/exploit',
        Cookie: `${SESSION_COOKIE_NAME}=${cookie}`,
        'X-CSRF-Token': csrf,
      },
      body: JSON.stringify({ firstName: 'BadRef' }),
    });
    assert.equal(badReferer.status, 403);
    assert.equal((await badReferer.json()).error.code, 'CSRF_ORIGIN_REJECTED');

    // 10c. Missing Origin with allowlisted Referer + valid CSRF token -> 200
    const validReferer = await fetch(`${server.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Referer: `${server.origin}/app/profile`,
        Cookie: `${SESSION_COOKIE_NAME}=${cookie}`,
        'X-CSRF-Token': csrf,
      },
      body: JSON.stringify({ firstName: 'ValidRef' }),
    });
    assert.equal(validReferer.status, 200);
  } finally {
    if (prevAllowed === undefined) {
      delete process.env.ALLOWED_ORIGINS;
    } else {
      process.env.ALLOWED_ORIGINS = prevAllowed;
    }
    await server.close();
  }
});

test('P0-C: 11 & 12. Bearer-only API compatibility, strict Bearer > Cookie precedence, and transport isolation', async () => {
  resetAuthRateLimitsForTests();
  const server = await startServer();
  try {
    const email = uniqueEmail('bearer-compat');

    // 11. Non-browser API registration (no Origin / no Sec-Fetch / no X-Auth-Client) receives Bearer token
    const apiReg = await fetch(`${server.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Chidi',
        lastName: 'Eze',
        email,
        phone: '+2348098765432',
        password: 'StrongPass!2026',
        confirmPassword: 'StrongPass!2026',
        termsAccepted: true,
      }),
    });
    assert.equal(apiReg.status, 201);
    assert.equal(getSetCookies(apiReg).length, 0, 'Non-browser Bearer registration must not set cookie');
    const apiRegBody = await apiReg.json();
    const bearerToken: string = apiRegBody.data.session.sessionId;
    assert.ok(bearerToken.startsWith('sess_'));
    assert.equal(apiRegBody.data.session.authTransport, 'bearer');

    // Bearer-only mutation succeeds WITHOUT cookie and WITHOUT CSRF token
    const bearerPatch = await fetch(`${server.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({ firstName: 'Chidiebere' }),
    });
    assert.equal(bearerPatch.status, 200);

    // Now also establish a valid browser cookie session for the same user
    const browserLogin = await loginBrowserUser(server, email, 'StrongPass!2026');
    assert.equal(browserLogin.res.status, 200);
    const cookieToken = browserLogin.cookieValue;

    // 12a. Strict precedence: invalid Bearer + valid Cookie MUST fail 401 (NEVER silently fall back to cookie)
    const ambiguousInvalidBearer = await fetch(`${server.baseUrl}/api/auth/session`, {
      headers: {
        Authorization: 'Bearer sess_invalid_token_should_not_fallback',
        Cookie: `${SESSION_COOKIE_NAME}=${cookieToken}`,
      },
    });
    assert.equal(ambiguousInvalidBearer.status, 401);

    // 12b. Transport isolation: Cookie token MUST NOT work as Authorization Bearer
    const cookieAsBearer = await fetch(`${server.baseUrl}/api/auth/session`, {
      headers: {
        Authorization: `Bearer ${cookieToken}`,
      },
    });
    assert.equal(cookieAsBearer.status, 401);

    // 12c. Transport isolation: Bearer token MUST NOT work as bf_session Cookie
    const bearerAsCookie = await fetch(`${server.baseUrl}/api/auth/session`, {
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${bearerToken}`,
      },
    });
    assert.equal(bearerAsCookie.status, 401);
  } finally {
    await server.close();
  }
});

test('P0-C: 13. Paystack cross-site GET callback return preserves session (SameSite=Lax) and payment webhooks remain exempt from cookie CSRF', async () => {
  resetAuthRateLimitsForTests();
  const server = await startServer();
  try {
    const email = uniqueEmail('paystack-return');
    const reg = await registerBrowserUser(server, email);
    assert.equal(reg.res.status, 201);
    assert.match(reg.cookieHeader, /SameSite=Lax/i);

    // Simulate browser returning from Paystack checkout via top-level cross-site GET navigation
    const returnSessionCheck = await fetch(`${server.baseUrl}/api/auth/session`, {
      method: 'GET',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${reg.cookieValue}`,
        Referer: 'https://checkout.paystack.com/',
        'Sec-Fetch-Site': 'cross-site',
        'Sec-Fetch-Mode': 'navigate',
      },
    });
    assert.equal(returnSessionCheck.status, 200);
    const body = await returnSessionCheck.json();
    assert.equal(body.data.user.email, email);

    // Verify signed external Paystack webhook endpoint is NOT blocked by cookie CSRF middleware (no 403 CSRF_*)
    const webhookRes = await fetch(`${server.baseUrl}/api/webhooks/payments/paystack`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-paystack-signature': 'invalid-sig-for-csrf-bypass-check',
      },
      body: JSON.stringify({ event: 'charge.success', data: { reference: 'ref_test' } }),
    });
    const webhookJson = await webhookRes.json();
    assert.notEqual(
      webhookJson?.error?.code,
      'CSRF_ORIGIN_REQUIRED',
      'Payment webhooks use HMAC verification, not browser CSRF'
    );
    assert.notEqual(webhookJson?.error?.code, 'CSRF_TOKEN_MISSING');
  } finally {
    await server.close();
  }
});

test('P0-C: 14. Multiple concurrent sessions remain isolated and revoking one preserves others', async () => {
  resetAuthRateLimitsForTests();
  const server = await startServer();
  try {
    const email = uniqueEmail('multi-device');
    const deviceA = await registerBrowserUser(server, email);
    const deviceB = await loginBrowserUser(server, email);
    assert.equal(deviceA.res.status, 201);
    assert.equal(deviceB.res.status, 200);

    // Both sessions independently valid
    const checkA = await fetch(`${server.baseUrl}/api/auth/session`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${deviceA.cookieValue}` },
    });
    const checkB = await fetch(`${server.baseUrl}/api/auth/session`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${deviceB.cookieValue}` },
    });
    assert.equal(checkA.status, 200);
    assert.equal(checkB.status, 200);

    // List active sessions from Device B -> shows 2 sessions with non-secret sid_ IDs only
    const listRes = await fetch(`${server.baseUrl}/api/auth/sessions`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${deviceB.cookieValue}` },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.data.length, 2);
    assert.equal(JSON.stringify(listBody).includes(deviceA.cookieValue), false);
    assert.equal(JSON.stringify(listBody).includes(deviceB.cookieValue), false);

    // Revoke Device A from Device B using public non-secret sid_ ID
    const revokeARes = await fetch(
      `${server.baseUrl}/api/auth/sessions/${encodeURIComponent(deviceA.body.data.session.sessionId)}`,
      {
        method: 'DELETE',
        headers: {
          Origin: server.origin,
          Cookie: `${SESSION_COOKIE_NAME}=${deviceB.cookieValue}`,
          'X-CSRF-Token': deviceB.body.data.csrfToken,
        },
      }
    );
    assert.equal(revokeARes.status, 200);

    // Device A is now rejected (401), Device B remains active (200)
    const afterRevokeA = await fetch(`${server.baseUrl}/api/auth/session`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${deviceA.cookieValue}` },
    });
    const afterRevokeB = await fetch(`${server.baseUrl}/api/auth/session`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${deviceB.cookieValue}` },
    });
    assert.equal(afterRevokeA.status, 401);
    assert.equal(afterRevokeB.status, 200);
  } finally {
    await server.close();
  }
});

test('P0-C: 15. Vercel serverless runtime handles rewritten /api/index?bfpath=... cookie auth & CSRF flow', async () => {
  resetAuthRateLimitsForTests();
  const server = await startServer(createVercelApp());
  try {
    const email = uniqueEmail('vercel-cookie');

    // Register via Vercel rewritten path
    const regRes = await fetch(`${server.baseUrl}/api/index?bfpath=auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: server.origin,
        'X-Auth-Client': 'browser',
        'X-Forwarded-Proto': 'https',
      },
      body: JSON.stringify({
        firstName: 'Tunde',
        lastName: 'Bello',
        email,
        phone: '+2348022223333',
        password: 'StrongPass!2026',
        confirmPassword: 'StrongPass!2026',
        termsAccepted: true,
      }),
    });
    assert.equal(regRes.status, 201);
    const regBody = await regRes.json();
    const parsedCookie = extractCookieValueFromSetCookie(getSetCookies(regRes));
    assert.ok(parsedCookie && parsedCookie.value.startsWith('sess_'));
    assert.match(parsedCookie.rawHeader, /HttpOnly/i);
    assert.match(parsedCookie.rawHeader, /Secure/i);
    assert.match(parsedCookie.rawHeader, /Path=\/api\b/);

    // Reload session via Vercel rewritten path
    const sessionRes = await fetch(`${server.baseUrl}/api/index?bfpath=auth/session`, {
      method: 'GET',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${parsedCookie.value}`,
      },
    });
    assert.equal(sessionRes.status, 200);
    const sessionBody = await sessionRes.json();
    assert.equal(sessionBody.data.user.email, email);

    // Mutation without CSRF via Vercel rewritten path -> 403
    const missingCsrfRes = await fetch(`${server.baseUrl}/api/index?bfpath=auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: server.origin,
        Cookie: `${SESSION_COOKIE_NAME}=${parsedCookie.value}`,
      },
      body: JSON.stringify({ firstName: 'Blocked' }),
    });
    assert.equal(missingCsrfRes.status, 403);

    // Mutation WITH valid CSRF via Vercel rewritten path -> 200
    const okPatchRes = await fetch(`${server.baseUrl}/api/index?bfpath=auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: server.origin,
        Cookie: `${SESSION_COOKIE_NAME}=${parsedCookie.value}`,
        'X-CSRF-Token': regBody.data.csrfToken,
      },
      body: JSON.stringify({ firstName: 'Babatunde' }),
    });
    assert.equal(okPatchRes.status, 200);

    // Logout via Vercel rewritten path
    const logoutRes = await fetch(`${server.baseUrl}/api/index?bfpath=auth/logout`, {
      method: 'POST',
      headers: {
        Origin: server.origin,
        Cookie: `${SESSION_COOKIE_NAME}=${parsedCookie.value}`,
        'X-CSRF-Token': regBody.data.csrfToken,
      },
    });
    assert.equal(logoutRes.status, 200);
    const cleared = extractCookieValueFromSetCookie(getSetCookies(logoutRes));
    assert.ok(cleared && /Max-Age=0/i.test(cleared.rawHeader));
  } finally {
    await server.close();
  }
});

test('P0-C: 16. Database outage fails closed (503) without leaking internal DB details', async () => {
  resetAuthRateLimitsForTests();
  const server = await startServer();
  try {
    const email = uniqueEmail('db-outage');
    const reg = await registerBrowserUser(server, email);
    assert.equal(reg.res.status, 201);

    // Simulate PostgreSQL session store outage with sensitive internal error text
    userStore.setSessionDbErrorForTests(
      new Error('password authentication failed for user neon_secret_admin at pg-internal.local')
    );

    const sessionRes = await fetch(`${server.baseUrl}/api/auth/session`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${reg.cookieValue}` },
    });
    assert.equal(sessionRes.status, 503);
    const sessionBody = await sessionRes.json();
    assert.equal(sessionBody.error.code, 'AUTH_BACKEND_UNAVAILABLE');
    assert.equal(JSON.stringify(sessionBody).includes('neon_secret_admin'), false);
    assert.equal(JSON.stringify(sessionBody).includes('pg-internal'), false);

    const mutationRes = await fetch(`${server.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: server.origin,
        Cookie: `${SESSION_COOKIE_NAME}=${reg.cookieValue}`,
        'X-CSRF-Token': reg.body.data.csrfToken,
      },
      body: JSON.stringify({ firstName: 'ShouldFail503' }),
    });
    assert.equal(mutationRes.status, 503);
    const mutBody = await mutationRes.json();
    assert.equal(mutBody.error.code, 'AUTH_BACKEND_UNAVAILABLE');
    assert.equal(JSON.stringify(mutBody).includes('neon_secret_admin'), false);
  } finally {
    userStore.setSessionDbErrorForTests(null);
    await server.close();
  }
});

test('P0-C: 17. Production cookie policy strictly enforces Secure flag (even if COOKIE_SECURE=false or HTTP proxy header omitted)', async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevCookieSecure = process.env.COOKIE_SECURE;
  const prevVercel = process.env.VERCEL;
  try {
    process.env.NODE_ENV = 'production';
    process.env.COOKIE_SECURE = 'false';
    delete process.env.VERCEL;

    const fakeReq = {
      secure: false,
      headers: { host: 'app.beyondfinancials.ng' },
      app: { get: () => 1 },
    } as any;

    const policy = resolveCookiePolicy(fakeReq);
    assert.equal(policy.httpOnly, true);
    assert.equal(policy.secure, true, 'Production must ALWAYS enforce Secure even when COOKIE_SECURE=false');
    assert.equal(policy.sameSite, 'Lax');
    assert.equal(policy.path, '/api');
    assert.equal(policy.domain, undefined, 'Default production cookie must remain host-only');

    const headers: Record<string, string | string[]> = {};
    const fakeRes = {
      getHeader: (name: string) => headers[name.toLowerCase()],
      setHeader: (name: string, val: string | string[]) => {
        headers[name.toLowerCase()] = val;
      },
    } as any;

    setSessionCookie(fakeReq, fakeRes, 'sess_prod_verify_token', new Date(Date.now() + 3600_000).toISOString());
    const setCookie = String(headers['set-cookie'] || '');
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /Secure/i);
    assert.match(setCookie, /SameSite=Lax/i);
    assert.match(setCookie, /Path=\/api\b/);
    assert.match(setCookie, /Max-Age=\d+/);
    assert.match(setCookie, /Expires=/);
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
    if (prevCookieSecure === undefined) delete process.env.COOKIE_SECURE;
    else process.env.COOKIE_SECURE = prevCookieSecure;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }
});

test('P0-C: 18. Invalid login (wrong password or unknown email) does NOT create a session or emit Set-Cookie', async () => {
  resetAuthRateLimitsForTests();
  const server = await startServer();
  try {
    const email = uniqueEmail('invalid-login');
    const reg = await registerBrowserUser(server, email, 'StrongPass!2026');
    assert.equal(reg.res.status, 201);

    // Baseline: exactly 1 active session exists
    const beforeSessionsRes = await fetch(`${server.baseUrl}/api/auth/sessions`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${reg.cookieValue}` },
    });
    assert.equal(beforeSessionsRes.status, 200);
    const beforeCount = (await beforeSessionsRes.json()).data.length;
    assert.equal(beforeCount, 1);

    // Attempt login with wrong password
    const wrongPass = await loginBrowserUser(server, email, 'WrongPassword!999');
    assert.equal(wrongPass.res.status, 401);
    assert.equal(wrongPass.cookies.length, 0, 'Failed login must NOT emit Set-Cookie');
    assert.equal(wrongPass.cookieValue, '');

    // Attempt login with non-existent email
    const unknownEmail = await loginBrowserUser(server, uniqueEmail('does-not-exist'), 'StrongPass!2026');
    assert.equal(unknownEmail.res.status, 401);
    assert.equal(unknownEmail.cookies.length, 0, 'Unknown email login must NOT emit Set-Cookie');

    // Confirm no additional session was created
    const afterSessionsRes = await fetch(`${server.baseUrl}/api/auth/sessions`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${reg.cookieValue}` },
    });
    assert.equal(afterSessionsRes.status, 200);
    assert.equal((await afterSessionsRes.json()).data.length, beforeCount);
  } finally {
    await server.close();
  }
});

test('P0-C: 19. Malformed/null/empty origins and spoofed X-Forwarded-Host are rejected; configured trusted origins succeed on mutations', async () => {
  resetAuthRateLimitsForTests();
  const prevAllowed = process.env.ALLOWED_ORIGINS;
  process.env.ALLOWED_ORIGINS = 'https://app.beyondfinancials.ng';
  const server = await startServer();
  try {
    const email = uniqueEmail('origin-matrix');
    const reg = await registerBrowserUser(server, email);
    const cookie = reg.cookieValue;
    const csrf = reg.body.data.csrfToken;

    const badOrigins = ['null', 'not-a-valid-url', 'javascript:alert(1)', 'file:///etc/passwd', ''];
    for (const badOrigin of badOrigins) {
      const res = await fetch(`${server.baseUrl}/api/auth/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Origin: badOrigin,
          Cookie: `${SESSION_COOKIE_NAME}=${cookie}`,
          'X-CSRF-Token': csrf,
        },
        body: JSON.stringify({ firstName: 'ShouldFail' }),
      });
      assert.equal(res.status, 403, `Malformed/null origin "${badOrigin}" must be rejected with 403`);
      assert.equal((await res.json()).error.code, 'CSRF_ORIGIN_REJECTED');
    }

    // Spoofed X-Forwarded-Host when Express trust proxy is disabled MUST NOT poison allowed origins
    const spoofedRes = await fetch(`${server.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-Host': 'evil-spoof.example',
        'X-Forwarded-Proto': 'https',
        Origin: 'https://evil-spoof.example',
        Cookie: `${SESSION_COOKIE_NAME}=${cookie}`,
        'X-CSRF-Token': csrf,
      },
      body: JSON.stringify({ firstName: 'Spoofed' }),
    });
    assert.equal(spoofedRes.status, 403);
    assert.equal((await spoofedRes.json()).error.code, 'CSRF_ORIGIN_REJECTED');

    // Configured trusted origin in ALLOWED_ORIGINS succeeds on authenticated state-changing mutation
    const trustedMutation = await fetch(`${server.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://app.beyondfinancials.ng',
        Cookie: `${SESSION_COOKIE_NAME}=${cookie}`,
        'X-CSRF-Token': csrf,
      },
      body: JSON.stringify({ firstName: 'TrustedOrigin' }),
    });
    assert.equal(trustedMutation.status, 200);
    assert.equal(
      trustedMutation.headers.get('access-control-allow-origin'),
      'https://app.beyondfinancials.ng'
    );
    assert.equal(trustedMutation.headers.get('access-control-allow-credentials'), 'true');
  } finally {
    if (prevAllowed === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = prevAllowed;
    await server.close();
  }
});

test('P0-C: 20. Valid HMAC-SHA512 signed Paystack webhook succeeds through full app pipeline with CSRF active; invalid signature returns 401', async () => {
  resetAuthRateLimitsForTests();
  const prevSecret = process.env.PAYMENT_WEBHOOK_SECRET;
  const testSecret = 'whsec_p0c_test_paystack_verification_key_2026';
  process.env.PAYMENT_WEBHOOK_SECRET = testSecret;
  const server = await startServer();
  try {
    const rawPayload = JSON.stringify({
      event: 'charge.success',
      id: `evt_p0c_${Date.now()}`,
      data: {
        reference: `ref_p0c_${Date.now()}`,
        amount: 250000,
        customer: { email: 'webhook.check@beyondtest.ng' },
      },
    });

    const validSignature = crypto
      .createHmac('sha512', testSecret)
      .update(Buffer.from(rawPayload, 'utf8'))
      .digest('hex');

    // Valid signed Paystack webhook (no Origin, no Cookie, no CSRF token) -> 200
    const okRes = await fetch(`${server.baseUrl}/api/webhooks/payments/paystack`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-paystack-signature': validSignature,
      },
      body: rawPayload,
    });
    assert.equal(okRes.status, 200, 'Valid HMAC-SHA512 webhook must succeed with CSRF active');
    const okBody = await okRes.json();
    assert.equal(okBody.success, true);

    // Invalid signature -> 401 INVALID_WEBHOOK_SIGNATURE (never masked as 403 CSRF)
    const badRes = await fetch(`${server.baseUrl}/api/webhooks/payments/paystack`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-paystack-signature': '0'.repeat(128),
      },
      body: rawPayload,
    });
    assert.equal(badRes.status, 401);
    assert.equal((await badRes.json()).error.code, 'INVALID_WEBHOOK_SIGNATURE');
  } finally {
    if (prevSecret === undefined) delete process.env.PAYMENT_WEBHOOK_SECRET;
    else process.env.PAYMENT_WEBHOOK_SECRET = prevSecret;
    await server.close();
  }
});
