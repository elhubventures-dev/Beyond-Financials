/**
 * Beyond Financials - Public Website & Customer Registration Regression Suite
 *
 * Verifies via React server rendering (renderToStaticMarkup), static HTML checks,
 * and live Express backend integration tests (without modifying backend logic):
 * 1. Customer registration CTAs (Create Account, Get Started, Sign In) navigate cleanly
 *    with zero waitlist gates or pre-launch blockers.
 * 2. Exact post-registration expectations, email verification guidance, and the 6
 *    non-guaranteed service disclosures appear on registration and FAQ surfaces.
 * 3. Unsupported custody claims (1:1 custody, 0.00% custody), unverified mockup KYC
 *    badges (Tier 2 · Verified, KYC Tier 2), unqualified biometric claims, and fake
 *    app store links are absent across all public pages and mockups.
 * 4. End-to-end backend customer registration flow: valid registration, email verification
 *    dispatch, unverified/unfunded CUSTOMER account state, subsequent sign-in, invalid
 *    input rejection, duplicate email rejection, and registration rate limiting (HTTP 429).
 */

import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RouterProvider } from '../router/Router';
import { ThemeProvider } from '../providers/ThemeProvider';
import { AuthProvider } from '../providers/AuthProvider';
import { Header } from '../components/layout/Header';
import { Footer } from '../components/layout/Footer';
import { MobileAppsSection } from '../components/landing/MobileAppsSection';
import { HomePage } from '../pages/HomePage';
import { ServicesHubPage } from '../pages/ServicesHubPage';
import { BankingPage } from '../pages/BankingPage';
import { SavingsPage } from '../pages/SavingsPage';
import { LoansPage } from '../pages/LoansPage';
import { PaymentsPage } from '../pages/PaymentsPage';
import { InvestmentsPage } from '../pages/InvestmentsPage';
import { CryptoPage } from '../pages/CryptoPage';
import { AboutPage } from '../pages/AboutPage';
import { SecurityPage } from '../pages/SecurityPage';
import { FAQPage } from '../pages/FAQPage';
import { ContactPage } from '../pages/ContactPage';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { createApp } from '../../server/app';
import { resetAuthRateLimitsForTests } from '../../server/middleware/authRateLimit';
import { rateLimitStore } from '../../server/services/rateLimitStore';
import {
  EmailTransport,
  EmailTransportPayload,
  resetEmailStateForTests,
  setEmailTransportForTests,
} from '../../server/services/emailService';

function renderPublic(node: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        RouterProvider,
        null,
        React.createElement(AuthProvider, null, node)
      )
    )
  );
}

const REQUIRED_EXPECTATIONS_COPY =
  'Create your Beyond Financials account and access your customer web portal. Some financial services and external integrations are being introduced progressively and may require additional verification or availability confirmation.';

const PROHIBITED_PUBLIC_PATTERNS = [
  /Join the Waitlist/i,
  /Join Priority Waitlist/i,
  /Join the .* Waitlist/i,
  /Early Access List/i,
  /Services are not live yet/i,
  /apps\.apple\.com/i,
  /play\.google\.com/i,
  /1:1/i,
  /0\.00%\s*Custody/i,
  /principal custody/i,
  /custody vault/i,
  /custody reserve/i,
  /custody ledger/i,
  /fixed-income custody/i,
  /internal custody/i,
  /Tier 2\s*·\s*Verified/i,
  /KYC Tier 2/i,
  /bank-grade/i,
  /Touch ID/i,
  /Face ID/i,
];

test('index.html has product-led SEO metadata, zero waitlist copy, and strict CSP script hygiene', () => {
  const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.match(html, /<title>Beyond Financials \| Digital Financial Platform for Nigeria<\/title>/);
  assert.match(html, /property="og:title" content="Beyond Financials \| Digital Financial Platform for Nigeria"/);
  assert.doesNotMatch(html, /waitlist|pre-launch|Services are not live|1:1/i);
  const scriptTags = [...html.matchAll(/<script\b([^>]*)>/gi)];
  assert.ok(scriptTags.length > 0, 'Expected external module/init script tags in index.html');
  for (const match of scriptTags) {
    assert.match(match[1], /\bsrc=/, 'All <script> tags in index.html must use external src');
  }
});

