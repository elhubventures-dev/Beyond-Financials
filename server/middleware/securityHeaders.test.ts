/**
 * Beyond Financials — P0-E Content Security Policy (CSP) & Security Headers Regression Suite
 *
 * Verifies:
 * 1. Production Document CSP and API CSP directives (no wildcards, no unsafe script directives)
 * 2. Clickjacking protection (frame-ancestors 'none', X-Frame-Options: DENY, even under CSP_REPORT_ONLY)
 * 3. Trusted-proxy enforcement on X-Forwarded-Proto (blocks spoofed HSTS / upgrade-insecure-requests)
 * 4. CSP_REPORT_URI injection validation
 * 5. Middleware ordering: 400 malformed JSON & 413 oversized payload responses keep full security headers
 * 6. Centralized Cache-Control: no-store, private across all sensitive customer & admin API routes
 * 7. Paystack signed webhook raw-body compatibility & WebAuthn Permissions-Policy compatibility
 * 8. Node (createApp) vs Vercel (createVercelApp /api/index?bfpath=... + vercel.json) header parity
 * 9. Production static asset serving (/assets immutable, index.html no-cache) & externalized scripts
 *
 * NOTE: Server-side HTTP integration and unit tests only; browser-level CSP violation execution
 * is not performed in this headless Node test runner.
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import { createApp } from '../app';
import { createVercelApp } from '../vercelHandler';
import {
  API_CONTENT_SECURITY_POLICY,
  COOP_VALUE,
  HSTS_VALUE,
  PERMISSIONS_POLICY_VALUE,
  PRODUCTION_DOCUMENT_CSP,
  REFERRER_POLICY_VALUE,
  SENSITIVE_CACHE_CONTROL_VALUE,
  buildDocumentContentSecurityPolicy,
  resolveValidatedCspReportUri,
  securityHeadersMiddleware,
} from './securityHeaders';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'console';
process.env.ADMIN_API_KEY = 'test-p0e-security-headers-2026';

async function startServer(app: express.Express) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

function parseCspDirectives(csp: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const part of csp.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [name, ...values] = trimmed.split(/\s+/);
    map.set(name.toLowerCase(), values);
  }
  return map;
}

test('P0-E: Production Document CSP and API CSP enforce restrictive directives with zero wildcards or unsafe script sources', () => {
  const docDirectives = parseCspDirectives(PRODUCTION_DOCUMENT_CSP);

  assert.deepEqual(docDirectives.get('default-src'), ["'self'"]);
  assert.deepEqual(docDirectives.get('script-src'), ["'self'"]);
  assert.deepEqual(docDirectives.get('style-src'), [
    "'self'",
    "'unsafe-inline'",
    'https://fonts.googleapis.com',
  ]);
  assert.deepEqual(docDirectives.get('font-src'), ["'self'", 'https://fonts.gstatic.com', 'data:']);
  assert.deepEqual(docDirectives.get('img-src'), ["'self'", 'data:', 'blob:']);
  assert.deepEqual(docDirectives.get('connect-src'), ["'self'"]);
  assert.deepEqual(docDirectives.get('frame-src'), ["'none'"]);
  assert.deepEqual(docDirectives.get('object-src'), ["'none'"]);
  assert.deepEqual(docDirectives.get('worker-src'), ["'self'"]);
  assert.deepEqual(docDirectives.get('media-src'), ["'none'"]);
  assert.deepEqual(docDirectives.get('manifest-src'), ["'self'"]);
  assert.deepEqual(docDirectives.get('base-uri'), ["'self'"]);
  assert.deepEqual(docDirectives.get('form-action'), ["'self'"]);
  assert.deepEqual(docDirectives.get('frame-ancestors'), ["'none'"]);
  assert.ok(docDirectives.has('upgrade-insecure-requests'));

  // Zero wildcards (* or *.domain) or broad scheme sources (https: / http:) anywhere in production CSP
  for (const [directive, values] of docDirectives.entries()) {
    for (const token of values) {
      assert.equal(
        token.includes('*'),
        false,
        `Production CSP directive ${directive} must not include wildcard source: ${token}`
      );
      assert.notEqual(token, 'https:', `Production CSP directive ${directive} must not use broad https:`);
      assert.notEqual(token, 'http:', `Production CSP directive ${directive} must not use broad http:`);
      assert.notEqual(token, "'unsafe-eval'", `Production CSP must never enable unsafe-eval`);
    }
  }

  // API CSP is strictly default-src 'none'
  const apiDirectives = parseCspDirectives(API_CONTENT_SECURITY_POLICY);
  assert.deepEqual(apiDirectives.get('default-src'), ["'none'"]);
  assert.deepEqual(apiDirectives.get('frame-ancestors'), ["'none'"]);
  assert.deepEqual(apiDirectives.get('base-uri'), ["'none'"]);
  assert.deepEqual(apiDirectives.get('form-action'), ["'none'"]);
});

test('P0-E: Trusted-proxy guard blocks spoofed X-Forwarded-Proto HSTS/upgrade-insecure-requests and validates CSP_REPORT_URI / CSP_REPORT_ONLY', async () => {
  // 1. CSP_REPORT_URI validation rejects injection and non-HTTPS schemes
  assert.equal(resolveValidatedCspReportUri('/api/csp-report'), '/api/csp-report');
  assert.equal(
    resolveValidatedCspReportUri('https://reports.beyondfinancials.ng/csp'),
    'https://reports.beyondfinancials.ng/csp'
  );
  assert.equal(resolveValidatedCspReportUri('http://insecure.example.com/csp'), null);
  assert.equal(resolveValidatedCspReportUri('//evil.example.com/csp'), null);
  assert.equal(resolveValidatedCspReportUri('/api/csp; script-src *'), null);
  assert.equal(resolveValidatedCspReportUri('https://user:pass@reports.example.com/csp'), null);

  // 2. Direct Node app with trust proxy = false MUST ignore spoofed X-Forwarded-Proto: https
  const untrustedApp = express();
  untrustedApp.set('trust proxy', false);
  untrustedApp.disable('x-powered-by');
  untrustedApp.use(securityHeadersMiddleware);
  untrustedApp.get('/', (_req, res) => res.type('html').send('<!doctype html><html></html>'));

  const untrusted = await startServer(untrustedApp);
  const prevNodeEnv = process.env.NODE_ENV;
  const prevVercel = process.env.VERCEL;
  const prevReportOnly = process.env.CSP_REPORT_ONLY;
  const prevReportUri = process.env.CSP_REPORT_URI;

  try {
    process.env.NODE_ENV = 'production';
    delete process.env.VERCEL;

    const spoofed = await fetch(`${untrusted.baseUrl}/`, {
      headers: { 'X-Forwarded-Proto': 'https' },
    });
    assert.equal(spoofed.status, 200);
    assert.equal(
      spoofed.headers.get('strict-transport-security'),
      null,
      'Must NOT emit HSTS on untrusted X-Forwarded-Proto when trust proxy is false'
    );
    assert.doesNotMatch(
      spoofed.headers.get('content-security-policy') || '',
      /upgrade-insecure-requests/
    );
    assert.equal(spoofed.headers.get('cross-origin-opener-policy'), COOP_VALUE);
    assert.equal(spoofed.headers.get('x-frame-options'), 'DENY');
    assert.equal(spoofed.headers.get('x-content-type-options'), 'nosniff');

    // 3. Staged CSP_REPORT_ONLY=true keeps enforcing frame-ancestors 'none' + X-Frame-Options: DENY
    process.env.CSP_REPORT_ONLY = 'true';
    process.env.CSP_REPORT_URI = 'https://reports.beyondfinancials.ng/csp';
    const reportOnlyRes = await fetch(`${untrusted.baseUrl}/`);
    assert.equal(reportOnlyRes.headers.get('content-security-policy'), "frame-ancestors 'none'");
    const roHeader = reportOnlyRes.headers.get('content-security-policy-report-only') || '';
    assert.match(roHeader, /script-src 'self';/);
    assert.match(roHeader, /report-uri https:\/\/reports\.beyondfinancials\.ng\/csp/);
    assert.equal(reportOnlyRes.headers.get('x-frame-options'), 'DENY');

    // 4. P0-E1: HSTS must be strictly 'max-age=31536000' (no includeSubDomains, no preload)
    //    and emitted ONLY on confirmed HTTPS production requests behind a trusted proxy.
    assert.equal(HSTS_VALUE, 'max-age=31536000');
    assert.doesNotMatch(HSTS_VALUE, /includeSubDomains/i);
    assert.doesNotMatch(HSTS_VALUE, /preload/i);

    const trustedApp = express();
    trustedApp.set('trust proxy', 1);
    trustedApp.disable('x-powered-by');
    trustedApp.use(securityHeadersMiddleware);
    trustedApp.get('/', (_req, res) => res.type('html').send('<!doctype html><html></html>'));
    const trusted = await startServer(trustedApp);
    try {
      delete process.env.CSP_REPORT_ONLY;
      delete process.env.CSP_REPORT_URI;

      // Production + trusted proxy HTTPS -> exact HSTS without includeSubDomains or preload
      const prodHttps = await fetch(`${trusted.baseUrl}/`, {
        headers: { 'X-Forwarded-Proto': 'https' },
      });
      assert.equal(prodHttps.status, 200);
      const hsts = prodHttps.headers.get('strict-transport-security');
      assert.equal(hsts, 'max-age=31536000');
      assert.doesNotMatch(hsts || '', /includeSubDomains/i);
      assert.doesNotMatch(hsts || '', /preload/i);

      // Production + plain HTTP -> NO HSTS
      const prodHttp = await fetch(`${trusted.baseUrl}/`);
      assert.equal(prodHttp.headers.get('strict-transport-security'), null);

      // Development / non-production + forwarded HTTPS -> NO HSTS
      process.env.NODE_ENV = 'development';
      const devHttps = await fetch(`${trusted.baseUrl}/`, {
        headers: { 'X-Forwarded-Proto': 'https' },
      });
      assert.equal(devHttps.headers.get('strict-transport-security'), null);
    } finally {
      await new Promise<void>((resolve) => trusted.server.close(() => resolve()));
    }
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevReportOnly === undefined) delete process.env.CSP_REPORT_ONLY;
    else process.env.CSP_REPORT_ONLY = prevReportOnly;
    if (prevReportUri === undefined) delete process.env.CSP_REPORT_URI;
    else process.env.CSP_REPORT_URI = prevReportUri;
    await new Promise<void>((resolve) => untrusted.server.close(() => resolve()));
  }
});

test('P0-E: Middleware ordering protects malformed JSON & oversized payload errors, enforces no-store on sensitive routes, and preserves Paystack webhooks & WebAuthn', async () => {
  const { server, baseUrl } = await startServer(createApp());
  const prevWebhookSecret = process.env.PAYMENT_WEBHOOK_SECRET;
  process.env.PAYMENT_WEBHOOK_SECRET = 'whsec_p0e_security_headers_webhook_2026';

  try {
    // 1. Malformed JSON parser error must still carry full API security headers + no-store on sensitive routes
    const badJson = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email": "broken',
    });
    assert.ok(badJson.status >= 400, `Expected error status for malformed JSON, got ${badJson.status}`);
    assert.equal(badJson.headers.get('content-security-policy'), API_CONTENT_SECURITY_POLICY);
    assert.equal(badJson.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(badJson.headers.get('x-frame-options'), 'DENY');
    assert.equal(badJson.headers.get('referrer-policy'), REFERRER_POLICY_VALUE);
    assert.equal(badJson.headers.get('permissions-policy'), PERMISSIONS_POLICY_VALUE);
    assert.equal(badJson.headers.get('cache-control'), SENSITIVE_CACHE_CONTROL_VALUE);
    assert.equal(badJson.headers.get('x-powered-by'), null);

    // 2. Oversized payload parser error (>1MB) must still carry full API security headers
    const hugeBody = JSON.stringify({ data: 'x'.repeat(1_200_000) });
    const tooLarge = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: hugeBody,
    });
    assert.ok(tooLarge.status >= 400, `Expected error status for oversized payload, got ${tooLarge.status}`);
    assert.equal(tooLarge.headers.get('content-security-policy'), API_CONTENT_SECURITY_POLICY);
    assert.equal(tooLarge.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(tooLarge.headers.get('x-frame-options'), 'DENY');

    // 3. Sensitive customer & admin routes consistently emit Cache-Control: no-store, private
    for (const sensitivePath of [
      '/api/wallet/overview',
      '/api/savings/overview',
      '/api/loans/overview',
      '/api/bills/overview',
      '/api/investments/overview',
      '/api/payments/payouts',
      '/api/kyc/status',
      '/api/auth/profile',
      '/api/wealth/overview',
      '/api/notifications',
      '/api/statements/wallet',
      '/api/admin/ledger/trial-balance',
      '/api/admin/kyc/queue',
      '/api/admin/loans/portfolio',
      '/api/admin/leads',
      '/api/waitlist/stats',
    ]) {
      const res = await fetch(`${baseUrl}${sensitivePath}`);
      assert.equal(
        res.headers.get('cache-control'),
        SENSITIVE_CACHE_CONTROL_VALUE,
        `Expected Cache-Control: no-store, private on ${sensitivePath}`
      );
      assert.equal(res.headers.get('content-security-policy'), API_CONTENT_SECURITY_POLICY);
      assert.equal(res.headers.get('x-frame-options'), 'DENY');
    }

    // 4. Public health endpoint is NOT forced no-store when unauthenticated, but gets no-store if Authorization is sent
    const publicHealth = await fetch(`${baseUrl}/api/health`);
    assert.equal(publicHealth.status, 200);
    assert.equal(publicHealth.headers.get('cache-control'), null);

    const authedHealth = await fetch(`${baseUrl}/api/health`, {
      headers: { Authorization: 'Bearer sess_dummy_token' },
    });
    assert.equal(authedHealth.status, 200);
    assert.equal(authedHealth.headers.get('cache-control'), SENSITIVE_CACHE_CONTROL_VALUE);

    // 5. Paystack signed webhook raw-body HMAC verification works cleanly with securityHeadersMiddleware first
    const webhookPayload = JSON.stringify({
      event: 'charge.success',
      data: { reference: 'bf_p0e_noop_ref', amount: 100000, currency: 'NGN' },
    });
    const sig = crypto
      .createHmac('sha512', process.env.PAYMENT_WEBHOOK_SECRET)
      .update(webhookPayload)
      .digest('hex');
    const webhookRes = await fetch(`${baseUrl}/api/webhooks/payments/paystack`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-paystack-signature': sig,
      },
      body: webhookPayload,
    });
    assert.equal(webhookRes.status, 200, 'Signed Paystack webhook must succeed after securityHeadersMiddleware');
    assert.equal(webhookRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(webhookRes.headers.get('content-security-policy'), API_CONTENT_SECURITY_POLICY);

    // 6. WebAuthn endpoint preserves Permissions-Policy for same-origin passkeys & no-store caching
    const webauthnRes = await fetch(`${baseUrl}/api/auth/webauthn/login/options`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(webauthnRes.headers.get('permissions-policy'), PERMISSIONS_POLICY_VALUE);
    assert.match(
      webauthnRes.headers.get('permissions-policy') || '',
      /publickey-credentials-get=\(self\), publickey-credentials-create=\(self\)/
    );
    assert.equal(webauthnRes.headers.get('cache-control'), SENSITIVE_CACHE_CONTROL_VALUE);
  } finally {
    if (prevWebhookSecret === undefined) delete process.env.PAYMENT_WEBHOOK_SECRET;
    else process.env.PAYMENT_WEBHOOK_SECRET = prevWebhookSecret;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P0-E: Node and Vercel runtime parity + vercel.json exact CSP and caching alignment', async () => {
  // 1. Verify vercel.json rules match Node constants byte-for-byte with zero /api/* CSP contradiction
  const vercelConfig = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8')
  ) as {
    headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };

  const rootRule = vercelConfig.headers?.find((r) => r.source === '/(.*)');
  const apiRule = vercelConfig.headers?.find((r) => r.source === '/api/(.*)');
  const indexRule = vercelConfig.headers?.find((r) => r.source === '/index.html');
  const assetsRule = vercelConfig.headers?.find((r) => r.source === '/assets/(.*)');

  assert.ok(rootRule, 'vercel.json must define /(.*) header rule');
  assert.ok(apiRule, 'vercel.json must define /api/(.*) strict CSP override rule');
  assert.ok(indexRule, 'vercel.json must define /index.html Cache-Control rule');
  assert.ok(assetsRule, 'vercel.json must define /assets/(.*) immutable Cache-Control rule');

  const rootHeaders = new Map(rootRule.headers.map((h) => [h.key, h.value]));
  assert.equal(rootHeaders.get('Content-Security-Policy'), PRODUCTION_DOCUMENT_CSP);
  assert.equal(rootHeaders.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(rootHeaders.get('X-Frame-Options'), 'DENY');
  assert.equal(rootHeaders.get('Referrer-Policy'), REFERRER_POLICY_VALUE);
  assert.equal(rootHeaders.get('Permissions-Policy'), PERMISSIONS_POLICY_VALUE);
  assert.equal(rootHeaders.get('Strict-Transport-Security'), HSTS_VALUE);
  assert.equal(rootHeaders.get('Cross-Origin-Opener-Policy'), COOP_VALUE);

  const apiHeaders = new Map(apiRule.headers.map((h) => [h.key, h.value]));
  assert.equal(apiHeaders.get('Content-Security-Policy'), API_CONTENT_SECURITY_POLICY);

  const indexHeaders = new Map(indexRule.headers.map((h) => [h.key, h.value]));
  assert.equal(indexHeaders.get('Cache-Control'), 'no-cache');

  const assetsHeaders = new Map(assetsRule.headers.map((h) => [h.key, h.value]));
  assert.equal(assetsHeaders.get('Cache-Control'), 'public, max-age=31536000, immutable');

  // 2. Live HTTP parity between Node createApp() and Vercel createVercelApp() (/api/index?bfpath=...)
  const nodeSrv = await startServer(createApp());
  const vercelSrv = await startServer(createVercelApp());

  try {
    const [nodeHealth, vercelHealth] = await Promise.all([
      fetch(`${nodeSrv.baseUrl}/api/health`),
      fetch(`${vercelSrv.baseUrl}/api/index?bfpath=health`),
    ]);
    for (const key of [
      'content-security-policy',
      'x-content-type-options',
      'x-frame-options',
      'referrer-policy',
      'permissions-policy',
      'x-powered-by',
    ]) {
      assert.equal(
        vercelHealth.headers.get(key),
        nodeHealth.headers.get(key),
        `Header mismatch between Node and Vercel on /api/health for ${key}`
      );
    }

    const [nodeSensitive, vercelSensitive] = await Promise.all([
      fetch(`${nodeSrv.baseUrl}/api/admin/ledger/trial-balance`),
      fetch(`${vercelSrv.baseUrl}/api/index?bfpath=admin/ledger/trial-balance`),
    ]);
    assert.equal(nodeSensitive.status, 401);
    assert.equal(vercelSensitive.status, 401);
    assert.equal(nodeSensitive.headers.get('cache-control'), SENSITIVE_CACHE_CONTROL_VALUE);
    assert.equal(vercelSensitive.headers.get('cache-control'), SENSITIVE_CACHE_CONTROL_VALUE);
    assert.equal(vercelSensitive.headers.get('content-security-policy'), API_CONTENT_SECURITY_POLICY);
    assert.equal(vercelSensitive.headers.get('x-powered-by'), null);

    // Malformed JSON parity on Vercel handler
    const vercelBadJson = await fetch(`${vercelSrv.baseUrl}/api/index?bfpath=auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid',
    });
    assert.ok(vercelBadJson.status >= 400, `Expected error status for malformed JSON on Vercel handler, got ${vercelBadJson.status}`);
    assert.equal(vercelBadJson.headers.get('content-security-policy'), API_CONTENT_SECURITY_POLICY);
    assert.equal(vercelBadJson.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(vercelBadJson.headers.get('cache-control'), SENSITIVE_CACHE_CONTROL_VALUE);
  } finally {
    await new Promise<void>((resolve) => nodeSrv.server.close(() => resolve()));
    await new Promise<void>((resolve) => vercelSrv.server.close(() => resolve()));
  }
});

test('P0-E: Static assets and HTML shell load with production CSP and proper Cache-Control without no-store breaking static caching', async () => {
  // Verify index.html & public static assets integrity
  const indexHtml = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
  assert.match(indexHtml, /<script src="\/theme-init\.js"><\/script>/);
  assert.equal(fs.existsSync(path.join(process.cwd(), 'public', 'theme-init.js')), true);
  assert.equal(fs.existsSync(path.join(process.cwd(), 'public', 'site.webmanifest')), true);

  // Simulate production Node static serving (mirrors server.ts)
  const app = createApp();
  app.use(
    '/assets',
    express.static(path.join(process.cwd(), 'public'), {
      maxAge: '1y',
      immutable: true,
    })
  );
  app.get('/', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(indexHtml);
  });

  const srv = await startServer(app);
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    const expectedHttpProdCsp = buildDocumentContentSecurityPolicy({
      isProduction: true,
      isHttps: false,
      reportUri: null,
    });

    const htmlRes = await fetch(`${srv.baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers.get('content-security-policy'), expectedHttpProdCsp);
    assert.equal(htmlRes.headers.get('cache-control'), 'no-cache');
    assert.equal(htmlRes.headers.get('cross-origin-opener-policy'), COOP_VALUE);

    const assetRes = await fetch(`${srv.baseUrl}/assets/theme-init.js`);
    assert.equal(assetRes.status, 200);
    assert.equal(assetRes.headers.get('x-content-type-options'), 'nosniff');
    assert.match(assetRes.headers.get('cache-control') || '', /immutable/);
    assert.doesNotMatch(assetRes.headers.get('cache-control') || '', /no-store/);
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
    await new Promise<void>((resolve) => srv.server.close(() => resolve()));
  }
});
