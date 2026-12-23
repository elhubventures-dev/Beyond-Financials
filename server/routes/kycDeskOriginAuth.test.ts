/**
 * Beyond Financials - KYC Compliance Desk Origin, CSRF, Staff-Session & Break-Glass Regression Suite
 *
 * Verifies:
 * 1. Environment-appropriate proxy trust & Origin allowlist resolution:
 *    - Cloud Run preview (NODE_ENV=development + K_SERVICE + APP_URL) trusts 1 proxy hop,
 *      accepts exact APP_URL and exact trusted X-Forwarded-Host, and rejects unrelated origins.
 *    - Production strictly excludes temporary preview/local/non-HTTPS origins from allowlists.
 *    - Direct local dev & test modes keep trust proxy disabled and reject spoofed X-Forwarded-Host.
 *    - Wildcard CORS is never emitted.
 * 2. Normal SUPER_ADMIN and COMPLIANCE browser cookie-session access on KYC Compliance Desk
 *    (separate from emergency break-glass key):
 *    - Succeeds with trusted origin + HttpOnly cookie + per-session X-CSRF-Token.
 *    - Enforces CSRF token presence/validity and Origin validation on all state-changing routes.
 *    - Rejects non-privileged CUSTOMER sessions with 403 INSUFFICIENT_PERMISSIONS.
 * 3. Admin access policy endpoint & ADMIN_API_KEY break-glass restrictions:
 *    - GET /api/admin/auth/access-policy hides break-glass by default (no secret/count leakage).
 *    - ADMIN_API_KEY is permanently forbidden on /api/admin/staff/* even with break-glass enabled.
 *    - Once an active SUPER_ADMIN exists, financial mutations & decrypted KYC document downloads
 *      reject ADMIN_API_KEY even when ENABLE_ADMIN_API_KEY_BREAK_GLASS=true.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../app';
import { userStore } from '../services/userStore';
import { kycStore } from '../services/kycStore';
import { resolveTrustProxySetting } from '../services/rateLimitStore';
import {
  SESSION_COOKIE_NAME,
  resolveAllowedOrigins,
  resolveCookiePolicy,
} from '../services/sessionCookie';
import { ROLE_PERMISSIONS } from '../services/rbacService';
import { AccountType, UserRole, UserStatus } from '../types/auth';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'disabled';

interface ServerHandle {
  server: http.Server;
  baseUrl: string;
}

async function startServer(): Promise<ServerHandle> {
  const app = createApp();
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
  fn: () => Promise<T> | T
): Promise<T> {
  const previous: Record<string, string | undefined> = {};
  for (const [key, val] of Object.entries(overrides)) {
    previous[key] = process.env[key];
    if (val === undefined) delete process.env[key];
    else process.env[key] = val;
  }
  try {
    return await fn();
  } finally {
    for (const [key, val] of Object.entries(previous)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
  }
}

async function createStaffCookieSession(
  baseUrl: string,
  origin: string,
  email: string,
  roles: UserRole[],
  accountType: AccountType = AccountType.STAFF,
  extraHeaders: Record<string, string> = {}
) {
  const password = 'StaffPassword!2026#Secure';
  const created = await userStore.createUser({
    firstName: 'Staff',
    lastName: 'Reviewer',
    email,
    phone: `+234809${Math.floor(1000000 + Math.random() * 8999999)}`,
    password,
    termsAccepted: true,
  });

  const entity = await userStore.findById(created.user.id);
  assert.ok(entity, 'Created user entity must exist');
  entity.accountType = accountType;
  entity.roles = [...roles];
  entity.permissions = Array.from(new Set(roles.flatMap((role) => ROLE_PERMISSIONS[role] || [])));
  entity.status = UserStatus.ACTIVE;
  entity.emailVerifiedAt = new Date().toISOString();

  const loginRes = await reqJson(baseUrl, '/api/auth/login', {
    method: 'POST',
    headers: {
      Origin: origin,
      'X-Auth-Client': 'browser',
      ...extraHeaders,
    },
    body: { email, password },
  });
  assert.equal(loginRes.status, 200, `Login failed for ${email}: ${loginRes.text}`);
  const cookie = extractSetCookiePair(loginRes.headers);
  assert.ok(cookie, 'Browser login must issue HttpOnly bf_session cookie');
  const csrfToken = loginRes.json?.data?.csrfToken as string;
  assert.ok(csrfToken && csrfToken.startsWith('csrf_'), 'Browser login must issue per-session CSRF token');

  return {
    userId: created.user.id,
    email,
    cookie,
    csrfToken,
  };
}

test('Origin allowlist & proxy trust enforce strict environment boundaries without leaking preview origins to production', async () => {
  const devPreviewOrigin =
    'https://ais-dev-joj4o2hpytm5il7fdodc3w-276755506633.europe-west2.run.app';
  const sharedPreviewOrigin =
    'https://ais-pre-joj4o2hpytm5il7fdodc3w-276755506633.europe-west2.run.app';
  const attackerRunAppOrigin =
    'https://ais-dev-attacker999999999999999-276755506633.europe-west2.run.app';

  // 1. Cloud Run development preview trusts 1 hop and allows exact APP_URL + exact forwarded host
  await withEnvOverrides(
    {
      NODE_ENV: 'development',
      K_SERVICE: 'ais-dev-preview',
      APP_URL: devPreviewOrigin,
      APP_BASE_URL: undefined,
      ALLOWED_ORIGINS: undefined,
      CORS_ALLOWED_ORIGINS: undefined,
      TRUST_PROXY_HOPS: undefined,
      VERCEL: undefined,
      VERCEL_ENV: undefined,
      VERCEL_URL: undefined,
    },
    () => {
      assert.equal(resolveTrustProxySetting(), 1);

      const previewReq = {
        secure: false,
        headers: {
          host: 'localhost:3000',
          'x-forwarded-host': 'ais-pre-joj4o2hpytm5il7fdodc3w-276755506633.europe-west2.run.app',
          'x-forwarded-proto': 'https',
        },
        app: { get: (key: string) => (key === 'trust proxy' ? 1 : undefined) },
      } as any;

      const allowed = resolveAllowedOrigins(previewReq);
      assert.equal(allowed.has(devPreviewOrigin), true, 'Exact APP_URL preview origin must be allowed');
      assert.equal(
        allowed.has(sharedPreviewOrigin),
        true,
        'Exact trusted forwarded preview host must be allowed'
      );
      assert.equal(
        allowed.has(attackerRunAppOrigin),
        false,
        'Unrelated .run.app origin must NEVER be allowed'
      );
      assert.equal(allowed.has('*'), false, 'Wildcard must never be allowed');

      const cookiePolicy = resolveCookiePolicy(previewReq);
      assert.equal(cookiePolicy.httpOnly, true);
      assert.equal(cookiePolicy.secure, true);
      assert.equal(cookiePolicy.sameSite, 'None');
      assert.equal(cookiePolicy.partitioned, true);
    }
  );

  // 2. Direct non-proxied local development & test runs keep trust proxy disabled
  await withEnvOverrides(
    {
      NODE_ENV: 'development',
      K_SERVICE: undefined,
      VERCEL: undefined,
      TRUST_PROXY_HOPS: undefined,
    },
    () => {
      assert.equal(resolveTrustProxySetting(), false);
    }
  );

  await withEnvOverrides(
    {
      NODE_ENV: 'test',
      K_SERVICE: 'ais-dev-preview',
      VERCEL: undefined,
      TRUST_PROXY_HOPS: undefined,
    },
    () => {
      assert.equal(
        resolveTrustProxySetting(),
        false,
        'NODE_ENV=test must keep trust proxy false even inside Cloud Run container'
      );
    }
  );

  // 3. Production strictly excludes temporary preview/local/non-HTTPS origins from allowlists
  await withEnvOverrides(
    {
      NODE_ENV: 'production',
      VERCEL: '1',
      VERCEL_ENV: 'production',
      APP_BASE_URL: 'https://beyondfinancials.ng',
      APP_URL: devPreviewOrigin,
      ALLOWED_ORIGINS: `https://www.beyondfinancials.ng, ${devPreviewOrigin}, ${sharedPreviewOrigin}, http://localhost:3000, http://beyondfinancials.ng, *`,
      VERCEL_URL: 'beyond-financials-git-feature-preview.vercel.app',
      VERCEL_BRANCH_URL: 'beyond-financials-branch.vercel.app',
      VERCEL_PROJECT_PRODUCTION_URL: 'beyondfinancials.ng',
      TRUST_PROXY_HOPS: undefined,
    },
    () => {
      const prodReq = {
        secure: true,
        headers: {
          host: 'beyondfinancials.ng',
          'x-forwarded-proto': 'https',
        },
        app: { get: (key: string) => (key === 'trust proxy' ? 1 : undefined) },
      } as any;

      const allowed = resolveAllowedOrigins(prodReq);
      assert.equal(allowed.has('https://beyondfinancials.ng'), true);
      assert.equal(allowed.has('https://www.beyondfinancials.ng'), true);
      assert.equal(
        allowed.has(devPreviewOrigin),
        false,
        'Dev preview .run.app origin must NEVER enter production allowlist'
      );
      assert.equal(
        allowed.has(sharedPreviewOrigin),
        false,
        'Shared preview .run.app origin must NEVER enter production allowlist'
      );
      assert.equal(
        allowed.has('https://beyond-financials-git-feature-preview.vercel.app'),
        false,
        'Temporary Vercel preview URL must NEVER enter production allowlist'
      );
      assert.equal(
        allowed.has('https://beyond-financials-branch.vercel.app'),
        false,
        'Temporary Vercel branch URL must NEVER enter production allowlist'
      );
      assert.equal(allowed.has('http://localhost:3000'), false);
      assert.equal(allowed.has('http://beyondfinancials.ng'), false);
      assert.equal(allowed.has('*'), false);

      const prodCookie = resolveCookiePolicy(prodReq);
      assert.equal(prodCookie.httpOnly, true);
      assert.equal(prodCookie.secure, true);
      assert.equal(prodCookie.sameSite, 'Lax');
    }
  );
});

test('KYC Compliance Desk authenticates SUPER_ADMIN and COMPLIANCE cookie sessions with CSRF, rejects untrusted origins & missing CSRF, and restricts ADMIN_API_KEY break-glass', async () => {
  const previewOrigin =
    'https://ais-dev-joj4o2hpytm5il7fdodc3w-276755506633.europe-west2.run.app';
  const untrustedOrigin = 'https://evil-phishing.example';
  const secretBreakGlassKey = 'kyc-regression-break-glass-secret-7731';

  await withEnvOverrides(
    {
      NODE_ENV: 'test',
      APP_URL: previewOrigin,
      APP_BASE_URL: undefined,
      ALLOWED_ORIGINS: undefined,
      CORS_ALLOWED_ORIGINS: undefined,
      TRUST_PROXY_HOPS: '1',
      ADMIN_API_KEY: secretBreakGlassKey,
      ENABLE_ADMIN_API_KEY_BREAK_GLASS: undefined,
    },
    async () => {
      const { server, baseUrl } = await startServer();
      try {
        // 1. Access policy endpoint hides break-glass by default & never leaks secret
        const policyOff = await reqJson(baseUrl, '/api/admin/auth/access-policy');
        assert.equal(policyOff.status, 200);
        assert.equal(policyOff.json.data.staffSessionRequired, true);
        assert.equal(policyOff.json.data.breakGlassAvailable, false);
        assert.match(policyOff.headers.get('cache-control') || '', /no-store/i);
        assert.equal(policyOff.text.includes(secretBreakGlassKey), false);

        // 2. Provision separate SUPER_ADMIN, COMPLIANCE, and CUSTOMER users
        const suffix = Date.now().toString(36);
        const superAdmin = await createStaffCookieSession(
          baseUrl,
          previewOrigin,
          `super.kyc.${suffix}@beyondtest.ng`,
          [UserRole.SUPER_ADMIN],
          AccountType.STAFF,
          { 'X-Forwarded-Proto': 'https' }
        );
        const compliance = await createStaffCookieSession(
          baseUrl,
          previewOrigin,
          `compliance.kyc.${suffix}@beyondtest.ng`,
          [UserRole.COMPLIANCE],
          AccountType.STAFF,
          { 'X-Forwarded-Proto': 'https' }
        );
        const customer = await createStaffCookieSession(
          baseUrl,
          previewOrigin,
          `customer.kyc.${suffix}@beyondtest.ng`,
          [UserRole.CUSTOMER],
          AccountType.CUSTOMER,
          { 'X-Forwarded-Proto': 'https' }
        );

        // Upload a customer KYC document with valid PNG magic bytes for encrypted download & review testing
        const pngBytes = Buffer.from([
          0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
          0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
        ]);
        const uploadedDoc = await kycStore.uploadDocument(customer.userId, {
          documentType: 'SELFIE',
          fileName: 'selfie.png',
          mimeType: 'image/png',
          base64Data: pngBytes.toString('base64'),
        });

        // 3. Trusted preview origin + SUPER_ADMIN cookie + CSRF -> succeeds on KYC verify, queue, document download
        const superVerify = await reqJson(baseUrl, '/api/admin/kyc/auth/verify', {
          method: 'POST',
          headers: {
            Origin: previewOrigin,
            Cookie: superAdmin.cookie,
            'X-CSRF-Token': superAdmin.csrfToken,
          },
          body: {},
        });
        assert.equal(superVerify.status, 200, `SUPER_ADMIN verify failed: ${superVerify.text}`);
        assert.equal(superVerify.json.data.authenticated, true);
        assert.equal(superVerify.json.data.role, UserRole.SUPER_ADMIN);
        assert.equal(superVerify.json.data.breakGlassAvailable, false);
        assert.equal(superVerify.headers.get('access-control-allow-origin'), previewOrigin);
        assert.equal(superVerify.headers.get('access-control-allow-credentials'), 'true');

        const superDocRes = await fetch(
          `${baseUrl}/api/admin/kyc/${customer.userId}/documents/${uploadedDoc.document.id}`,
          {
            headers: {
              Origin: previewOrigin,
              Cookie: superAdmin.cookie,
            },
          }
        );
        assert.equal(superDocRes.status, 200, 'SUPER_ADMIN session must download decrypted KYC doc');

        // 4. Trusted preview origin + COMPLIANCE cookie + CSRF -> succeeds on KYC verify, queue, doc download & review
        const compVerify = await reqJson(baseUrl, '/api/admin/kyc/auth/verify', {
          method: 'POST',
          headers: {
            Origin: previewOrigin,
            Cookie: compliance.cookie,
            'X-CSRF-Token': compliance.csrfToken,
          },
          body: {},
        });
        assert.equal(compVerify.status, 200, `COMPLIANCE verify failed: ${compVerify.text}`);
        assert.equal(compVerify.json.data.authenticated, true);
        assert.equal(compVerify.json.data.role, UserRole.COMPLIANCE);

        const compQueue = await reqJson(baseUrl, '/api/admin/kyc/queue', {
          headers: {
            Origin: previewOrigin,
            Cookie: compliance.cookie,
          },
        });
        assert.equal(compQueue.status, 200);

        const compDocRes = await fetch(
          `${baseUrl}/api/admin/kyc/${customer.userId}/documents/${uploadedDoc.document.id}`,
          {
            headers: {
              Origin: previewOrigin,
              Cookie: compliance.cookie,
            },
          }
        );
        assert.equal(compDocRes.status, 200, 'COMPLIANCE session must download decrypted KYC doc');

        // 5. Missing or invalid CSRF token on cookie-authenticated KYC verify -> 403
        const missingCsrf = await reqJson(baseUrl, '/api/admin/kyc/auth/verify', {
          method: 'POST',
          headers: {
            Origin: previewOrigin,
            Cookie: compliance.cookie,
          },
          body: {},
        });
        assert.equal(missingCsrf.status, 403);
        assert.equal(missingCsrf.json.error.code, 'CSRF_TOKEN_MISSING');

        const badCsrf = await reqJson(baseUrl, '/api/admin/kyc/auth/verify', {
          method: 'POST',
          headers: {
            Origin: previewOrigin,
            Cookie: compliance.cookie,
            'X-CSRF-Token': 'csrf_invalid_tampered_value',
          },
          body: {},
        });
        assert.equal(badCsrf.status, 403);
        assert.equal(badCsrf.json.error.code, 'CSRF_TOKEN_INVALID');

        // 6. Untrusted Origin rejected on KYC verify (both cookie session & x-admin-key) & CORS preflight
        const untrustedCookie = await reqJson(baseUrl, '/api/admin/kyc/auth/verify', {
          method: 'POST',
          headers: {
            Origin: untrustedOrigin,
            Cookie: compliance.cookie,
            'X-CSRF-Token': compliance.csrfToken,
          },
          body: {},
        });
        assert.equal(untrustedCookie.status, 403);
        assert.equal(untrustedCookie.json.error.code, 'CSRF_ORIGIN_REJECTED');
        assert.equal(untrustedCookie.headers.get('access-control-allow-origin'), null);

        const untrustedPreflight = await reqJson(baseUrl, '/api/admin/kyc/auth/verify', {
          method: 'OPTIONS',
          headers: { Origin: untrustedOrigin },
        });
        assert.equal(untrustedPreflight.status, 403);
        assert.equal(untrustedPreflight.headers.get('access-control-allow-origin'), null);

        // 7. CUSTOMER cookie session cannot verify KYC Compliance Desk -> 403 INSUFFICIENT_PERMISSIONS
        const custVerify = await reqJson(baseUrl, '/api/admin/kyc/auth/verify', {
          method: 'POST',
          headers: {
            Origin: previewOrigin,
            Cookie: customer.cookie,
            'X-CSRF-Token': customer.csrfToken,
          },
          body: {},
        });
        assert.equal(custVerify.status, 403);
        assert.equal(custVerify.json.error.code, 'INSUFFICIENT_PERMISSIONS');

        // 8. Emergency ADMIN_API_KEY break-glass disabled by default -> 403 ADMIN_API_KEY_BREAK_GLASS_DISABLED
        const keyDisabled = await reqJson(baseUrl, '/api/admin/kyc/auth/verify', {
          method: 'POST',
          headers: {
            Origin: previewOrigin,
            'x-admin-key': secretBreakGlassKey,
          },
          body: {},
        });
        assert.equal(keyDisabled.status, 403);
        assert.equal(keyDisabled.json.error.code, 'ADMIN_API_KEY_BREAK_GLASS_DISABLED');
        assert.equal(keyDisabled.text.includes(secretBreakGlassKey), false);

        // 9. With ENABLE_ADMIN_API_KEY_BREAK_GLASS=true and an active SUPER_ADMIN present:
        //    - Access policy reports breakGlassAvailable=true without leaking the secret
        //    - Untrusted origin with ADMIN_API_KEY is STILL rejected (403 CSRF_ORIGIN_REJECTED)
        //    - Staff management routes ALWAYS reject ADMIN_API_KEY (403 ADMIN_API_KEY_FORBIDDEN_FOR_SCOPE)
        //    - Decrypted KYC document downloads & financial mutations reject ADMIN_API_KEY (403 ADMIN_API_KEY_SUPERSEDED)
        await withEnvOverrides({ ENABLE_ADMIN_API_KEY_BREAK_GLASS: 'true' }, async () => {
          const policyOn = await reqJson(baseUrl, '/api/admin/auth/access-policy');
          assert.equal(policyOn.status, 200);
          assert.equal(policyOn.json.data.breakGlassAvailable, true);
          assert.equal(policyOn.text.includes(secretBreakGlassKey), false);

          const untrustedKeyReq = await reqJson(baseUrl, '/api/admin/kyc/auth/verify', {
            method: 'POST',
            headers: {
              Origin: untrustedOrigin,
              'x-admin-key': secretBreakGlassKey,
            },
            body: {},
          });
          assert.equal(untrustedKeyReq.status, 403);
          assert.equal(untrustedKeyReq.json.error.code, 'CSRF_ORIGIN_REJECTED');

          const staffReadKey = await reqJson(baseUrl, '/api/admin/staff', {
            headers: { 'x-admin-key': secretBreakGlassKey },
          });
          assert.equal(staffReadKey.status, 403);
          assert.equal(staffReadKey.json.error.code, 'ADMIN_API_KEY_FORBIDDEN_FOR_SCOPE');

          const staffInviteKey = await reqJson(baseUrl, '/api/admin/staff/invitations', {
            method: 'POST',
            headers: {
              Origin: previewOrigin,
              'x-admin-key': secretBreakGlassKey,
            },
            body: {
              email: `blocked.${suffix}@beyondtest.ng`,
              firstName: 'Blocked',
              lastName: 'Invite',
              roles: [UserRole.SUPPORT],
            },
          });
          assert.equal(staffInviteKey.status, 403);
          assert.equal(staffInviteKey.json.error.code, 'ADMIN_API_KEY_FORBIDDEN_FOR_SCOPE');

          const kycDecryptKey = await reqJson(
            baseUrl,
            `/api/admin/kyc/${customer.userId}/documents/${uploadedDoc.document.id}`,
            {
              headers: { 'x-admin-key': secretBreakGlassKey },
            }
          );
          assert.equal(kycDecryptKey.status, 403);
          assert.equal(kycDecryptKey.json.error.code, 'ADMIN_API_KEY_SUPERSEDED');

          const ledgerMutKey = await reqJson(baseUrl, '/api/admin/ledger/settlement/credit', {
            method: 'POST',
            headers: {
              Origin: previewOrigin,
              'x-admin-key': secretBreakGlassKey,
            },
            body: {
              accountId: 'acc_nonexistent',
              amountNaira: 1000,
              narration: 'Blocked break-glass test',
            },
          });
          assert.equal(ledgerMutKey.status, 403);
          assert.equal(ledgerMutKey.json.error.code, 'ADMIN_API_KEY_SUPERSEDED');

          const loanMutKey = await reqJson(baseUrl, '/api/admin/loans/loan_nonexistent/approve', {
            method: 'POST',
            headers: {
              Origin: previewOrigin,
              'x-admin-key': secretBreakGlassKey,
            },
            body: { decisionNote: 'Blocked break-glass test' },
          });
          assert.equal(loanMutKey.status, 403);
          assert.equal(loanMutKey.json.error.code, 'ADMIN_API_KEY_SUPERSEDED');

          // Confirm recorded audit events NEVER contain the raw ADMIN_API_KEY secret
          const auditEvents = await reqJson(baseUrl, '/api/admin/security-events?limit=50', {
            headers: {
              Origin: previewOrigin,
              Cookie: superAdmin.cookie,
            },
          });
          assert.equal(auditEvents.status, 200);
          assert.equal(
            auditEvents.text.includes(secretBreakGlassKey),
            false,
            'Security audit trail must never expose ADMIN_API_KEY'
          );
        });
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    }
  );
});