test('MobileAppsSection and HeroSection display App Store & Google Play clearly marked COMING SOON with no fake links', () => {
  const mobileHtml = renderPublic(React.createElement(MobileAppsSection));
  const homeHtml = renderPublic(React.createElement(HomePage));

  for (const html of [mobileHtml, homeHtml]) {
    assert.match(html, /App Store/i);
    assert.match(html, /Google Play/i);
    assert.match(html, /COMING SOON/i);
    assert.match(html, /aria-label="Apple App Store — Coming Soon"/);
    assert.match(html, /aria-label="Google Play — Coming Soon"/);
    assert.doesNotMatch(html, /apps\.apple\.com|play\.google\.com|qr code/i);
    // Store badges must not wrap store names inside clickable anchor tags
    assert.doesNotMatch(html, /<a[^>]*>[^<]*(App Store|Google Play)/i);
  }
});

test('Header and Footer render Create Account / Get Started / Sign In navigation with accurate non-bank & ledger disclosures', () => {
  const headerHtml = renderPublic(React.createElement(Header));
  const footerHtml = renderPublic(React.createElement(Footer));

  for (const pattern of PROHIBITED_PUBLIC_PATTERNS) {
    assert.doesNotMatch(headerHtml, pattern, `Header matched prohibited pattern: ${pattern}`);
    assert.doesNotMatch(footerHtml, pattern, `Footer matched prohibited pattern: ${pattern}`);
  }

  assert.match(headerHtml, /Sign In/);
  assert.match(headerHtml, /href="\/login"/);
  assert.match(headerHtml, /Get Started/);
  assert.match(headerHtml, /href="\/register"/);
  assert.match(footerHtml, /not a licensed commercial bank/i);
  assert.match(footerHtml, /independently safeguarded bank deposits/i);
  assert.match(footerHtml, /Coming Soon/i);
});

test('All public pages and RegisterPage render with zero waitlist framing, unsupported custody wording, or fake store links', () => {
  const pages: Array<[string, React.ReactElement]> = [
    ['HomePage', React.createElement(HomePage)],
    ['ServicesHubPage', React.createElement(ServicesHubPage)],
    ['BankingPage', React.createElement(BankingPage)],
    ['SavingsPage', React.createElement(SavingsPage)],
    ['LoansPage', React.createElement(LoansPage)],
    ['PaymentsPage', React.createElement(PaymentsPage)],
    ['InvestmentsPage', React.createElement(InvestmentsPage)],
    ['CryptoPage', React.createElement(CryptoPage)],
    ['AboutPage', React.createElement(AboutPage)],
    ['SecurityPage', React.createElement(SecurityPage)],
    ['FAQPage', React.createElement(FAQPage)],
    ['ContactPage', React.createElement(ContactPage)],
    ['RegisterPage', React.createElement(RegisterPage)],
  ];

  for (const [name, element] of pages) {
    const html = renderPublic(element);
    assert.ok(html.length > 500, `${name} rendered unexpectedly short markup`);
    for (const pattern of PROHIBITED_PUBLIC_PATTERNS) {
      assert.doesNotMatch(html, pattern, `${name} matched prohibited pattern: ${pattern}`);
    }
    if (name === 'HomePage') {
      assert.match(html, /Create Account/);
      assert.match(html, /href="\/register"/);
      assert.match(html, /href="\/login"/);
      assert.match(html, /Preview Mobile App/);
      assert.match(html, /href="#application-preview"/);
      assert.ok(html.includes(REQUIRED_EXPECTATIONS_COPY), 'HomePage must display required post-registration expectations copy');
      assert.match(html, /illustrative demo balances and transactions/i);
      assert.match(html, /Demo Preview/);
    }
  }
});

