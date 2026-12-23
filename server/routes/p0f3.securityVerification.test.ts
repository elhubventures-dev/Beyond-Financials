/**
 * Beyond Financials - P0-F3 Production Security Verification Regression Suite
 *
 * Covers defects confirmed and remediated during P0-F3 verification:
 * 1. WebAuthn resolveWebAuthnContext proxy-trust enforcement & X-Forwarded-Host spoofing rejection
 * 2. Production 5xx errorHandler log redaction (zero raw DB URLs, tokens, or stack traces)
 * 3. Request logger URL & inline-token sanitization
 * 4. Node vs Vercel security header & HSTS (no includeSubDomains / no preload) byte-for-byte parity
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express, { type Request, type Response } from 'express';
import { createApp } from '../app';
import { errorHandler, sanitizeLogText } from '../middleware/errorHandler';
import { sanitizeRequestUrl } from '../middleware/logger';
import {
  API_CONTENT_SECURITY_POLICY,
  COOP_VALUE,
  HSTS_VALUE,
  PERMISSIONS_POLICY_VALUE,
  PRODUCTION_DOCUMENT_CSP,
  REFERRER_POLICY_VALUE,
} from '../middleware/securityHeaders';
import { webauthnStore } from '../services/webauthnStore';
import { resetAuthRateLimitsForTests } from '../middleware/authRateLimit';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'disabled';

async function startTestApp(app = createApp()) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

test('P0-F3: WebAuthn ignores spoofed X-Forwarded-Host when trust proxy is disabled, honors valid forwarded host when trusted, and rejects malformed hosts', async () => {
  resetAuthRateLimitsForTests();
  webauthnStore.resetForTests();

  const prevOrigin = process.env.WEBAUTHN_ORIGIN;
  const prevRpId = process.env.WEBAUTHN_RP_ID;
  const prevTrustProxy = process.env.TRUST_PROXY_HOPS;
  const prevVercel = process.env.VERCEL;

  delete process.env.WEBAUTHN_ORIGIN;
  delete process.env.WEBAUTHN_RP_ID;
  delete process.env.VERCEL;

  try {
    // 1. Default test mode (trust proxy = false): spoofed X-Forwarded-Host MUST be ignored
    process.env.TRUST_PROXY_HOPS = '0';
    const untrustedServer = await startTestApp(createApp());
    try {
      const spoofedRes = await fetch(`${untrustedServer.baseUrl}/api/auth/webauthn/login/options`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Host': 'evil.attacker.example',
          'X-Forwarded-Proto': 'https',
        },
        body: JSON.stringify({}),
      });
      assert.equal(spoofedRes.status, 200);
      const spoofedJson = await spoofedRes.json();
      assert.equal(
        spoofedJson.data.options.rpId,
        '127.0.0.1',
        'Untrusted X-Forwarded-Host must NEVER poison WebAuthn rpId'
      );
    } finally {
      await untrustedServer.close();
    }

    // 2. Trusted proxy mode (TRUST_PROXY_HOPS=1): valid forwarded host is honored, malformed host is rejected
    process.env.TRUST_PROXY_HOPS = '1';
    const trustedServer = await startTestApp(createApp());
    try {
      const validRes = await fetch(`${trustedServer.baseUrl}/api/auth/webauthn/login/options`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Host': 'beyondfinancials.ng',
          'X-Forwarded-Proto': 'https',
        },
        body: JSON.stringify({}),
      });
      assert.equal(validRes.status, 200);
      const validJson = await validRes.json();
      assert.equal(validJson.data.options.rpId, 'beyondfinancials.ng');

      const malformedRes = await fetch(`${trustedServer.baseUrl}/api/auth/webauthn/login/options`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Host': 'evil.example/injected?foo=bar',
          'X-Forwarded-Proto': 'https',
        },
        body: JSON.stringify({}),
      });
      assert.equal(malformedRes.status, 200);
      const malformedJson = await malformedRes.json();
      assert.equal(
        malformedJson.data.options.rpId,
        '127.0.0.1',
        'Malformed X-Forwarded-Host must be rejected and fall back to verified Host header'
      );
    } finally {
      await trustedServer.close();
    }
  } finally {
    if (prevOrigin === undefined) delete process.env.WEBAUTHN_ORIGIN;
    else process.env.WEBAUTHN_ORIGIN = prevOrigin;
    if (prevRpId === undefined) delete process.env.WEBAUTHN_RP_ID;
    else process.env.WEBAUTHN_RP_ID = prevRpId;
    if (prevTrustProxy === undefined) delete process.env.TRUST_PROXY_HOPS;
    else process.env.TRUST_PROXY_HOPS = prevTrustProxy;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    webauthnStore.resetForTests();
  }
});

test('P0-F3: Production 5xx errorHandler hides raw DB URLs, tokens, and stack traces from both responses and server logs', async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const origConsoleError = console.error;
  const capturedLogs: string[] = [];

  console.error = (...args: unknown[]) => {
    capturedLogs.push(args.map((a) => String(a)).join(' '));
  };

  try {
    process.env.NODE_ENV = 'production';
    const miniApp = express();
    miniApp.get('/boom', () => {
      const err = new Error(
        'connect ECONNREFUSED postgresql://bf_admin:TopSecretDbPass99@ep-neon-prod.aws.neon.tech/neondb token=sess_abcdef1234567890'
      ) as Error & { code?: string };
      err.code = 'ECONNREFUSED';
      throw err;
    });
    miniApp.use(errorHandler);

    const server = await startTestApp(miniApp);
    try {
      const res = await fetch(`${server.baseUrl}/boom`);
      assert.equal(res.status, 500);
      const body = await res.json();
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'INTERNAL_SERVER_ERROR');
      assert.equal(body.message, 'An unexpected error occurred. Please try again later.');

      const combinedResponse = JSON.stringify(body);
      const combinedLogs = capturedLogs.join('\n');

      for (const secret of [
        'TopSecretDbPass99',
        'ep-neon-prod.aws.neon.tech',
        'sess_abcdef1234567890',
        'postgresql://',
      ]) {
        assert.equal(combinedResponse.includes(secret), false, `Client response leaked ${secret}`);
        assert.equal(combinedLogs.includes(secret), false, `Production server log leaked ${secret}`);
      }
      assert.match(combinedLogs, /driverCode=ECONNREFUSED/);
    } finally {
      await server.close();
    }
  } finally {
    console.error = origConsoleError;
    process.env.NODE_ENV = prevNodeEnv;
  }
});

test('P0-F3: sanitizeLogText and sanitizeRequestUrl redact sensitive query parameters and inline tokens', () => {
  const scrubbedLog = sanitizeLogText(
    'Failed call postgres://u:p@host:5432/db Authorization: Bearer secret_jwt_xyz sinv_1234567890abcdef csrf_abcdef1234567890 password=MyPassword!123'
  );
  assert.equal(scrubbedLog.includes('postgres://u:p'), false);
  assert.equal(scrubbedLog.includes('secret_jwt_xyz'), false);
  assert.equal(scrubbedLog.includes('sinv_1234567890abcdef'), false);
  assert.equal(scrubbedLog.includes('csrf_abcdef1234567890'), false);
  assert.equal(scrubbedLog.includes('MyPassword!123'), false);

  const scrubbedUrl = sanitizeRequestUrl(
    '/api/admin/kyc/auth/verify?adminKey=super-secret&csrf=csrf_1234567890ab&token=sinv_abcdef12345678&code=998877'
  );
  assert.equal(scrubbedUrl.includes('super-secret'), false);
  assert.equal(scrubbedUrl.includes('csrf_1234567890ab'), false);
  assert.equal(scrubbedUrl.includes('sinv_abcdef12345678'), false);
  assert.equal(scrubbedUrl.includes('998877'), false);
});

test('P0-F3: Node securityHeaders constants and vercel.json header policies remain byte-for-byte aligned (HSTS without includeSubDomains or preload)', () => {
  const vercelPath = path.resolve(process.cwd(), 'vercel.json');
  const vercelConfig = JSON.parse(fs.readFileSync(vercelPath, 'utf8')) as {
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };

  const rootRule = vercelConfig.headers.find((rule) => rule.source === '/(.*)');
  const apiRule = vercelConfig.headers.find((rule) => rule.source === '/api/(.*)');
  assert.ok(rootRule, 'vercel.json must define /(.*) security header rule');
  assert.ok(apiRule, 'vercel.json must define /api/(.*) CSP rule');

  const rootMap = new Map(rootRule.headers.map((h) => [h.key, h.value]));
  const apiMap = new Map(apiRule.headers.map((h) => [h.key, h.value]));

  assert.equal(rootMap.get('Content-Security-Policy'), PRODUCTION_DOCUMENT_CSP);
  assert.equal(apiMap.get('Content-Security-Policy'), API_CONTENT_SECURITY_POLICY);
  assert.equal(rootMap.get('Strict-Transport-Security'), HSTS_VALUE);
  assert.equal(HSTS_VALUE, 'max-age=31536000');
  assert.equal(/includeSubDomains/i.test(HSTS_VALUE), false);
  assert.equal(/preload/i.test(HSTS_VALUE), false);
  assert.equal(rootMap.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(rootMap.get('X-Frame-Options'), 'DENY');
  assert.equal(rootMap.get('Referrer-Policy'), REFERRER_POLICY_VALUE);
  assert.equal(rootMap.get('Permissions-Policy'), PERMISSIONS_POLICY_VALUE);
  assert.equal(rootMap.get('Cross-Origin-Opener-Policy'), COOP_VALUE);
});
