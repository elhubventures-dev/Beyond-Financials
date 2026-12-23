import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApp } from '../app';
import { buildSslConfig, MIGRATIONS } from './migrations';
import { isDatabaseConfigured } from './pool';
import { CryptoService } from '../services/cryptoService';
import { resetAuthRateLimitsForTests } from '../middleware/authRateLimit';

process.env.NODE_ENV = 'test';
process.env.APP_BASE_URL = 'http://127.0.0.1:3000';
process.env.ADMIN_API_KEY = 'persistence-test-admin-key';

let server: http.Server;
let baseUrl = '';

async function request(
  path: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}
) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: init.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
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
  return { status: response.status, json, headers: response.headers };
}

describe('PostgreSQL persistence layer and API security hardening', { concurrency: 1 }, () => {
  before(async () => {
    resetAuthRateLimitsForTests();
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  });

  test('SSL config enforces TLS for Neon/remote hosts and allows explicit localhost disable', () => {
    assert.deepEqual(
      buildSslConfig('postgresql://user:pass@ep-demo.aws.neon.tech/neondb?sslmode=require'),
      { rejectUnauthorized: true }
    );
    assert.deepEqual(
      buildSslConfig('postgresql://user:pass@db.example.com/app'),
      { rejectUnauthorized: true }
    );
    assert.equal(
      buildSslConfig('postgresql://user:pass@localhost:5432/app?sslmode=disable'),
      false
    );
  });

  test('initial SQL migration defines all required Step 1 tables', () => {
    assert.ok(MIGRATIONS.length >= 1);
    const sql = MIGRATIONS.map((m) => m.sql).join('\n');
    for (const table of [
      'users',
      'user_sessions',
      'password_reset_tokens',
      'email_verification_tokens',
      'security_events',
      'waitlist_leads',
      'waitlist_unsubscribe_tokens',
      'contact_enquiries',
      'audit_logs',
      'email_delivery_logs',
    ]) {
      assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`));
    }
  });

  test('test mode stays hermetic unless TEST_USE_DATABASE=true', () => {
    assert.equal(isDatabaseConfigured(), false);
  });

  test('CryptoService.hashIp produces non-reversible hex HMAC rather than Base64', () => {
    const rawIp = '197.210.55.10';
    const hash = CryptoService.hashIp(rawIp);
    assert.ok(hash);
    assert.match(hash, /^[a-f0-9]{16}$/);
    assert.notEqual(hash, Buffer.from(rawIp).toString('base64').slice(0, 10));
    assert.equal(CryptoService.hashIp(rawIp), hash);
    assert.notEqual(CryptoService.hashIp('197.210.55.11'), hash);
  });

  test('GET /api/health reports persistence mode cleanly without leaking secrets', async () => {
    const res = await request('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.json.data.persistence.mode, 'memory');
    assert.equal(res.json.data.persistence.connected, true);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });

  test('GET /api/waitlist/stats requires admin credentials and accepts ADMIN_API_KEY or RBAC admin session', async () => {
    const unauth = await request('/api/waitlist/stats');
    assert.equal(unauth.status, 401);

    const prevBreakGlass = process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS;
    process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS = 'true';
    try {
      const byKey = await request('/api/waitlist/stats', {
        headers: { 'x-admin-key': process.env.ADMIN_API_KEY || '' },
      });
      assert.equal(byKey.status, 200);
      assert.equal(typeof byKey.json.data.totalLeads, 'number');
    } finally {
      if (prevBreakGlass === undefined) delete process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS;
      else process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS = prevBreakGlass;
    }

    const adminLogin = await request('/api/auth/login', {
      method: 'POST',
      body: {
        email: 'admin@beyondfinancials.ng',
        password: 'AdminMaster2026!',
      },
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.json.data.session.sessionId;

    const byRbac = await request('/api/waitlist/stats', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(byRbac.status, 200);

    // Non-admin customer session must still be denied on admin routes
    const customerLogin = await request('/api/auth/login', {
      method: 'POST',
      body: {
        email: 'customer@beyondfinancials.ng',
        password: 'BeyondPass2026!',
      },
    });
    assert.equal(customerLogin.status, 200);
    const customerToken = customerLogin.json.data.session.sessionId;

    const deniedCustomer = await request('/api/admin/leads', {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(deniedCustomer.status, 403);
  });

  test('PATCH /api/auth/profile validates field formats strictly', async () => {
    const reg = await request('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Adaeze',
        lastName: 'Nwachukwu',
        email: `profile.val.${Date.now()}@example.com`,
        phone: '+2348039991122',
        password: 'BeyondPass2026!',
        confirmPassword: 'BeyondPass2026!',
        termsAccepted: true,
      },
    });
    assert.equal(reg.status, 201);
    const token = reg.json.data.session.sessionId;

    const badCountry = await request('/api/auth/profile', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: { country: 'NIGERIA_INVALID' },
    });
    assert.equal(badCountry.status, 400);

    const badPhone = await request('/api/auth/profile', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: { phone: 'abc' },
    });
    assert.equal(badPhone.status, 400);

    const badTimezone = await request('/api/auth/profile', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: { timezone: 'Africa/Lagos; DROP TABLE users;' },
    });
    assert.equal(badTimezone.status, 400);

    const validUpdate = await request('/api/auth/profile', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: { country: 'ng', timezone: 'Africa/Lagos', locale: 'en-NG' },
    });
    assert.equal(validUpdate.status, 200);
    assert.equal(validUpdate.json.data.country, 'NG');
  });

  test('contact enquiries are stored and accessible via protected admin oversight routes', async () => {
    const created = await request('/api/contact', {
      method: 'POST',
      body: {
        firstName: 'Femi',
        lastName: 'Olawale',
        email: `contact.persist.${Date.now()}@example.com`,
        category: 'partnership',
        subject: 'Banking partner enquiry',
        message: 'We would like to discuss settlement integrations ahead of launch.',
        consentAccepted: true,
      },
    });
    assert.equal(created.status, 201);
    const refId = created.json.data.referenceId;

    const denied = await request('/api/admin/contacts');
    assert.equal(denied.status, 401);

    const prevBreakGlass = process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS;
    process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS = 'true';
    try {
      const list = await request('/api/admin/contacts', {
        headers: { 'x-admin-key': process.env.ADMIN_API_KEY || '' },
      });
      assert.equal(list.status, 200);
      assert.equal(list.json.data.some((c: { id: string }) => c.id === refId), true);

      const updated = await request(`/api/admin/contacts/${refId}/status`, {
        method: 'PATCH',
        headers: { 'x-admin-key': process.env.ADMIN_API_KEY || '' },
        body: { status: 'ROUTED' },
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.json.data.status, 'ROUTED');
    } finally {
      if (prevBreakGlass === undefined) delete process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS;
      else process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS = prevBreakGlass;
    }
  });
});