test('RegisterPage and FAQPage clearly state post-registration expectations, email verification, and non-guaranteed services', () => {
  const registerHtml = renderPublic(React.createElement(RegisterPage));
  const faqHtml = renderPublic(React.createElement(FAQPage));

  for (const [name, html] of [
    ['RegisterPage', registerHtml],
    ['FAQPage', faqHtml],
  ]) {
    assert.ok(html.includes(REQUIRED_EXPECTATIONS_COPY), `${name} must include exact expectations statement`);
    assert.match(html, /verification email/i, `${name} must mention email verification`);
    assert.match(html, /loan approval/i, `${name} must disclose no guaranteed loan approval`);
    assert.match(html, /investment eligibility/i, `${name} must disclose no guaranteed investment eligibility`);
    assert.match(html, /immediate access to every financial service/i, `${name} must disclose progressive service access`);
    assert.match(html, /external bank transfer availability/i, `${name} must disclose external bank transfer scope`);
    assert.match(html, /third-party bill fulfillment/i, `${name} must disclose third-party bill fulfillment scope`);
    assert.match(html, /automated identity verification/i, `${name} must disclose manual identity verification`);
  }

  assert.match(registerHtml, /Sign in here/);
  assert.match(registerHtml, /href="\/login"/);
  assert.match(registerHtml, /Create Account/);
});

test('Public product and security pages maintain accurate financial, ledger, and passkey disclosures', () => {
  const savingsHtml = renderPublic(React.createElement(SavingsPage));
  assert.match(savingsHtml, /internal double-entry ledger/i);
  assert.match(savingsHtml, /0% advertised interest/i);
  assert.match(savingsHtml, /not represent independently safeguarded bank deposits/i);

  const loansHtml = renderPublic(React.createElement(LoansPage));
  assert.match(loansHtml, /indicative/i);
  assert.match(loansHtml, /60%/);
  assert.match(loansHtml, /manual/i);
  assert.match(loansHtml, /contact/i);

  const paymentsHtml = renderPublic(React.createElement(PaymentsPage));
  assert.match(paymentsHtml, /internal ledger/i);
  assert.match(paymentsHtml, /upcoming/i);

  const investmentsHtml = renderPublic(React.createElement(InvestmentsPage));
  assert.match(investmentsHtml, /internal fixed-income ledger/i);
  assert.match(investmentsHtml, /brokerage/i);
  assert.match(investmentsHtml, /never guaranteed/i);

  const cryptoHtml = renderPublic(React.createElement(CryptoPage));
  assert.match(cryptoHtml, /reference-only watchlist/i);
  assert.match(cryptoHtml, /NOT operational/i);

  const securityHtml = renderPublic(React.createElement(SecurityPage));
  assert.match(securityHtml, /optional WebAuthn passkeys on supported devices and browsers/i);
});

// ============================================================================
// REAL BACKEND CUSTOMER REGISTRATION & SIGN-IN FLOW VERIFICATION
// ============================================================================

