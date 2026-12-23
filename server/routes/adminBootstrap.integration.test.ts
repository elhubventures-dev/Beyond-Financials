import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../app';

process.env.NODE_ENV = 'test';
process.env.DISABLE_DEMO_SEED = 'true';
process.env.EMAIL_DELIVERY_MODE = 'console';
process.env.ADMIN_API_KEY = 'test-bootstrap-admin-key-2026';

async function startServer() {
  const app = createApp();
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

async function reqJson(
  baseUrl: string,
  path: string,
  options?: { method?: string; body?: unknown; headers?: Record<string, string> }
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options?.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as any;
  return { status: res.status, json };
}

test('One-time Super Admin bootstrap: key enforcement, RBAC unlock, and permanent lock', async () => {
  const { server, baseUrl } = await startServer();

  try {
    // 1. Bootstrap should initially be available and require ADMIN_API_KEY
    const statusBefore = await reqJson(baseUrl, '/api/auth/admin-bootstrap/status');
    assert.equal(statusBefore.status, 200);
    assert.equal(statusBefore.json.data.available, true);
    assert.equal(statusBefore.json.data.requiresAdminKey, true);

    // 2. Reject missing ADMIN_API_KEY
    const noKey = await reqJson(baseUrl, '/api/auth/admin-bootstrap', {
      method: 'POST',
      body: {
        firstName: 'Ada',
        lastName: 'Okafor',
        email: 'founder@beyondfinancials.ng',
        phone: '+2348012345678',
        password: 'SuperAdmin#Password2026',
        confirmPassword: 'SuperAdmin#Password2026',
      },
    });
    assert.equal(noKey.status, 401);
    assert.equal(noKey.json.error.code, 'INVALID_ADMIN_KEY');

    // 3. Reject wrong ADMIN_API_KEY
    const badKey = await reqJson(baseUrl, '/api/auth/admin-bootstrap', {
      method: 'POST',
      body: {
        adminKey: 'wrong-key-attempt',
        firstName: 'Ada',
        lastName: 'Okafor',
        email: 'founder@beyondfinancials.ng',
        phone: '+2348012345678',
        password: 'SuperAdmin#Password2026',
        confirmPassword: 'SuperAdmin#Password2026',
      },
    });
    assert.equal(badKey.status, 401);
    assert.equal(badKey.json.error.code, 'INVALID_ADMIN_KEY');

    // 4. Succeed with valid ADMIN_API_KEY
    const claimed = await reqJson(baseUrl, '/api/auth/admin-bootstrap', {
      method: 'POST',
      body: {
        adminKey: process.env.ADMIN_API_KEY,
        firstName: 'Ada',
        lastName: 'Okafor',
        email: 'founder@beyondfinancials.ng',
        phone: '+2348012345678',
        password: 'SuperAdmin#Password2026',
        confirmPassword: 'SuperAdmin#Password2026',
      },
    });
    assert.equal(claimed.status, 201, `Bootstrap failed: ${JSON.stringify(claimed.json)}`);
    assert.equal(claimed.json.data.promotedExisting, false);
    assert.ok(claimed.json.data.user.roles.includes('SUPER_ADMIN'));
    assert.ok(claimed.json.data.user.roles.includes('ADMIN'));
    assert.ok(claimed.json.data.user.roles.includes('COMPLIANCE'));
    assert.ok(claimed.json.data.user.roles.includes('FINANCE'));

    const token = claimed.json.data.session.sessionId as string;
    assert.ok(token);

    // 5. Claimed SUPER_ADMIN Bearer token unlocks Leads, KYC, and Ledger admin desks without x-admin-key
    const leadsRes = await reqJson(baseUrl, '/api/admin/leads', {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(leadsRes.status, 200);

    const kycRes = await reqJson(baseUrl, '/api/admin/kyc/queue', {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(kycRes.status, 200);

    const ledgerRes = await reqJson(baseUrl, '/api/admin/ledger/trial-balance', {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(ledgerRes.status, 200);

    // 6. Status now reports permanently locked (available: false)
    const statusAfter = await reqJson(baseUrl, '/api/auth/admin-bootstrap/status');
    assert.equal(statusAfter.status, 200);
    assert.equal(statusAfter.json.data.available, false);

    // 7. Second claim attempt returns 409 ADMIN_ALREADY_CLAIMED even with valid ADMIN_API_KEY
    const secondClaim = await reqJson(baseUrl, '/api/auth/admin-bootstrap', {
      method: 'POST',
      body: {
        adminKey: process.env.ADMIN_API_KEY,
        firstName: 'Second',
        lastName: 'Admin',
        email: 'second@beyondfinancials.ng',
        phone: '+2348099998888',
        password: 'AnotherStrong#Password2026',
        confirmPassword: 'AnotherStrong#Password2026',
      },
    });
    assert.equal(secondClaim.status, 409);
    assert.equal(secondClaim.json.error.code, 'ADMIN_ALREADY_CLAIMED');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