describe('public customer registration and sign-in backend flow', { concurrency: 1 }, () => {
  let server: http.Server;
  let baseUrl = '';
  const sentEmails: EmailTransportPayload[] = [];
  const prevAppBaseUrl = process.env.APP_BASE_URL;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevRegisterMax = process.env.RATE_LIMIT_REGISTER_MAX;

  const mockTransport: EmailTransport = {
    async send(payload) {
      sentEmails.push(payload);
      return { ok: true, id: `reg_test_${sentEmails.length}` };
    },
  };

  async function apiRequest(
    endpoint: string,
    init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}
  ) {
    const response = await fetch(`${baseUrl}${endpoint}`, {
      method: init.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        'X-Auth-Client': 'browser',
        ...(init.headers || {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });

    const text = await response.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }

    const setCookies =
      typeof (response.headers as any).getSetCookie === 'function'
        ? ((response.headers as any).getSetCookie() as string[])
        : [response.headers.get('set-cookie') || ''].filter(Boolean);

    return { status: response.status, json, headers: response.headers, setCookies };
  }

  before(async () => {
    process.env.NODE_ENV = 'test';
    resetEmailStateForTests();
    setEmailTransportForTests(mockTransport);
    resetAuthRateLimitsForTests();
    rateLimitStore.setEnforceLimitsInTests(false);

    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    process.env.APP_BASE_URL = baseUrl;
  });

  after(async () => {
    resetEmailStateForTests();
    resetAuthRateLimitsForTests();
    rateLimitStore.setEnforceLimitsInTests(false);
    if (prevAppBaseUrl === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = prevAppBaseUrl;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevRegisterMax === undefined) delete process.env.RATE_LIMIT_REGISTER_MAX;
    else process.env.RATE_LIMIT_REGISTER_MAX = prevRegisterMax;

    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  });

  test('valid customer registration creates an unverified CUSTOMER account, sets HttpOnly cookie + CSRF token, triggers email verification, and supports subsequent sign-in', async () => {
    const email = `customer.reg.${Date.now()}@example.com`;
    const password = 'StrongUser#2026!';
    const emailsBefore = sentEmails.length;

    const regRes = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Chinedu',
        lastName: 'Okafor',
        email,
        phone: '+2348012345678',
        country: 'NG',
        countryCode: '+234',
        password,
        confirmPassword: password,
        termsAccepted: true,
      },
    });

    assert.equal(regRes.status, 201, `Expected 201 on valid registration, got ${regRes.status}: ${JSON.stringify(regRes.json)}`);
    assert.equal(regRes.json.success, true);
    const createdUser = regRes.json.data?.user;
    assert.ok(createdUser, 'Registration must return data.user');
    assert.equal(createdUser.email, email);
    assert.deepEqual(createdUser.roles, ['CUSTOMER']);
    assert.equal(createdUser.accountType, 'CUSTOMER');
    assert.equal(createdUser.emailVerified, false);
    assert.equal(createdUser.phoneVerified, false);
    assert.ok(
      !createdUser.permissions.includes('ADMIN_MANAGE') && !createdUser.permissions.includes('KYC_REVIEW'),
      'Public registration must never grant elevated staff permissions'
    );
    assert.ok(
      typeof regRes.json.data?.csrfToken === 'string' && regRes.json.data.csrfToken.length >= 16,
      'Browser registration must return a CSRF token'
    );

    const sessionCookie = regRes.setCookies.find((c) => /HttpOnly/i.test(c));
    assert.ok(sessionCookie, 'Registration must issue an HttpOnly session cookie');
    const cookiePair = sessionCookie!.split(';')[0];

    // Confirm email verification flow was initiated (non-blocking)
    await new Promise((resolve) => setTimeout(resolve, 40));
    const verificationEmails = sentEmails.slice(emailsBefore).filter((m) => m.to === email);
    assert.ok(verificationEmails.length >= 1, 'Registration must dispatch email verification notice');

    // Confirm authenticated session resolves cleanly using the issued HttpOnly cookie
    const sessionRes = await apiRequest('/api/auth/session', {
      method: 'GET',
      headers: { Cookie: cookiePair },
    });
    assert.equal(sessionRes.status, 200);
    assert.equal(sessionRes.json.success, true);
    assert.equal(sessionRes.json.data?.user?.email, email);
    assert.deepEqual(sessionRes.json.data?.user?.roles, ['CUSTOMER']);
    assert.equal(sessionRes.json.data?.session?.authTransport, 'cookie');

    // Confirm subsequent sign-in works with the exact registered credentials
    const loginRes = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.json.success, true);
    assert.equal(loginRes.json.data?.user?.email, email);
    assert.deepEqual(loginRes.json.data?.user?.roles, ['CUSTOMER']);
    assert.ok(loginRes.setCookies.some((c) => /HttpOnly/i.test(c)));

    // Confirm wrong password is rejected
    const wrongPwRes = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'WrongPassword#999!' },
    });
    assert.equal(wrongPwRes.status, 401);
    assert.equal(wrongPwRes.json.success, false);
  });

  test('invalid registration inputs are rejected with 400 and send no verification email', async () => {
    const emailsBefore = sentEmails.length;

    const badEmailRes = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Ada',
        lastName: 'Bello',
        email: 'not-a-valid-email',
        phone: '+2348012345678',
        country: 'NG',
        countryCode: '+234',
        password: 'StrongUser#2026!',
        confirmPassword: 'StrongUser#2026!',
        termsAccepted: true,
      },
    });
    assert.equal(badEmailRes.status, 400);
    assert.equal(badEmailRes.json.success, false);

    const mismatchRes = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Ada',
        lastName: 'Bello',
        email: `mismatch.${Date.now()}@example.com`,
        phone: '+2348012345678',
        country: 'NG',
        countryCode: '+234',
        password: 'StrongUser#2026!',
        confirmPassword: 'DifferentUser#2026!',
        termsAccepted: true,
      },
    });
    assert.equal(mismatchRes.status, 400);
    assert.equal(mismatchRes.json.success, false);

    const noTermsRes = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Ada',
        lastName: 'Bello',
        email: `noterms.${Date.now()}@example.com`,
        phone: '+2348012345678',
        country: 'NG',
        countryCode: '+234',
        password: 'StrongUser#2026!',
        confirmPassword: 'StrongUser#2026!',
        termsAccepted: false,
      },
    });
    assert.equal(noTermsRes.status, 400);
    assert.equal(noTermsRes.json.success, false);

    assert.equal(sentEmails.length, emailsBefore, 'Invalid registration attempts must not send emails');
  });

  test('duplicate email registration is rejected cleanly without elevating or exposing existing account data', async () => {
    const email = `dup.customer.${Date.now()}@example.com`;
    const password = 'StrongUser#2026!';

    const first = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Tunde',
        lastName: 'Balogun',
        email,
        phone: '+2348023456789',
        country: 'NG',
        countryCode: '+234',
        password,
        confirmPassword: password,
        termsAccepted: true,
      },
    });
    assert.equal(first.status, 201);

    const duplicate = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Another',
        lastName: 'Person',
        email: email.toUpperCase(),
        phone: '+2348099999999',
        country: 'NG',
        countryCode: '+234',
        password,
        confirmPassword: password,
        termsAccepted: true,
      },
    });
    assert.ok(
      duplicate.status === 400 || duplicate.status === 409,
      `Expected 400/409 on duplicate email, got ${duplicate.status}`
    );
    assert.equal(duplicate.json.success, false);
    assert.equal(duplicate.json.user, undefined);
  });

  test('registration endpoint enforces distributed rate limiting (HTTP 429) once threshold is exceeded', async () => {
    resetAuthRateLimitsForTests();
    process.env.RATE_LIMIT_REGISTER_MAX = '3';
    rateLimitStore.setEnforceLimitsInTests(true);

    try {
      const payload = {
        firstName: 'A',
        lastName: 'B',
        email: 'bad-email-for-rate-limit-check',
        phone: '+2348012345678',
        country: 'NG',
        countryCode: '+234',
        password: 'weak',
        confirmPassword: 'weak',
        termsAccepted: false,
      };

      for (let i = 0; i < 3; i += 1) {
        const res = await apiRequest('/api/auth/register', {
          method: 'POST',
          body: payload,
        });
        assert.equal(res.status, 400, `Attempt ${i + 1} should hit validation (400) before rate limit`);
      }

      const blocked = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: payload,
      });
      assert.equal(blocked.status, 429, 'Fourth attempt beyond limit must return HTTP 429');
      assert.equal(blocked.json.success, false);
      assert.ok(blocked.headers.get('retry-after'), 'HTTP 429 response must include Retry-After header');
    } finally {
      rateLimitStore.setEnforceLimitsInTests(false);
      resetAuthRateLimitsForTests();
      if (prevRegisterMax === undefined) delete process.env.RATE_LIMIT_REGISTER_MAX;
      else process.env.RATE_LIMIT_REGISTER_MAX = prevRegisterMax;
    }
  });
});
