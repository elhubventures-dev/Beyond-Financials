/**
 * Beyond Financials - Distributed PostgreSQL Rate Limiting Tests (P0-B)
 *
 * Verifies:
 * 1. Forward-only migration 0011_distributed_rate_limits schema & indexes.
 * 2. Requests below limit succeed and include X-RateLimit-* headers.
 * 3. Requests exceeding limit return HTTP 429 + Retry-After header.
 * 4. Window expiry and reset allow subsequent requests using server-side timestamps.
 * 5. Concurrent parallel burst cannot bypass limits via race conditions.
 * 6. Multiple independent Express app instances share persistent rate-limit state.
 * 7. Privacy-preserving hashed IP/email bucket keys (zero raw IPs or emails stored).
 * 8. Proxy trust & X-Forwarded-For spoofing resistance (0-hop direct and 1-hop reverse proxy).
 * 9. Database failure handling: security-sensitive endpoints fail closed (503, zero leak),
 *    while documented low-risk public intake routes fail open cleanly.
 * 10. All 4 admin auth verification routes & WebAuthn registration routes are protected.
 * 11. Expired bucket cleanup removes stale records while preserving active buckets.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import type { QueryResult, QueryResultRow } from 'pg';

process.env.NODE_ENV = 'test';

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import express from 'express';
import { createApp } from '../app';
import { createVercelApp } from '../vercelHandler';
import { MIGRATIONS } from '../db/migrations';
import { closePool } from '../db/pool';
import { errorHandler } from '../middleware/errorHandler';
import {
  createDistributedRateLimiter,
  selectStrictestRateLimitDecision,
} from '../middleware/authRateLimit';
import { CryptoService } from './cryptoService';
import { userStore } from './userStore';
import { RbacService } from './rbacService';
import { UserRole } from '../types/auth';
import {
  CLEANUP_EVERY_N_HITS,
  CONSUME_BUCKET_SQL,
  DistributedRateLimitStore,
  PRUNE_EXPIRED_BUCKETS_SQL,
  buildHashedEmailSubject,
  classifyDatabaseErrorCode,
  normalizeClientIp,
  rateLimitStore,
  resolveTrustProxySetting,
  type RateLimitQueryExecutor,
} from './rateLimitStore';

interface SimulatedBucketRow {
  bucket_key: string;
  scope: string;
  hit_count: number;
  reset_at: Date;
  created_at: Date;
  updated_at: Date;
}

/**
 * Simulates a shared PostgreSQL `rate_limit_buckets` table honoring exact
 * `CONSUME_BUCKET_SQL` (atomic row-level UPSERT + server `NOW()`) and
 * `PRUNE_EXPIRED_BUCKETS_SQL` semantics, with controllable server clock.
 */
function createSimulatedPostgresBackend(initialNowMs = Date.now()) {
  const rows = new Map<string, SimulatedBucketRow>();
  let serverNowMs = initialNowMs;
  let totalConsumeQueries = 0;
  let totalPruneQueries = 0;

  const executor: RateLimitQueryExecutor = async <T extends QueryResultRow = QueryResultRow>(
    text: string,
    params: readonly unknown[] = []
  ): Promise<QueryResult<T>> => {
    const normalizedSql = text.trim();

    if (normalizedSql === CONSUME_BUCKET_SQL.trim()) {
      totalConsumeQueries += 1;
      const [bucketKey, scope, windowMsRaw] = params as [string, string, number];
      const windowMs = Number(windowMsRaw);

      // Simulate tiny async network round-trip while preserving PostgreSQL's atomic
      // row-level lock on `bucket_key` (all state read/mutate occurs atomically).
      await Promise.resolve();

      const now = serverNowMs;
      const existing = rows.get(bucketKey);
      let nextHitCount: number;
      let nextResetAtMs: number;

      if (!existing || existing.reset_at.getTime() <= now) {
        nextHitCount = 1;
        nextResetAtMs = now + windowMs;
        rows.set(bucketKey, {
          bucket_key: bucketKey,
          scope,
          hit_count: nextHitCount,
          reset_at: new Date(nextResetAtMs),
          created_at: existing?.created_at ?? new Date(now),
          updated_at: new Date(now),
        });
      } else {
        nextHitCount = existing.hit_count + 1;
        nextResetAtMs = existing.reset_at.getTime();
        existing.hit_count = nextHitCount;
        existing.updated_at = new Date(now);
      }

      return {
        command: 'INSERT',
        rowCount: 1,
        oid: 0,
        fields: [],
        rows: [
          {
            hit_count: nextHitCount,
            reset_at: new Date(nextResetAtMs),
            server_now: new Date(now),
          } as unknown as T,
        ],
      };
    }

    if (normalizedSql === PRUNE_EXPIRED_BUCKETS_SQL.trim()) {
      totalPruneQueries += 1;
      const [graceMsRaw, limitRaw] = params as [number, number];
      const cutoff = serverNowMs - Number(graceMsRaw);
      const limit = Number(limitRaw);

      const expiredKeys = Array.from(rows.values())
        .filter((r) => r.reset_at.getTime() <= cutoff)
        .sort((a, b) => a.reset_at.getTime() - b.reset_at.getTime())
        .slice(0, limit)
        .map((r) => r.bucket_key);

      for (const key of expiredKeys) {
        rows.delete(key);
      }

      return {
        command: 'DELETE',
        rowCount: expiredKeys.length,
        oid: 0,
        fields: [],
        rows: [],
      };
    }

    throw new Error(`Unexpected SQL in rate-limit test executor: ${normalizedSql.slice(0, 80)}`);
  };

  return {
    executor,
    rows,
    advanceServerClockMs(deltaMs: number) {
      serverNowMs += deltaMs;
    },
    getStats() {
      return { totalConsumeQueries, totalPruneQueries, rowCount: rows.size };
    },
  };
}

async function startTestServer() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function withEnvOverrides(
  overrides: Record<string, string | undefined>,
  fn: () => Promise<void> | void
) {
  const previous = new Map<string, string | undefined>();
  for (const [key, val] of Object.entries(overrides)) {
    previous.set(key, process.env[key]);
    if (val === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }
  try {
    await fn();
  } finally {
    for (const [key, val] of previous.entries()) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  }
}

test('Migration 0011_distributed_rate_limits is forward-only and creates indexed rate_limit_buckets table', () => {
  const m0011 = MIGRATIONS.find((m) => m.version === '0011');
  assert.ok(m0011, 'Expected migration version 0011 to exist');
  assert.equal(m0011.name, 'distributed_rate_limits');
  assert.match(m0011.sql, /CREATE TABLE IF NOT EXISTS rate_limit_buckets/i);
  assert.match(m0011.sql, /bucket_key TEXT PRIMARY KEY/i);
  assert.match(m0011.sql, /idx_rate_limit_buckets_reset_at/i);
  assert.match(m0011.sql, /idx_rate_limit_buckets_scope_reset/i);

  // Migrations 0001-0010 must remain intact before 0011
  const versions = MIGRATIONS.map((m) => m.version);
  assert.deepEqual(versions.slice(0, 11), [
    '0001',
    '0002',
    '0003',
    '0004',
    '0005',
    '0006',
    '0007',
    '0008',
    '0009',
    '0010',
    '0011',
  ]);
});

test('Proxy trust resolution and IP normalization behave safely across environments', async () => {
  await withEnvOverrides({ NODE_ENV: 'test', VERCEL: undefined, TRUST_PROXY_HOPS: undefined }, () => {
    assert.equal(resolveTrustProxySetting(), false);
  });

  await withEnvOverrides({ NODE_ENV: 'production', VERCEL: undefined, TRUST_PROXY_HOPS: undefined }, () => {
    assert.equal(resolveTrustProxySetting(), 1);
  });

  await withEnvOverrides({ NODE_ENV: 'development', VERCEL: '1', TRUST_PROXY_HOPS: undefined }, () => {
    assert.equal(resolveTrustProxySetting(), 1);
  });

  await withEnvOverrides({ NODE_ENV: 'production', TRUST_PROXY_HOPS: '0' }, () => {
    assert.equal(resolveTrustProxySetting(), false);
  });

  await withEnvOverrides({ NODE_ENV: 'test', TRUST_PROXY_HOPS: '2' }, () => {
    assert.equal(resolveTrustProxySetting(), 2);
  });

  await withEnvOverrides({ NODE_ENV: 'production', TRUST_PROXY_HOPS: 'invalid' }, () => {
    assert.equal(resolveTrustProxySetting(), false);
  });

  assert.equal(normalizeClientIp('::ffff:198.51.100.7'), '198.51.100.7');
  assert.equal(normalizeClientIp('2001:DB8::1%eth0'), '2001:db8::1');
  assert.equal(normalizeClientIp(''), 'unknown');
});

test('Requests below limit succeed, exceeding returns 429 + Retry-After, and window expiry resets cleanly', async () => {
  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  rateLimitStore.resetForTests();
  rateLimitStore.setQueryExecutorForTests(pgSim.executor);
  rateLimitStore.setEnforceLimitsInTests(true);

  const srv = await startTestServer();
  try {
    await withEnvOverrides(
      { RATE_LIMIT_LOGIN_MAX: '3', RATE_LIMIT_LOGIN_WINDOW_MS: '60000' },
      async () => {
        // 3 attempts within limit (endpoint returns 401 for bad credentials, NOT 429)
        for (let i = 1; i <= 3; i += 1) {
          const res = await fetch(`${srv.baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'nobody@example.com', password: 'WrongPassword!1' }),
          });
          assert.notEqual(res.status, 429, `Attempt ${i} should not be rate-limited`);
          assert.equal(res.headers.get('x-ratelimit-limit'), '3');
          assert.equal(res.headers.get('x-ratelimit-remaining'), String(3 - i));
        }

        // 4th attempt must be blocked with HTTP 429 + positive integer Retry-After
        const blocked = await fetch(`${srv.baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'nobody@example.com', password: 'WrongPassword!1' }),
        });
        assert.equal(blocked.status, 429);
        const retryAfter = Number(blocked.headers.get('retry-after'));
        assert.ok(Number.isInteger(retryAfter) && retryAfter > 0 && retryAfter <= 60);
        const body = (await blocked.json()) as { success: boolean; error: { code: string } };
        assert.equal(body.success, false);
        assert.equal(body.error.code, 'RATE_LIMIT_EXCEEDED');

        // Advance PostgreSQL server clock past the 60s window
        pgSim.advanceServerClockMs(60_001);

        // Next attempt must succeed again (not 429) with reset counter
        const afterReset = await fetch(`${srv.baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'nobody@example.com', password: 'WrongPassword!1' }),
        });
        assert.notEqual(afterReset.status, 429);
        assert.equal(afterReset.headers.get('x-ratelimit-remaining'), '2');
      }
    );
  } finally {
    await srv.close();
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.resetForTests();
  }
});

test('Concurrent parallel burst cannot bypass limits through race conditions', async () => {
  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  rateLimitStore.resetForTests();
  rateLimitStore.setQueryExecutorForTests(pgSim.executor);
  rateLimitStore.setEnforceLimitsInTests(true);

  try {
    const burstSize = 25;
    const maxAllowed = 5;

    const results = await Promise.all(
      Array.from({ length: burstSize }, () =>
        rateLimitStore.consume({
          scope: 'test:burst',
          subjectKey: 'ip:concurrent_client',
          windowMs: 60_000,
          maxRequests: maxAllowed,
          failureMode: 'fail-closed',
          enforceInTests: true,
        })
      )
    );

    const allowedCount = results.filter((r) => r.allowed).length;
    const blockedCount = results.filter((r) => !r.allowed).length;
    assert.equal(allowedCount, maxAllowed, 'Exact limit of concurrent requests must be allowed');
    assert.equal(blockedCount, burstSize - maxAllowed, 'Remaining concurrent requests must be blocked');
    assert.equal(pgSim.rows.get('test:burst:ip:concurrent_client')?.hit_count, burstSize);
  } finally {
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.resetForTests();
  }
});

test('Multiple independent Express application instances share persistent rate-limit state', async () => {
  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  rateLimitStore.resetForTests();
  rateLimitStore.setQueryExecutorForTests(pgSim.executor);
  rateLimitStore.setEnforceLimitsInTests(true);

  const instanceA = await startTestServer();
  const instanceB = await startTestServer();
  try {
    await withEnvOverrides(
      { RATE_LIMIT_LOGIN_MAX: '4', RATE_LIMIT_LOGIN_WINDOW_MS: '60000' },
      async () => {
        // 2 hits on Instance A
        for (let i = 0; i < 2; i += 1) {
          const r = await fetch(`${instanceA.baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'multi@example.com', password: 'WrongPassword!1' }),
          });
          assert.notEqual(r.status, 429);
        }

        // 2 hits on Instance B (reaches combined limit of 4)
        for (let i = 0; i < 2; i += 1) {
          const r = await fetch(`${instanceB.baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'multi@example.com', password: 'WrongPassword!1' }),
          });
          assert.notEqual(r.status, 429);
        }

        // 5th hit on Instance A AND 6th hit on Instance B must BOTH be blocked with 429
        const blockedA = await fetch(`${instanceA.baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'multi@example.com', password: 'WrongPassword!1' }),
        });
        assert.equal(blockedA.status, 429);

        const blockedB = await fetch(`${instanceB.baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'multi@example.com', password: 'WrongPassword!1' }),
        });
        assert.equal(blockedB.status, 429);
      }
    );
  } finally {
    await instanceA.close();
    await instanceB.close();
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.resetForTests();
  }
});

test('Spoofed X-Forwarded-For headers cannot bypass limits and zero raw IPs or emails are stored', async () => {
  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  rateLimitStore.resetForTests();
  rateLimitStore.setQueryExecutorForTests(pgSim.executor);
  rateLimitStore.setEnforceLimitsInTests(true);

  // Case 1: Direct mode (TRUST_PROXY_HOPS=0) ignores arbitrary X-Forwarded-For headers
  await withEnvOverrides(
    {
      TRUST_PROXY_HOPS: '0',
      RATE_LIMIT_LOGIN_MAX: '2',
      RATE_LIMIT_LOGIN_WINDOW_MS: '60000',
    },
    async () => {
      const directSrv = await startTestServer();
      try {
        for (let i = 1; i <= 2; i += 1) {
          const res = await fetch(`${directSrv.baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Forwarded-For': `198.51.100.${i}`,
            },
            body: JSON.stringify({ email: 'spoof@example.com', password: 'WrongPassword!1' }),
          });
          assert.notEqual(res.status, 429);
        }

        const blocked = await fetch(`${directSrv.baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '203.0.113.250',
          },
          body: JSON.stringify({ email: 'spoof@example.com', password: 'WrongPassword!1' }),
        });
        assert.equal(blocked.status, 429, 'Rotating X-Forwarded-For must not bypass direct-mode rate limit');
      } finally {
        await directSrv.close();
      }
    }
  );

  // Case 2: Single trusted reverse proxy (TRUST_PROXY_HOPS=1) ignores attacker-prepended leftmost XFF entries
  pgSim.rows.clear();
  await withEnvOverrides(
    {
      TRUST_PROXY_HOPS: '1',
      RATE_LIMIT_LOGIN_MAX: '2',
      RATE_LIMIT_LOGIN_WINDOW_MS: '60000',
      RATE_LIMIT_WAITLIST_MAX: '2',
    },
    async () => {
      const proxySrv = await startTestServer();
      try {
        const realClientIp = '203.0.113.42';
        for (let i = 1; i <= 2; i += 1) {
          const res = await fetch(`${proxySrv.baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              // Attacker prepends a fresh fake leftmost IP, proxy appends realClientIp
              'X-Forwarded-For': `10.20.30.${i}, ${realClientIp}`,
            },
            body: JSON.stringify({ email: 'spoof2@example.com', password: 'WrongPassword!1' }),
          });
          assert.notEqual(res.status, 429);
        }

        // 3rd attempt with yet another spoofed leftmost IP must STILL hit 429
        const blocked = await fetch(`${proxySrv.baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': `172.16.99.99, ${realClientIp}`,
          },
          body: JSON.stringify({ email: 'spoof2@example.com', password: 'WrongPassword!1' }),
        });
        assert.equal(blocked.status, 429, 'Attacker-prepended X-Forwarded-For IP must not bypass 1-hop proxy limit');

        // A genuinely distinct proxy-verified client IP gets its own bucket
        const distinctClient = await fetch(`${proxySrv.baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '198.51.100.88',
          },
          body: JSON.stringify({ email: 'other@example.com', password: 'WrongPassword!1' }),
        });
        assert.notEqual(distinctClient.status, 429);

        // Also trigger waitlist email + IP buckets and verify ZERO raw IP or email is persisted
        const secretEmail = 'privacy.audit.target@example.com';
        await fetch(`${proxySrv.baseUrl}/api/waitlist`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '198.51.100.77',
          },
          body: JSON.stringify({
            firstName: 'Ada',
            lastName: 'Okafor',
            email: secretEmail,
            primaryInterest: 'savings',
            consentAccepted: true,
          }),
        });

        const storedKeys = Array.from(pgSim.rows.keys());
        assert.ok(storedKeys.length >= 3);
        for (const key of storedKeys) {
          assert.ok(!key.includes('127.0.0.1'), `Raw loopback IP leaked in bucket key: ${key}`);
          assert.ok(!key.includes(realClientIp), `Raw client IP leaked in bucket key: ${key}`);
          assert.ok(!key.includes('198.51.100.77'), `Raw waitlist IP leaked in bucket key: ${key}`);
          assert.ok(!key.includes(secretEmail), `Raw email leaked in bucket key: ${key}`);
        }
      } finally {
        await proxySrv.close();
      }
    }
  );

  rateLimitStore.setEnforceLimitsInTests(false);
  rateLimitStore.setQueryExecutorForTests(null);
  rateLimitStore.resetForTests();
});

test('Database failure fails closed (503, zero error leakage) on security routes and fails open on public waitlist', async () => {
  const secretLeakMsg = 'password authentication failed for user "neondb_owner" at pg-secret.neon.tech:5432';
  const failingExecutor: RateLimitQueryExecutor = async () => {
    throw new Error(secretLeakMsg);
  };

  rateLimitStore.resetForTests();
  rateLimitStore.setQueryExecutorForTests(failingExecutor);
  rateLimitStore.setEnforceLimitsInTests(true);

  const srv = await startTestServer();
  try {
    // 1. Login fails closed with 503 and zero DB leakage
    const loginRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.com', password: 'Password!123' }),
    });
    assert.equal(loginRes.status, 503);
    const loginText = await loginRes.text();
    assert.ok(!loginText.includes('neondb_owner'));
    assert.ok(!loginText.includes('pg-secret'));
    assert.match(loginText, /RATE_LIMIT_BACKEND_UNAVAILABLE/);

    // 2. Admin auth verify fails closed with 503
    const adminRes = await fetch(`${srv.baseUrl}/api/admin/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminKey: 'wrong-key' }),
    });
    assert.equal(adminRes.status, 503);
    const adminText = await adminRes.text();
    assert.ok(!adminText.includes('neondb_owner'));

    // 3. WebAuthn authentication options fails closed with 503
    const webauthnRes = await fetch(`${srv.baseUrl}/api/auth/webauthn/login/options`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.com' }),
    });
    assert.equal(webauthnRes.status, 503);

    // 4. Documented low-risk public waitlist route fails open cleanly (proceeds to 422 validation, not 503)
    const waitlistRes = await fetch(`${srv.baseUrl}/api/waitlist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'invalid-email' }),
    });
    assert.equal(waitlistRes.status, 422);
  } finally {
    await srv.close();
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.resetForTests();
  }
});

test('All four admin auth verification routes and WebAuthn registration endpoints enforce distributed rate limits', async () => {
  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  rateLimitStore.resetForTests();
  rateLimitStore.setQueryExecutorForTests(pgSim.executor);
  rateLimitStore.setEnforceLimitsInTests(true);

  const srv = await startTestServer();
  try {
    // 1. All 4 admin /auth/verify routes share the distributed admin:auth-verify scope
    await withEnvOverrides(
      {
        ADMIN_API_KEY: 'test-admin-key-secret-value',
        ENABLE_ADMIN_API_KEY_BREAK_GLASS: 'true',
        RATE_LIMIT_ADMIN_VERIFY_MAX: '4',
        RATE_LIMIT_ADMIN_VERIFY_WINDOW_MS: '60000',
      },
      async () => {
        const adminVerifyPaths = [
          '/api/admin/auth/verify',
          '/api/admin/kyc/auth/verify',
          '/api/admin/ledger/auth/verify',
          '/api/admin/loans/auth/verify',
        ];

        // 1 attempt against each of the 4 routes consumes all 4 tokens
        for (const path of adminVerifyPaths) {
          const res = await fetch(`${srv.baseUrl}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ adminKey: 'bad-guess' }),
          });
          assert.equal(res.status, 401, `${path} should reject wrong key before hitting limit`);
        }

        // Subsequent attempts against ALL 4 routes must return 429 + Retry-After
        for (const path of adminVerifyPaths) {
          const blocked = await fetch(`${srv.baseUrl}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ adminKey: 'bad-guess' }),
          });
          assert.equal(blocked.status, 429, `${path} must return 429 once limit is exceeded`);
          assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
        }
      }
    );

    // 2. WebAuthn registration endpoints enforce per-user distributed rate limit
    await withEnvOverrides(
      {
        RATE_LIMIT_REGISTER_MAX: '10',
        RATE_LIMIT_WEBAUTHN_REGISTER_MAX: '2',
        RATE_LIMIT_WEBAUTHN_REGISTER_WINDOW_MS: '60000',
      },
      async () => {
        const regRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            firstName: 'Kemi',
            lastName: 'Balogun',
            email: `kemi.rl.${Date.now()}@example.com`,
            phone: '+2348091112233',
            password: 'StrongPassword!2026',
            confirmPassword: 'StrongPassword!2026',
            termsAccepted: true,
          }),
        });
        assert.equal(regRes.status, 201);
        const regData = (await regRes.json()) as { data: { session: { sessionId: string } } };
        const token = regData.data.session.sessionId;

        const opt1 = await fetch(`${srv.baseUrl}/api/auth/webauthn/register/options`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ attachment: 'platform' }),
        });
        assert.equal(opt1.status, 200);

        const opt2 = await fetch(`${srv.baseUrl}/api/auth/webauthn/register/options`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ attachment: 'platform' }),
        });
        assert.equal(opt2.status, 200);

        // 3rd call (to either /register/options or /register/verify) must be throttled with 429
        const blockedVerify = await fetch(`${srv.baseUrl}/api/auth/webauthn/register/verify`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ challengeId: 'fake', response: { id: 'fake' } }),
        });
        assert.equal(blockedVerify.status, 429);
        assert.ok(Number(blockedVerify.headers.get('retry-after')) >= 1);
      }
    );
  } finally {
    await srv.close();
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.resetForTests();
  }
});

test('Expired bucket cleanup removes stale records while preserving active buckets', async () => {
  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  rateLimitStore.resetForTests();
  rateLimitStore.setQueryExecutorForTests(pgSim.executor);
  rateLimitStore.setEnforceLimitsInTests(true);

  try {
    // Create 2 short-lived buckets (10s window) and 1 long-lived bucket (5m window)
    await rateLimitStore.consume({
      scope: 'cleanup:short',
      subjectKey: 'ip:old_1',
      windowMs: 10_000,
      maxRequests: 5,
    });
    await rateLimitStore.consume({
      scope: 'cleanup:short',
      subjectKey: 'ip:old_2',
      windowMs: 10_000,
      maxRequests: 5,
    });
    await rateLimitStore.consume({
      scope: 'cleanup:long',
      subjectKey: 'ip:active_1',
      windowMs: 300_000,
      maxRequests: 5,
    });

    assert.equal(pgSim.rows.size, 3);

    // Advance clock 30s so short buckets expire while long bucket remains active
    pgSim.advanceServerClockMs(30_000);

    const deletedCount = await rateLimitStore.pruneExpiredBuckets(0, 100);
    assert.equal(deletedCount, 2);
    assert.equal(pgSim.rows.size, 1);
    assert.ok(pgSim.rows.has('cleanup:long:ip:active_1'));
  } finally {
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.resetForTests();
  }
});

test('Independently instantiated limiter stores enforce shared limits across instances and concurrent bursts', async () => {
  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  const storeA = new DistributedRateLimitStore();
  const storeB = new DistributedRateLimitStore();
  storeA.setQueryExecutorForTests(pgSim.executor);
  storeB.setQueryExecutorForTests(pgSim.executor);
  storeA.setEnforceLimitsInTests(true);
  storeB.setEnforceLimitsInTests(true);

  const buildMiniServer = async (store: DistributedRateLimitStore) => {
    const app = express();
    app.post(
      '/check',
      createDistributedRateLimiter({
        scope: 'multi:independent',
        windowMs: 60_000,
        maxRequests: 6,
        store,
        enforceInTests: true,
      }),
      (_req, res) => res.status(200).json({ ok: true })
    );
    app.use(errorHandler);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    return {
      baseUrl: `http://127.0.0.1:${port}`,
      close: () => new Promise<void>((resolve) => server.close(() => resolve())),
    };
  };

  const srvA = await buildMiniServer(storeA);
  const srvB = await buildMiniServer(storeB);
  try {
    // Send 16 concurrent requests split evenly across two completely independent store instances
    const responses = await Promise.all([
      ...Array.from({ length: 8 }, () => fetch(`${srvA.baseUrl}/check`, { method: 'POST' })),
      ...Array.from({ length: 8 }, () => fetch(`${srvB.baseUrl}/check`, { method: 'POST' })),
    ]);

    const okCount = responses.filter((r) => r.status === 200).length;
    const limitedCount = responses.filter((r) => r.status === 429).length;
    assert.equal(okCount, 6, 'Combined concurrent requests across independent instances must allow exactly 6');
    assert.equal(limitedCount, 10, 'Remaining concurrent requests across both instances must receive 429');

    // Immediate retries on either instance cannot bypass or reset the active window
    const retryA = await fetch(`${srvA.baseUrl}/check`, { method: 'POST' });
    const retryB = await fetch(`${srvB.baseUrl}/check`, { method: 'POST' });
    assert.equal(retryA.status, 429);
    assert.equal(retryB.status, 429);
    assert.equal(storeA.getInMemoryBucketKeysForTests().length, 0);
    assert.equal(storeB.getInMemoryBucketKeysForTests().length, 0);
  } finally {
    await srvA.close();
    await srvB.close();
  }
});

test('Production never silently falls back to process-local Maps when database is unconfigured', async () => {
  const prodStore = new DistributedRateLimitStore();

  for (const envCase of [
    { NODE_ENV: 'production', VERCEL_ENV: undefined },
    { NODE_ENV: 'development', VERCEL_ENV: 'production' },
    { NODE_ENV: '', VERCEL_ENV: undefined },
  ]) {
    await withEnvOverrides(
      {
        ...envCase,
        DATABASE_URL: undefined,
        POSTGRES_URL: undefined,
        TEST_USE_DATABASE: undefined,
      },
      async () => {
        // Security-sensitive fail-closed scope must throw 503 RATE_LIMIT_BACKEND_UNAVAILABLE
        await assert.rejects(
          () =>
            prodStore.consume({
              scope: 'auth:login',
              subjectKey: 'ip:prod_client',
              windowMs: 60_000,
              maxRequests: 5,
              failureMode: 'fail-closed',
            }),
          (err: unknown) => {
            assert.ok(err instanceof Error);
            assert.equal((err as { statusCode?: number }).statusCode, 503);
            assert.equal((err as { code?: string }).code, 'RATE_LIMIT_BACKEND_UNAVAILABLE');
            return true;
          }
        );

        // Low-risk public fail-open scope must return degraded without populating in-memory Map
        const degraded = await prodStore.consume({
          scope: 'public:waitlist',
          subjectKey: 'ip:prod_client',
          windowMs: 60_000,
          maxRequests: 5,
          failureMode: 'fail-open',
        });
        assert.equal(degraded.allowed, true);
        assert.equal(degraded.degraded, true);

        // Cleanup must also fail closed rather than touching in-memory Maps outside dev/test
        await assert.rejects(
          () => prodStore.pruneExpiredBuckets(),
          (err: unknown) => {
            assert.ok(err instanceof Error);
            assert.equal((err as { statusCode?: number }).statusCode, 503);
            return true;
          }
        );
      }
    );
  }

  // Switch back to test mode to inspect internal Map and confirm zero in-memory buckets were created
  assert.equal(prodStore.getInMemoryBucketKeysForTests().length, 0);
});

test('Authenticated users and distinct endpoint scopes are isolated and client identity headers are ignored', async () => {
  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  rateLimitStore.resetForTests();
  rateLimitStore.setQueryExecutorForTests(pgSim.executor);
  rateLimitStore.setEnforceLimitsInTests(true);

  const srv = await startTestServer();
  try {
    await withEnvOverrides(
      {
        RATE_LIMIT_REGISTER_MAX: '10',
        RATE_LIMIT_RECOVERY_MAX: '2',
        RATE_LIMIT_RECOVERY_WINDOW_MS: '60000',
        RATE_LIMIT_LOGIN_MAX: '2',
        RATE_LIMIT_LOGIN_WINDOW_MS: '60000',
      },
      async () => {
        const registerUser = async (suffix: string) => {
          const res = await fetch(`${srv.baseUrl}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              firstName: 'User',
              lastName: suffix,
              email: `iso.${suffix}.${Date.now()}@example.com`,
              phone: `+234809${Math.floor(1000000 + Math.random() * 8999999)}`,
              password: 'StrongPassword!2026',
              confirmPassword: 'StrongPassword!2026',
              termsAccepted: true,
            }),
          });
          assert.equal(res.status, 201);
          const json = (await res.json()) as {
            data: { user: { id: string }; session: { sessionId: string } };
          };
          return { userId: json.data.user.id, token: json.data.session.sessionId };
        };

        const userA = await registerUser('Alpha');
        const userB = await registerUser('Beta');

        // User A exhausts resend-verification limit (2 requests), even while trying to spoof X-User-Id
        for (let i = 0; i < 2; i += 1) {
          const r = await fetch(`${srv.baseUrl}/api/auth/resend-verification`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${userA.token}`,
              'X-User-Id': userB.userId,
            },
          });
          assert.notEqual(r.status, 429);
        }

        const blockedA = await fetch(`${srv.baseUrl}/api/auth/resend-verification`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${userA.token}`,
            'X-User-Id': userB.userId,
          },
        });
        assert.equal(blockedA.status, 429, 'Spoofed X-User-Id header must not bypass User A limit');

        // User B on the exact same IP still has their own untouched authenticated bucket
        const allowedB = await fetch(`${srv.baseUrl}/api/auth/resend-verification`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${userB.token}`,
          },
        });
        assert.notEqual(allowedB.status, 429, 'User B must not be affected by User A on same IP');
        assert.ok(pgSim.rows.has(`auth:resend-verification:user:${userA.userId}`));
        assert.ok(pgSim.rows.has(`auth:resend-verification:user:${userB.userId}`));

        // Exhausting auth:login does NOT block auth:recovery on the same IP
        for (let i = 0; i < 2; i += 1) {
          await fetch(`${srv.baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'scope@example.com', password: 'WrongPassword!1' }),
          });
        }
        const blockedLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'scope@example.com', password: 'WrongPassword!1' }),
        });
        assert.equal(blockedLogin.status, 429);

        const allowedRecovery = await fetch(`${srv.baseUrl}/api/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'scope@example.com' }),
        });
        assert.notEqual(allowedRecovery.status, 429, 'Different endpoint scope must remain isolated');
      }
    );
  } finally {
    await srv.close();
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.resetForTests();
  }
});

test('RateLimitStore routes all PostgreSQL queries through schema-aware query() helper (cold-start safe)', () => {
  const source = fs.readFileSync(
    path.resolve(process.cwd(), 'server/services/rateLimitStore.ts'),
    'utf8'
  );
  assert.equal(/\bgetPool\b/.test(source), false, 'rateLimitStore must never bypass ensureSchemaReady()');
  assert.match(source, /import\s*\{[^}]*\bquery\b[^}]*\}\s*from\s*'\.\.\/db\/pool'/);
});

test('P0-B1: Customer financial mutation routes enforce separate user-scoped PostgreSQL rate limits', async () => {
  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  rateLimitStore.resetForTests();
  rateLimitStore.setQueryExecutorForTests(pgSim.executor);
  rateLimitStore.setEnforceLimitsInTests(true);

  const srv = await startTestServer();
  try {
    await withEnvOverrides(
      {
        RATE_LIMIT_REGISTER_MAX: '20',
        RATE_LIMIT_BILLS_PAY_MAX: '2',
        RATE_LIMIT_LOANS_APPLY_MAX: '2',
        RATE_LIMIT_LOANS_REPAY_MAX: '2',
        RATE_LIMIT_SAVINGS_CREATE_MAX: '2',
        RATE_LIMIT_SAVINGS_DEPOSIT_MAX: '2',
        RATE_LIMIT_SAVINGS_WITHDRAW_MAX: '2',
        RATE_LIMIT_SAVINGS_CLOSE_MAX: '2',
        RATE_LIMIT_INVESTMENTS_SUBSCRIBE_MAX: '2',
        RATE_LIMIT_INVESTMENTS_REDEEM_MAX: '2',
        RATE_LIMIT_FUNDING_INIT_MAX: '2',
        RATE_LIMIT_WALLET_PROVISION_MAX: '2',
      },
      async () => {
        const registerCustomer = async (tag: string) => {
          const res = await fetch(`${srv.baseUrl}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              firstName: 'Fin',
              lastName: tag,
              email: `p0b1.cust.${tag}.${Date.now()}@example.com`,
              phone: `+234809${Math.floor(1000000 + Math.random() * 8999999)}`,
              password: 'StrongPassword!2026',
              confirmPassword: 'StrongPassword!2026',
              termsAccepted: true,
            }),
          });
          assert.equal(res.status, 201);
          const json = (await res.json()) as {
            data: { user: { id: string }; session: { sessionId: string } };
          };
          return { userId: json.data.user.id, token: json.data.session.sessionId };
        };

        const userA = await registerCustomer('Alpha');
        const userB = await registerCustomer('Beta');

        const financialRoutes: Array<{
          path: string;
          scope: string;
          expectedErrorCode: string;
          body: Record<string, unknown>;
        }> = [
          { path: '/api/bills/pay', scope: 'bills:pay', expectedErrorCode: 'BILL_RATE_LIMITED', body: {} },
          { path: '/api/loans/apply', scope: 'loans:apply', expectedErrorCode: 'LOAN_RATE_LIMITED', body: {} },
          {
            path: '/api/loans/loan_nonexistent/repay',
            scope: 'loans:repay',
            expectedErrorCode: 'LOAN_RATE_LIMITED',
            body: { amountKobo: 1000 },
          },
          {
            path: '/api/savings/vaults',
            scope: 'savings:vault-create',
            expectedErrorCode: 'SAVINGS_RATE_LIMITED',
            body: {},
          },
          {
            path: '/api/savings/vaults/vault_nonexistent/deposit',
            scope: 'savings:deposit',
            expectedErrorCode: 'SAVINGS_RATE_LIMITED',
            body: { amountKobo: 1000 },
          },
          {
            path: '/api/savings/vaults/vault_nonexistent/withdraw',
            scope: 'savings:withdraw',
            expectedErrorCode: 'SAVINGS_RATE_LIMITED',
            body: { amountKobo: 1000 },
          },
          {
            path: '/api/savings/vaults/vault_nonexistent/close',
            scope: 'savings:vault-close',
            expectedErrorCode: 'SAVINGS_RATE_LIMITED',
            body: {},
          },
          {
            path: '/api/investments/subscribe',
            scope: 'investments:subscribe',
            expectedErrorCode: 'INVESTMENT_RATE_LIMITED',
            body: {},
          },
          {
            path: '/api/investments/positions/pos_nonexistent/redeem',
            scope: 'investments:redeem',
            expectedErrorCode: 'INVESTMENT_RATE_LIMITED',
            body: {},
          },
          {
            path: '/api/payments/funding/initialize',
            scope: 'payments:funding-init',
            expectedErrorCode: 'FUNDING_RATE_LIMITED',
            body: { amountKobo: 1000 },
          },
          {
            path: '/api/wallet/provision',
            scope: 'wallet:provision',
            expectedErrorCode: 'WALLET_RATE_LIMITED',
            body: {},
          },
        ];

        for (const route of financialRoutes) {
          // 2 requests for User A stay within limit (may return 4xx/503 from domain logic, NEVER 429)
          for (let i = 1; i <= 2; i += 1) {
            const res = await fetch(`${srv.baseUrl}${route.path}`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${userA.token}`,
              },
              body: JSON.stringify(route.body),
            });
            assert.notEqual(res.status, 429, `${route.path} attempt ${i} must not return 429`);
            assert.equal(res.headers.get('x-ratelimit-limit'), '2');
          }

          // 3rd request for User A MUST be blocked with HTTP 429 + Retry-After + expected error code
          const blockedA = await fetch(`${srv.baseUrl}${route.path}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${userA.token}`,
            },
            body: JSON.stringify(route.body),
          });
          assert.equal(blockedA.status, 429, `${route.path} 3rd request must return 429`);
          assert.ok(Number(blockedA.headers.get('retry-after')) >= 1);
          const blockedJson = (await blockedA.json()) as { error: { code: string } };
          assert.equal(blockedJson.error.code, route.expectedErrorCode);
          assert.ok(
            pgSim.rows.has(`${route.scope}:user:${userA.userId}`),
            `Expected bucket key ${route.scope}:user:${userA.userId}`
          );

          // User B on the exact same IP remains completely unaffected (per-user isolation)
          const allowedB = await fetch(`${srv.baseUrl}${route.path}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${userB.token}`,
            },
            body: JSON.stringify(route.body),
          });
          assert.notEqual(
            allowedB.status,
            429,
            `${route.path} must isolate User B from User A on same IP`
          );
          assert.ok(pgSim.rows.has(`${route.scope}:user:${userB.userId}`));
        }

        // Verify newly covered customer financial routes fail closed (503) on PostgreSQL outage
        const failingExecutor: RateLimitQueryExecutor = async () => {
          throw new Error('simulated postgres connection drop');
        };
        rateLimitStore.setQueryExecutorForTests(failingExecutor);

        for (const failPath of [
          '/api/bills/pay',
          '/api/loans/apply',
          '/api/savings/vaults/vault_nonexistent/deposit',
        ]) {
          const failRes = await fetch(`${srv.baseUrl}${failPath}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${userB.token}`,
            },
            body: JSON.stringify({ amountKobo: 1000 }),
          });
          assert.equal(failRes.status, 503, `${failPath} must fail closed with 503 on DB outage`);
          const failJson = (await failRes.json()) as { error: { code: string } };
          assert.equal(failJson.error.code, 'RATE_LIMIT_BACKEND_UNAVAILABLE');
        }
      }
    );
  } finally {
    await srv.close();
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.resetForTests();
  }
});

test('P0-B1: Admin ledger and admin loan mutation routes enforce separate scopes and fail closed on DB outage', async () => {
  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  rateLimitStore.resetForTests();
  rateLimitStore.setQueryExecutorForTests(pgSim.executor);
  rateLimitStore.setEnforceLimitsInTests(true);

  const srv = await startTestServer();
  try {
    const adminKey = 'p0b1-admin-test-key-secret';
    await withEnvOverrides(
      {
        ADMIN_API_KEY: adminKey,
        ENABLE_ADMIN_API_KEY_BREAK_GLASS: 'true',
        RATE_LIMIT_ADMIN_LEDGER_SETTLEMENT_MAX: '2',
        RATE_LIMIT_ADMIN_LEDGER_REVERSE_MAX: '2',
        RATE_LIMIT_ADMIN_LEDGER_STATUS_MAX: '2',
        RATE_LIMIT_ADMIN_LEDGER_PAYOUT_MAX: '2',
        RATE_LIMIT_ADMIN_LEDGER_REFUND_MAX: '2',
        RATE_LIMIT_ADMIN_LEDGER_YIELD_MAX: '2',
        RATE_LIMIT_ADMIN_LOANS_APPROVE_MAX: '2',
        RATE_LIMIT_ADMIN_LOANS_REJECT_MAX: '2',
      },
      async () => {
        const adminRoutes: Array<{
          method: 'POST' | 'PATCH';
          path: string;
          scope: string;
          expectedErrorCode: string;
          body: Record<string, unknown>;
        }> = [
          {
            method: 'POST',
            path: '/api/admin/ledger/settlement/credit',
            scope: 'admin:ledger-settlement-credit',
            expectedErrorCode: 'ADMIN_LEDGER_RATE_LIMITED',
            body: {},
          },
          {
            method: 'POST',
            path: '/api/admin/ledger/settlement/debit',
            scope: 'admin:ledger-settlement-debit',
            expectedErrorCode: 'ADMIN_LEDGER_RATE_LIMITED',
            body: {},
          },
          {
            method: 'POST',
            path: '/api/admin/ledger/transactions/tx_missing/reverse',
            scope: 'admin:ledger-reverse',
            expectedErrorCode: 'ADMIN_LEDGER_RATE_LIMITED',
            body: { reason: 'Audit reversal test' },
          },
          {
            method: 'PATCH',
            path: '/api/admin/ledger/accounts/acc_missing/status',
            scope: 'admin:ledger-account-status',
            expectedErrorCode: 'ADMIN_LEDGER_RATE_LIMITED',
            body: { status: 'FROZEN', reason: 'Audit hold test' },
          },
          {
            method: 'POST',
            path: '/api/admin/ledger/payouts/pay_missing/settle',
            scope: 'admin:ledger-payout-settle',
            expectedErrorCode: 'ADMIN_LEDGER_RATE_LIMITED',
            body: { externalReference: 'NIP-TEST-0001' },
          },
          {
            method: 'POST',
            path: '/api/admin/ledger/payouts/pay_missing/reject',
            scope: 'admin:ledger-payout-reject',
            expectedErrorCode: 'ADMIN_LEDGER_RATE_LIMITED',
            body: { reason: 'Invalid bank details' },
          },
          {
            method: 'POST',
            path: '/api/admin/ledger/bills/bill_missing/refund',
            scope: 'admin:ledger-bill-refund',
            expectedErrorCode: 'ADMIN_LEDGER_RATE_LIMITED',
            body: { reason: 'Failed fulfillment refund' },
          },
          {
            method: 'POST',
            path: '/api/admin/ledger/investments/pos_missing/distribute-yield',
            scope: 'admin:ledger-yield-distribute',
            expectedErrorCode: 'ADMIN_LEDGER_RATE_LIMITED',
            body: { amountKobo: 1000 },
          },
          {
            method: 'POST',
            path: '/api/admin/loans/loan_missing/approve',
            scope: 'admin:loans-approve',
            expectedErrorCode: 'ADMIN_LOAN_RATE_LIMITED',
            body: {},
          },
          {
            method: 'POST',
            path: '/api/admin/loans/loan_missing/reject',
            scope: 'admin:loans-reject',
            expectedErrorCode: 'ADMIN_LOAN_RATE_LIMITED',
            body: { reason: 'Incomplete underwriting file' },
          },
        ];

        for (const route of adminRoutes) {
          for (let i = 1; i <= 2; i += 1) {
            const res = await fetch(`${srv.baseUrl}${route.path}`, {
              method: route.method,
              headers: {
                'Content-Type': 'application/json',
                'X-Admin-Key': adminKey,
              },
              body: JSON.stringify(route.body),
            });
            assert.notEqual(res.status, 429, `${route.path} attempt ${i} must not return 429`);
            assert.equal(res.headers.get('x-ratelimit-limit'), '2');
          }

          const blocked = await fetch(`${srv.baseUrl}${route.path}`, {
            method: route.method,
            headers: {
              'Content-Type': 'application/json',
              'X-Admin-Key': adminKey,
            },
            body: JSON.stringify(route.body),
          });
          assert.equal(blocked.status, 429, `${route.path} 3rd request must return 429`);
          assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
          const blockedJson = (await blocked.json()) as { error: { code: string } };
          assert.equal(blockedJson.error.code, route.expectedErrorCode);
          assert.ok(
            Array.from(pgSim.rows.keys()).some((k) => k.startsWith(`${route.scope}:ip:`)),
            `Expected hashed-IP bucket under scope ${route.scope}`
          );
        }

        // Verify fail-closed 503 when PostgreSQL fails on both admin and customer financial routes
        const failingExecutor: RateLimitQueryExecutor = async () => {
          throw new Error('simulated postgres connection drop');
        };
        rateLimitStore.setQueryExecutorForTests(failingExecutor);

        const failAdminCredit = await fetch(`${srv.baseUrl}/api/admin/ledger/settlement/credit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Admin-Key': adminKey,
          },
          body: JSON.stringify({}),
        });
        assert.equal(failAdminCredit.status, 503);
        const failAdminJson = (await failAdminCredit.json()) as { error: { code: string } };
        assert.equal(failAdminJson.error.code, 'RATE_LIMIT_BACKEND_UNAVAILABLE');

        const failAdminLoan = await fetch(`${srv.baseUrl}/api/admin/loans/loan_missing/approve`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Admin-Key': adminKey,
          },
          body: JSON.stringify({}),
        });
        assert.equal(failAdminLoan.status, 503);
      }
    );
  } finally {
    await srv.close();
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.resetForTests();
  }
});

test('P0-B2: RBAC admin sessions use verified server-side user:<id> buckets isolated from shared NAT and spoofed headers', async () => {
  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  rateLimitStore.resetForTests();
  rateLimitStore.setQueryExecutorForTests(pgSim.executor);
  rateLimitStore.setEnforceLimitsInTests(true);

  const srv = await startTestServer();
  try {
    await withEnvOverrides(
      {
        RATE_LIMIT_REGISTER_MAX: '20',
        RATE_LIMIT_ADMIN_LEDGER_SETTLEMENT_MAX: '2',
        RATE_LIMIT_ADMIN_LOANS_APPROVE_MAX: '2',
      },
      async () => {
        const createFinanceAdmin = async (tag: string) => {
          const res = await fetch(`${srv.baseUrl}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              firstName: 'Finance',
              lastName: tag,
              email: `p0b2.fin.${tag}.${Date.now()}@example.com`,
              phone: `+234809${Math.floor(1000000 + Math.random() * 8999999)}`,
              password: 'StrongPassword!2026',
              confirmPassword: 'StrongPassword!2026',
              termsAccepted: true,
            }),
          });
          assert.equal(res.status, 201);
          const json = (await res.json()) as {
            data: { user: { id: string }; session: { sessionId: string } };
          };
          const user = await userStore.findById(json.data.user.id);
          assert.ok(user);
          const roles = [UserRole.CUSTOMER, UserRole.FINANCE];
          user.roles = roles;
          user.permissions = RbacService.getPermissionsForRoles(roles);
          return { userId: json.data.user.id, token: json.data.session.sessionId };
        };

        const adminA = await createFinanceAdmin('One');
        const adminB = await createFinanceAdmin('Two');

        // Admin A hits limit (2) on settlement credit even when attempting to spoof X-User-Id
        for (let i = 0; i < 2; i += 1) {
          const r = await fetch(`${srv.baseUrl}/api/admin/ledger/settlement/credit`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminA.token}`,
              'X-User-Id': adminB.userId,
            },
            body: JSON.stringify({}),
          });
          assert.notEqual(r.status, 429);
        }

        const blockedA = await fetch(`${srv.baseUrl}/api/admin/ledger/settlement/credit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminA.token}`,
            'X-User-Id': adminB.userId,
          },
          body: JSON.stringify({}),
        });
        assert.equal(blockedA.status, 429);

        // Admin B on the exact same IP (shared NAT) still has their own untouched bucket
        const allowedB = await fetch(`${srv.baseUrl}/api/admin/ledger/settlement/credit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminB.token}`,
          },
          body: JSON.stringify({}),
        });
        assert.notEqual(allowedB.status, 429);

        assert.ok(pgSim.rows.has(`admin:ledger-settlement-credit:user:${adminA.userId}`));
        assert.ok(pgSim.rows.has(`admin:ledger-settlement-credit:user:${adminB.userId}`));
      }
    );
  } finally {
    await srv.close();
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.resetForTests();
  }
});

test('P0-B2: Live PostgreSQL integration test refuses production runtimes and never inherits ambient DATABASE_URL', () => {
  const tsxBin = path.resolve(process.cwd(), 'node_modules/.bin/tsx');
  const pgTestFile = path.resolve(process.cwd(), 'server/services/rateLimitStore.pg.integration.test.ts');

  const runWithEnv = (extraEnv: Record<string, string | undefined>) => {
    const cleanEnv: NodeJS.ProcessEnv = { ...process.env };
    delete cleanEnv.NODE_TEST_CONTEXT;
    delete cleanEnv.NODE_ENV;
    delete cleanEnv.VERCEL_ENV;
    delete cleanEnv.APP_ENV;
    delete cleanEnv.DATABASE_URL;
    delete cleanEnv.POSTGRES_URL;
    delete cleanEnv.TEST_DATABASE_URL;
    delete cleanEnv.TEST_USE_DATABASE;
    delete cleanEnv.ALLOW_PG_INTEGRATION_TEST;
    delete cleanEnv.CI;
    for (const [k, v] of Object.entries(extraEnv)) {
      if (v !== undefined) cleanEnv[k] = v;
    }
    return execFileSync(tsxBin, ['--test', pgTestFile], {
      env: cleanEnv,
      encoding: 'utf8',
    });
  };

  // 1. NODE_ENV=production MUST skip even with all flags and TEST_DATABASE_URL set
  const prodOut = runWithEnv({
    NODE_ENV: 'production',
    TEST_USE_DATABASE: 'true',
    ALLOW_PG_INTEGRATION_TEST: 'true',
    TEST_DATABASE_URL: 'postgres://user:pass@127.0.0.1:5432/never_connect',
  });
  assert.match(prodOut, /# SKIP Refusing to run PostgreSQL integration test in production runtime\./);

  // 2. VERCEL_ENV=production MUST skip even if NODE_ENV is test
  const vercelProdOut = runWithEnv({
    NODE_ENV: 'test',
    VERCEL_ENV: 'production',
    TEST_USE_DATABASE: 'true',
    ALLOW_PG_INTEGRATION_TEST: 'true',
    TEST_DATABASE_URL: 'postgres://user:pass@127.0.0.1:5432/never_connect',
  });
  assert.match(vercelProdOut, /# SKIP Refusing to run PostgreSQL integration test in production runtime\./);

  // 3. Ambient DATABASE_URL without dedicated TEST_DATABASE_URL MUST skip (never silently inherited)
  const ambientOut = runWithEnv({
    NODE_ENV: 'test',
    TEST_USE_DATABASE: 'true',
    ALLOW_PG_INTEGRATION_TEST: 'true',
    DATABASE_URL: 'postgres://user:pass@127.0.0.1:5432/ambient_db',
  });
  assert.match(ambientOut, /# SKIP Live PostgreSQL integration environment not configured/);
});

test('P0-B: Cold-start rate-limit operations trigger ensureSchemaReady() before touching runtime pool and never fall back to memory', async () => {
  let migrationEndpointTouched = false;
  let runtimePoolTouched = false;

  const migrationProbe = net.createServer((socket) => {
    migrationEndpointTouched = true;
    socket.destroy();
  });
  const runtimeProbe = net.createServer((socket) => {
    runtimePoolTouched = true;
    socket.destroy();
  });

  await new Promise<void>((resolve) => migrationProbe.listen(0, '127.0.0.1', () => resolve()));
  await new Promise<void>((resolve) => runtimeProbe.listen(0, '127.0.0.1', () => resolve()));

  const migrationPort = (migrationProbe.address() as AddressInfo).port;
  const runtimePort = (runtimeProbe.address() as AddressInfo).port;

  const coldStore = new DistributedRateLimitStore();
  coldStore.setEnforceLimitsInTests(true);

  try {
    await withEnvOverrides(
      {
        TEST_USE_DATABASE: 'true',
        DATABASE_URL: `postgresql://user:pass@127.0.0.1:${runtimePort}/runtime_db?sslmode=disable`,
        DATABASE_URL_UNPOOLED: `postgresql://user:pass@127.0.0.1:${migrationPort}/migration_db?sslmode=disable`,
      },
      async () => {
        // 1. consume() on a cold start must invoke ensureSchemaReady() first and fail closed with 503
        migrationEndpointTouched = false;
        runtimePoolTouched = false;
        await closePool();

        await assert.rejects(
          () =>
            coldStore.consume({
              scope: 'auth:login',
              subjectKey: 'ip:cold_start_client',
              windowMs: 60_000,
              maxRequests: 5,
              failureMode: 'fail-closed',
              enforceInTests: true,
            }),
          (err: unknown) => {
            assert.ok(err instanceof Error);
            assert.equal((err as { statusCode?: number }).statusCode, 503);
            assert.equal((err as { code?: string }).code, 'RATE_LIMIT_BACKEND_UNAVAILABLE');
            return true;
          }
        );
        assert.equal(
          migrationEndpointTouched,
          true,
          'Cold-start consume() must trigger ensureSchemaReady() before executing SQL'
        );
        assert.equal(
          runtimePoolTouched,
          false,
          'Runtime pool must not be queried before ensureSchemaReady() succeeds'
        );
        assert.equal(
          coldStore.getInMemoryBucketKeysForTests().length,
          0,
          'Failed database consume() must never populate in-memory fallback buckets'
        );

        // 2. pruneExpiredBuckets() on a cold start must also invoke ensureSchemaReady() first
        migrationEndpointTouched = false;
        runtimePoolTouched = false;
        await closePool();

        await assert.rejects(() => coldStore.pruneExpiredBuckets(0, 100));
        assert.equal(
          migrationEndpointTouched,
          true,
          'Cold-start pruneExpiredBuckets() must trigger ensureSchemaReady() before executing SQL'
        );
        assert.equal(
          runtimePoolTouched,
          false,
          'Runtime pool must not be queried before ensureSchemaReady() succeeds during cleanup'
        );
      }
    );
  } finally {
    await closePool();
    await new Promise<void>((resolve) => migrationProbe.close(() => resolve()));
    await new Promise<void>((resolve) => runtimeProbe.close(() => resolve()));
  }
});

test('P0-B: Auth/admin outage fails closed (503, no 429 headers), public routes stay unaffected, and Node & Vercel share state', async () => {
  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  rateLimitStore.resetForTests();
  rateLimitStore.setQueryExecutorForTests(pgSim.executor);
  rateLimitStore.setEnforceLimitsInTests(true);

  const nodeSrv = await startTestServer();
  const vercelApp = createVercelApp();
  const vercelServer = http.createServer(vercelApp);
  await new Promise<void>((resolve) => vercelServer.listen(0, '127.0.0.1', resolve));
  const vercelPort = (vercelServer.address() as AddressInfo).port;
  const vercelBaseUrl = `http://127.0.0.1:${vercelPort}`;

  try {
    // 1. Node & Vercel serverless handlers share the exact same PostgreSQL rate-limit bucket & header semantics
    await withEnvOverrides(
      { RATE_LIMIT_LOGIN_MAX: '2', RATE_LIMIT_LOGIN_WINDOW_MS: '60000' },
      async () => {
        const r1 = await fetch(`${nodeSrv.baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'parity@example.com', password: 'WrongPassword!1' }),
        });
        assert.notEqual(r1.status, 429);
        assert.equal(r1.headers.get('x-ratelimit-limit'), '2');
        assert.equal(r1.headers.get('x-ratelimit-remaining'), '1');
        assert.equal(r1.headers.get('retry-after'), null);
        const resetEpochSec = Number(r1.headers.get('x-ratelimit-reset'));
        assert.ok(
          Number.isInteger(resetEpochSec) && resetEpochSec >= Math.floor(1_760_000_000_000 / 1000),
          'X-RateLimit-Reset must be a valid epoch timestamp in seconds'
        );

        const r2 = await fetch(`${vercelBaseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'parity@example.com', password: 'WrongPassword!1' }),
        });
        assert.notEqual(r2.status, 429);
        assert.equal(r2.headers.get('x-ratelimit-remaining'), '0');

        const r3 = await fetch(`${vercelBaseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'parity@example.com', password: 'WrongPassword!1' }),
        });
        assert.equal(r3.status, 429);
        assert.ok(Number(r3.headers.get('retry-after')) >= 1);
      }
    );

    // 2. Simulated DB outage: all critical auth/recovery/verification/admin-verify routes fail closed with 503
    //    and do NOT misrepresent the outage as a 429 or emit rate-limit headers
    const secretSqlError = 'FATAL: connection refused to postgres://admin:supersecret@db.internal:5432/prod';
    rateLimitStore.setQueryExecutorForTests(async () => {
      throw new Error(secretSqlError);
    });

    const criticalAuthOutagePaths: Array<{ path: string; body: Record<string, unknown> }> = [
      { path: '/api/auth/login', body: { email: 'a@example.com', password: 'Password!123' } },
      { path: '/api/auth/register', body: { email: 'a@example.com', password: 'Password!123' } },
      { path: '/api/auth/forgot-password', body: { email: 'a@example.com' } },
      { path: '/api/auth/reset-password', body: { token: 'tok', password: 'Password!123' } },
      { path: '/api/auth/verify-email', body: { token: 'tok' } },
      { path: '/api/auth/admin-bootstrap', body: { email: 'a@example.com', password: 'Password!123' } },
      { path: '/api/admin/auth/verify', body: { adminKey: 'bad' } },
    ];

    for (const target of criticalAuthOutagePaths) {
      const res = await fetch(`${nodeSrv.baseUrl}${target.path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(target.body),
      });
      assert.equal(res.status, 503, `${target.path} must return 503 during DB outage`);
      assert.equal(res.headers.get('retry-after'), null, `${target.path} 503 must not emit Retry-After`);
      assert.equal(res.headers.get('x-ratelimit-limit'), null, `${target.path} 503 must not emit X-RateLimit-Limit`);
      const text = await res.text();
      assert.match(text, /RATE_LIMIT_BACKEND_UNAVAILABLE/);
      assert.equal(text.includes('supersecret'), false, 'DB credentials must never leak');
      assert.equal(text.includes('db.internal'), false, 'DB host must never leak');
    }

    // 3. Unrelated public routes must remain unaffected during a rate-limit DB outage
    for (const publicPath of [
      '/api/health',
      '/api/system/status',
      '/api/contact/categories',
      '/api/auth/admin-bootstrap/status',
    ]) {
      const res = await fetch(`${nodeSrv.baseUrl}${publicPath}`);
      assert.equal(res.status, 200, `Unrelated public route ${publicPath} must remain 200 during rate-limit DB outage`);
    }
  } finally {
    await nodeSrv.close();
    await new Promise<void>((resolve) => vercelServer.close(() => resolve()));
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.resetForTests();
  }
});

// =====================================================================
// P0-B1: CLEANUP RELIABILITY, SERVERLESS CRON, DIAGNOSTICS & HEADERS
// =====================================================================

test('P0-B1: CONSUME_BUCKET_SQL and PRUNE_EXPIRED_BUCKETS_SQL use explicit casts, CTE, and FOR UPDATE SKIP LOCKED', async () => {
  // Explicit PostgreSQL parameter casts on consume & prune SQL
  assert.match(CONSUME_BUCKET_SQL, /\$3::double precision\s*\*\s*INTERVAL\s*'1 millisecond'/i);
  assert.match(PRUNE_EXPIRED_BUCKETS_SQL, /WITH\s+candidates\s+AS\s*\(/i);
  assert.match(
    PRUNE_EXPIRED_BUCKETS_SQL,
    /WHERE\s+reset_at\s*<=\s*NOW\(\)\s*-\s*\(\$1::double precision\s*\*\s*INTERVAL\s*'1 millisecond'\)/i
  );
  assert.match(PRUNE_EXPIRED_BUCKETS_SQL, /ORDER\s+BY\s+reset_at\s+ASC/i);
  assert.match(PRUNE_EXPIRED_BUCKETS_SQL, /LIMIT\s+\$2::integer/i);
  assert.match(PRUNE_EXPIRED_BUCKETS_SQL, /FOR\s+UPDATE\s+SKIP\s+LOCKED/i);
  assert.match(PRUNE_EXPIRED_BUCKETS_SQL, /DELETE\s+FROM\s+rate_limit_buckets/i);
  assert.match(PRUNE_EXPIRED_BUCKETS_SQL, /USING\s+candidates/i);

  // Bounded batch pruning deletes no more than the batch limit per pass and drains cleanly
  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  const store = new DistributedRateLimitStore();
  store.setQueryExecutorForTests(pgSim.executor);
  store.setEnforceLimitsInTests(true);

  for (let i = 0; i < 5; i += 1) {
    await store.consume({
      scope: 'p0b1:expired',
      subjectKey: `ip:stale_${i}`,
      windowMs: 5_000,
      maxRequests: 10,
    });
  }
  await store.consume({
    scope: 'p0b1:active',
    subjectKey: 'ip:fresh_1',
    windowMs: 300_000,
    maxRequests: 10,
  });

  // Advance server clock past expiry + grace
  pgSim.advanceServerClockMs(120_000);

  // Single bounded prune deletes at most limit=2
  const firstBatch = await store.pruneExpiredBuckets(60_000, 2);
  assert.equal(firstBatch, 2);
  assert.equal(pgSim.rows.size, 4); // 3 expired + 1 active remain

  // Batched prune with batchLimit=2, maxBatches=1 reports hasMore=true
  const partialBatched = await store.pruneExpiredBucketsBatched({
    graceMs: 60_000,
    batchLimit: 2,
    maxBatches: 1,
  });
  assert.equal(partialBatched.prunedCount, 2);
  assert.equal(partialBatched.batchesExecuted, 1);
  assert.equal(partialBatched.hasMore, true);

  // Final batched prune drains remaining 1 expired row and leaves active row intact
  const finalBatched = await store.pruneExpiredBucketsBatched({
    graceMs: 60_000,
    batchLimit: 2,
    maxBatches: 5,
  });
  assert.equal(finalBatched.prunedCount, 1);
  assert.equal(finalBatched.batchesExecuted, 1);
  assert.equal(finalBatched.hasMore, false);
  assert.equal(pgSim.rows.size, 1);
  assert.ok(pgSim.rows.has('p0b1:active:ip:fresh_1'));

  // Logical expiry still resets expired counters even if cleanup never runs
  const logicalStore = new DistributedRateLimitStore();
  const pgLogical = createSimulatedPostgresBackend(1_760_000_000_000);
  logicalStore.setQueryExecutorForTests(pgLogical.executor);
  logicalStore.setEnforceLimitsInTests(true);

  const hit1 = await logicalStore.consume({
    scope: 'p0b1:logical',
    subjectKey: 'ip:client_1',
    windowMs: 5_000,
    maxRequests: 1,
  });
  assert.equal(hit1.allowed, true);
  const hit2 = await logicalStore.consume({
    scope: 'p0b1:logical',
    subjectKey: 'ip:client_1',
    windowMs: 5_000,
    maxRequests: 1,
  });
  assert.equal(hit2.allowed, false);

  pgLogical.advanceServerClockMs(10_000);
  assert.equal(pgLogical.getStats().totalPruneQueries, 0);
  const hitAfterExpiry = await logicalStore.consume({
    scope: 'p0b1:logical',
    subjectKey: 'ip:client_1',
    windowMs: 5_000,
    maxRequests: 1,
  });
  assert.equal(hitAfterExpiry.allowed, true);
  assert.equal(hitAfterExpiry.hitCount, 1);
});

test('P0-B1: Cold-started instances never prune on first request; serverless never fires background cleanup; cleanup errors never break ordinary traffic', async () => {
  // 1. Cold-started non-serverless store must NOT issue a prune query on initial requests
  const pgSimNode = createSimulatedPostgresBackend(1_760_000_000_000);
  const nodeStore = new DistributedRateLimitStore();
  nodeStore.setQueryExecutorForTests(pgSimNode.executor);
  nodeStore.setEnforceLimitsInTests(true);

  await withEnvOverrides({ VERCEL: undefined, AWS_LAMBDA_FUNCTION_NAME: undefined }, async () => {
    for (let i = 0; i < 10; i += 1) {
      const decision = await nodeStore.consume({
        scope: 'p0b1:cold',
        subjectKey: `ip:c_${i}`,
        windowMs: 60_000,
        maxRequests: 20,
      });
      assert.equal(decision.allowed, true);
    }
    assert.equal(
      pgSimNode.getStats().totalPruneQueries,
      0,
      'Cold-started instance must not trigger pruning on initial rate-limited requests'
    );
  });

  // 2. Serverless runtime (VERCEL=1) must NEVER fire unawaited opportunistic background cleanup,
  //    even after CLEANUP_EVERY_N_HITS+ requests
  const pgSimVercel = createSimulatedPostgresBackend(1_760_000_000_000);
  const vercelStore = new DistributedRateLimitStore();
  vercelStore.setQueryExecutorForTests(pgSimVercel.executor);
  vercelStore.setEnforceLimitsInTests(true);

  await withEnvOverrides({ VERCEL: '1' }, async () => {
    for (let i = 0; i < CLEANUP_EVERY_N_HITS + 5; i += 1) {
      await vercelStore.consume({
        scope: 'p0b1:vercel',
        subjectKey: `ip:v_${i}`,
        windowMs: 60_000,
        maxRequests: 20,
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(
      pgSimVercel.getStats().totalPruneQueries,
      0,
      'Serverless instances must not fire unawaited background cleanup promises'
    );
  });

  // 3. Cleanup query failure on a warm Node instance must NEVER break ordinary request processing
  //    and must log only an allowlisted diagnostic code (never err.message / SQL)
  const failingPruneStore = new DistributedRateLimitStore();
  const baseSim = createSimulatedPostgresBackend(1_760_000_000_000);
  let pruneAttempts = 0;

  const executorWithFailingPrune: RateLimitQueryExecutor = async <T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: readonly unknown[]
  ): Promise<QueryResult<T>> => {
    if (text.trim() === PRUNE_EXPIRED_BUCKETS_SQL.trim()) {
      pruneAttempts += 1;
      const err = new Error('SECRET_SQL_STATEMENT_TIMEOUT_DETAIL_DO_NOT_LOG') as Error & {
        code?: string;
      };
      err.code = '57014';
      throw err;
    }
    return baseSim.executor<T>(text, params);
  };

  failingPruneStore.setQueryExecutorForTests(executorWithFailingPrune);
  failingPruneStore.setEnforceLimitsInTests(true);

  const warnLogs: string[] = [];
  const origWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    warnLogs.push(args.map(String).join(' '));
  };

  try {
    await withEnvOverrides({ VERCEL: undefined, AWS_LAMBDA_FUNCTION_NAME: undefined }, async () => {
      for (let i = 0; i < CLEANUP_EVERY_N_HITS; i += 1) {
        const decision = await failingPruneStore.consume({
          scope: 'p0b1:fault',
          subjectKey: `ip:u_${i}`,
          windowMs: 60_000,
          maxRequests: 20,
        });
        assert.equal(decision.allowed, true);
      }
      // Allow background rejection handler to run
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
  } finally {
    console.warn = origWarn;
  }

  assert.equal(pruneAttempts, 1, 'Warm Node instance should attempt opportunistic cleanup at hit threshold');
  assert.ok(
    warnLogs.some((line) => line.includes('errorCode=PG_57014')),
    'Opportunistic cleanup failure should log allowlisted PG_57014 code'
  );
  assert.equal(
    warnLogs.some((line) => line.includes('SECRET_SQL_STATEMENT_TIMEOUT_DETAIL_DO_NOT_LOG')),
    false,
    'Raw err.message must never be logged on cleanup failure'
  );
});

test('P0-B1: Scheduled maintenance endpoint enforces secret auth, awaits completion, handles failures safely, and matches vercel.json cron config', async () => {
  // Verify vercel.json cron configuration targets the exact internal maintenance path
  const vercelJsonPath = path.resolve(process.cwd(), 'vercel.json');
  const vercelConfig = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8')) as {
    crons?: Array<{ path: string; schedule: string }>;
  };
  assert.ok(Array.isArray(vercelConfig.crons) && vercelConfig.crons.length > 0, 'vercel.json must define crons');
  assert.ok(
    vercelConfig.crons.some(
      (c) => c.path === '/api/internal/maintenance/rate-limits/prune' && typeof c.schedule === 'string'
    ),
    'vercel.json must schedule /api/internal/maintenance/rate-limits/prune'
  );

  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  rateLimitStore.resetForTests();
  rateLimitStore.setQueryExecutorForTests(pgSim.executor);
  rateLimitStore.setEnforceLimitsInTests(true);

  const nodeSrv = await startTestServer();
  const vercelServer = http.createServer(createVercelApp());
  await new Promise<void>((resolve) => vercelServer.listen(0, '127.0.0.1', resolve));
  const vercelBaseUrl = `http://127.0.0.1:${(vercelServer.address() as AddressInfo).port}`;

  const strongCronSecret = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  const dedicatedSecret = '9f8e7d6c5b4a39281706f5e4d3c2b1a0';

  try {
    // 1. Unconfigured secret -> 503 MAINTENANCE_UNCONFIGURED (fail closed, zero prune)
    await withEnvOverrides(
      { CRON_SECRET: undefined, RATE_LIMIT_CLEANUP_SECRET: undefined, ADMIN_API_KEY: 'admin_secret_key_123456' },
      async () => {
        const res = await fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`);
        assert.equal(res.status, 503);
        const body = (await res.json()) as { error?: { code?: string } };
        assert.equal(body.error?.code, 'MAINTENANCE_UNCONFIGURED');
        assert.equal(pgSim.getStats().totalPruneQueries, 0);
      }
    );

    // 2. Weak secret (< 16 chars) fails closed -> 503 MAINTENANCE_UNCONFIGURED
    //    (whether alone or paired with another valid secret)
    for (const weakEnv of [
      { CRON_SECRET: 'too-short', RATE_LIMIT_CLEANUP_SECRET: undefined },
      { CRON_SECRET: undefined, RATE_LIMIT_CLEANUP_SECRET: 'too-short' },
      { CRON_SECRET: strongCronSecret, RATE_LIMIT_CLEANUP_SECRET: 'too-short' },
      { CRON_SECRET: 'too-short', RATE_LIMIT_CLEANUP_SECRET: dedicatedSecret },
    ]) {
      await withEnvOverrides(weakEnv, async () => {
        const res = await fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`, {
          headers: { Authorization: `Bearer ${strongCronSecret}` },
        });
        assert.equal(res.status, 503);
        const body = (await res.json()) as { error?: { code?: string } };
        assert.equal(body.error?.code, 'MAINTENANCE_UNCONFIGURED');
        assert.equal(pgSim.getStats().totalPruneQueries, 0);
      });
    }

    // 3. Unauthorized callers (missing header, wrong secret, query param, cookie, body, ADMIN_API_KEY) -> 401
    await withEnvOverrides(
      {
        CRON_SECRET: strongCronSecret,
        RATE_LIMIT_CLEANUP_SECRET: dedicatedSecret,
        ADMIN_API_KEY: 'admin_secret_key_123456',
      },
      async () => {
        const noAuth = await fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`);
        assert.equal(noAuth.status, 401);

        const wrongBearer = await fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`, {
          headers: { Authorization: 'Bearer wrong_secret_value_0000000000' },
        });
        assert.equal(wrongBearer.status, 401);
        const wrongText = await wrongBearer.text();
        assert.equal(wrongText.includes(strongCronSecret), false, 'CRON_SECRET must never appear in response');
        assert.equal(wrongText.includes(dedicatedSecret), false, 'RATE_LIMIT_CLEANUP_SECRET must never appear in response');

        const queryAttempt = await fetch(
          `${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune?secret=${strongCronSecret}&token=${dedicatedSecret}`
        );
        assert.equal(queryAttempt.status, 401, 'Query-string secrets must never authenticate maintenance');

        const cookieAttempt = await fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`, {
          headers: {
            Cookie: `cron_secret=${strongCronSecret}; rate_limit_cleanup_secret=${dedicatedSecret}; token=${strongCronSecret}`,
          },
        });
        assert.equal(cookieAttempt.status, 401, 'Cookie credentials must never authenticate maintenance');

        const bodyAttempt = await fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            secret: dedicatedSecret,
            token: strongCronSecret,
            cronSecret: strongCronSecret,
          }),
        });
        assert.equal(bodyAttempt.status, 401, 'Request-body credentials must never authenticate maintenance');

        const adminKeyAttempt = await fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`, {
          headers: { Authorization: 'Bearer admin_secret_key_123456', 'X-Admin-Key': 'admin_secret_key_123456' },
        });
        assert.equal(adminKeyAttempt.status, 401, 'ADMIN_API_KEY must not grant access to maintenance endpoint');
        assert.equal(pgSim.getStats().totalPruneQueries, 0);
      }
    );

    // 4. CRON_SECRET works when it is the only configured secret (via Vercel rewrite GET path)
    await rateLimitStore.consume({
      scope: 'p0b1:cron-old',
      subjectKey: 'ip:old_a',
      windowMs: 10_000,
      maxRequests: 5,
    });
    await rateLimitStore.consume({
      scope: 'p0b1:cron-old',
      subjectKey: 'ip:old_b',
      windowMs: 10_000,
      maxRequests: 5,
    });
    await rateLimitStore.consume({
      scope: 'p0b1:cron-live',
      subjectKey: 'ip:live_a',
      windowMs: 600_000,
      maxRequests: 5,
    });
    pgSim.advanceServerClockMs(120_000); // > 10s window + 60s grace

    await withEnvOverrides(
      { CRON_SECRET: strongCronSecret, RATE_LIMIT_CLEANUP_SECRET: undefined },
      async () => {
        const res = await fetch(
          `${vercelBaseUrl}/api/index?bfpath=internal/maintenance/rate-limits/prune`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${strongCronSecret}` },
          }
        );
        assert.equal(res.status, 200);
        assert.equal(res.headers.get('cache-control'), 'no-store');
        const body = (await res.json()) as {
          success: boolean;
          data: { prunedCount: number; batchesExecuted: number; hasMore: boolean };
        };
        assert.equal(body.success, true);
        assert.equal(body.data.prunedCount, 2);
        assert.equal(body.data.batchesExecuted, 1);
        assert.equal(body.data.hasMore, false);
        assert.equal(pgSim.rows.size, 1);
        assert.ok(pgSim.rows.has('p0b1:cron-live:ip:live_a'));

        // Unconfigured dedicated secret must still be rejected
        const wrong = await fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${dedicatedSecret}` },
        });
        assert.equal(wrong.status, 401);
      }
    );

    // 5a. RATE_LIMIT_CLEANUP_SECRET works when it is the only configured secret
    await withEnvOverrides(
      { CRON_SECRET: undefined, RATE_LIMIT_CLEANUP_SECRET: dedicatedSecret },
      async () => {
        const acceptedPost = await fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${dedicatedSecret}` },
        });
        assert.equal(acceptedPost.status, 200);
        assert.equal(acceptedPost.headers.get('cache-control'), 'no-store');

        const acceptedGet = await fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${dedicatedSecret}` },
        });
        assert.equal(acceptedGet.status, 200);

        const rejectedCron = await fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${strongCronSecret}` },
        });
        assert.equal(rejectedCron.status, 401);
      }
    );

    // 5b. When BOTH CRON_SECRET and RATE_LIMIT_CLEANUP_SECRET are configured with different values,
    //     BOTH are accepted cleanly without precedence (Vercel Cron GET + external scheduler POST)
    await withEnvOverrides(
      { CRON_SECRET: strongCronSecret, RATE_LIMIT_CLEANUP_SECRET: dedicatedSecret },
      async () => {
        const vercelCronGet = await fetch(
          `${vercelBaseUrl}/api/index?bfpath=internal/maintenance/rate-limits/prune`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${strongCronSecret}` },
          }
        );
        assert.equal(vercelCronGet.status, 200, 'Vercel Cron must succeed with CRON_SECRET even when RATE_LIMIT_CLEANUP_SECRET is also set');

        const externalSchedulerPost = await fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${dedicatedSecret}` },
        });
        assert.equal(externalSchedulerPost.status, 200, 'External scheduler must succeed with RATE_LIMIT_CLEANUP_SECRET when CRON_SECRET is also set');

        const invalidThirdToken = await fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`, {
          method: 'POST',
          headers: { Authorization: 'Bearer third_invalid_secret_value_0000' },
        });
        assert.equal(invalidThirdToken.status, 401);
      }
    );

    // 6. Maintenance endpoint strictly AWAITS prune completion before sending HTTP 200
    let resolvePrune!: () => void;
    let pruneStarted = false;
    let responseSettled = false;

    rateLimitStore.setQueryExecutorForTests(async <T extends QueryResultRow = QueryResultRow>(text: string) => {
      assert.equal(text.trim(), PRUNE_EXPIRED_BUCKETS_SQL.trim());
      pruneStarted = true;
      await new Promise<void>((resolve) => {
        resolvePrune = resolve;
      });
      return {
        command: 'DELETE',
        rowCount: 7,
        oid: 0,
        fields: [],
        rows: [] as T[],
      };
    });

    await withEnvOverrides(
      { CRON_SECRET: strongCronSecret, RATE_LIMIT_CLEANUP_SECRET: undefined },
      async () => {
        const responsePromise = fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`, {
          headers: { Authorization: `Bearer ${strongCronSecret}` },
        }).then(async (r) => {
          responseSettled = true;
          return r;
        });

        // Wait a few ticks to verify prune started while HTTP response is still pending
        for (let i = 0; i < 20 && !pruneStarted; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        assert.equal(pruneStarted, true, 'Prune query should have started');
        await new Promise((resolve) => setTimeout(resolve, 30));
        assert.equal(responseSettled, false, 'HTTP response must not settle before prune promise resolves');

        resolvePrune();
        const res = await responsePromise;
        assert.equal(res.status, 200);
        const body = (await res.json()) as { data: { prunedCount: number } };
        assert.equal(body.data.prunedCount, 7);
      }
    );

    // 7. Maintenance DB error returns controlled 503 without leaking SQL/diagnostic code to client
    rateLimitStore.setQueryExecutorForTests(async () => {
      const err = new Error('postgres://secret:pass@db.internal:5432/prod relation missing') as Error & {
        code?: string;
      };
      err.code = '42P01';
      throw err;
    });

    const errLogs: string[] = [];
    const origErr = console.error;
    console.error = (...args: unknown[]) => {
      errLogs.push(args.map(String).join(' '));
    };

    try {
      await withEnvOverrides(
        { CRON_SECRET: strongCronSecret, RATE_LIMIT_CLEANUP_SECRET: undefined },
        async () => {
          const res = await fetch(`${nodeSrv.baseUrl}/api/internal/maintenance/rate-limits/prune`, {
            headers: { Authorization: `Bearer ${strongCronSecret}` },
          });
          assert.equal(res.status, 503);
          const text = await res.text();
          assert.match(text, /RATE_LIMIT_BACKEND_UNAVAILABLE/);
          assert.equal(text.includes('PG_42P01'), false, 'Diagnostic error code must not be exposed to clients');
          assert.equal(text.includes('secret:pass'), false, 'Connection strings must not leak');
        }
      );
    } finally {
      console.error = origErr;
    }

    assert.ok(
      errLogs.some((l) => l.includes('errorCode=PG_42P01')),
      'Server logs must record allowlisted PG_42P01 classification'
    );
    assert.equal(
      errLogs.some((l) => l.includes('secret:pass')),
      false,
      'Server logs must never include raw err.message or credentials'
    );
  } finally {
    await nodeSrv.close();
    await new Promise<void>((resolve) => vercelServer.close(() => resolve()));
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.resetForTests();
  }
});

test('P0-B1: Sanitized database error classification maps allowlisted PG/Node codes only and never logs raw messages or secrets', async () => {
  assert.equal(classifyDatabaseErrorCode(undefined), 'DB_UNCONFIGURED');
  assert.equal(classifyDatabaseErrorCode(null), 'DB_UNCONFIGURED');
  assert.equal(classifyDatabaseErrorCode({ code: '08006', message: 'sensitive' }), 'PG_08006');
  assert.equal(classifyDatabaseErrorCode({ code: '53300', message: 'sensitive' }), 'PG_53300');
  assert.equal(classifyDatabaseErrorCode({ code: '57014', message: 'sensitive' }), 'PG_57014');
  assert.equal(classifyDatabaseErrorCode({ code: '40P01', message: 'sensitive' }), 'PG_40P01');
  assert.equal(classifyDatabaseErrorCode({ code: 'ECONNREFUSED', message: 'sensitive' }), 'NODE_ECONNREFUSED');
  assert.equal(classifyDatabaseErrorCode({ code: 'ETIMEDOUT', message: 'sensitive' }), 'NODE_ETIMEDOUT');
  assert.equal(
    classifyDatabaseErrorCode({ cause: { code: 'ECONNRESET' }, message: 'outer wrapper' }),
    'NODE_ECONNRESET'
  );
  // Unknown / injected codes must always collapse to UNKNOWN_DB_ERROR
  assert.equal(classifyDatabaseErrorCode({ code: 'SELECT * FROM users', message: 'leak' }), 'UNKNOWN_DB_ERROR');
  assert.equal(classifyDatabaseErrorCode(new Error('raw password=hunter2')), 'UNKNOWN_DB_ERROR');

  // Verify handleBackendUnavailable logs allowlisted code for both fail-closed and fail-open without leaking message
  const store = new DistributedRateLimitStore();
  store.setEnforceLimitsInTests(true);
  store.setQueryExecutorForTests(async () => {
    const err = new Error('FATAL: password authentication failed for user "prod_secret_user"') as Error & {
      code?: string;
    };
    err.code = '53300';
    throw err;
  });

  const capturedErrors: string[] = [];
  const capturedWarns: string[] = [];
  const origError = console.error;
  const origWarn = console.warn;
  console.error = (...args: unknown[]) => capturedErrors.push(args.map(String).join(' '));
  console.warn = (...args: unknown[]) => capturedWarns.push(args.map(String).join(' '));

  try {
    await assert.rejects(
      () =>
        store.consume({
          scope: 'auth:login',
          subjectKey: 'ip:1234',
          windowMs: 60_000,
          maxRequests: 5,
          failureMode: 'fail-closed',
        }),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.equal((err as { statusCode?: number }).statusCode, 503);
        assert.equal((err as { code?: string }).code, 'RATE_LIMIT_BACKEND_UNAVAILABLE');
        assert.equal(err.message.includes('PG_53300'), false);
        assert.equal(err.message.includes('prod_secret_user'), false);
        return true;
      }
    );

    const degraded = await store.consume({
      scope: 'public:waitlist',
      subjectKey: 'ip:1234',
      windowMs: 60_000,
      maxRequests: 5,
      failureMode: 'fail-open',
    });
    assert.equal(degraded.allowed, true);
    assert.equal(degraded.degraded, true);
  } finally {
    console.error = origError;
    console.warn = origWarn;
  }

  assert.ok(capturedErrors.some((l) => l.includes('errorCode=PG_53300')));
  assert.ok(capturedWarns.some((l) => l.includes('errorCode=PG_53300')));
  assert.equal(capturedErrors.some((l) => l.includes('prod_secret_user')), false);
  assert.equal(capturedWarns.some((l) => l.includes('prod_secret_user')), false);
});

test('P0-B1: Dual-bucket public routes report strictest X-RateLimit-* headers and preserve fail-open behavior', async () => {
  // Unit checks for selectStrictestRateLimitDecision
  const ipTighter = {
    allowed: true,
    hitCount: 4,
    limit: 5,
    remaining: 1,
    resetAtMs: 1_760_000_060_000,
    retryAfterSeconds: 0,
    degraded: false,
  };
  const emailGenerous = {
    allowed: true,
    hitCount: 1,
    limit: 5,
    remaining: 4,
    resetAtMs: 1_760_000_090_000,
    retryAfterSeconds: 0,
    degraded: false,
  };
  assert.equal(selectStrictestRateLimitDecision(ipTighter, emailGenerous), ipTighter);
  assert.equal(selectStrictestRateLimitDecision(emailGenerous, ipTighter), ipTighter);

  const emailBlocked = {
    allowed: false,
    hitCount: 6,
    limit: 5,
    remaining: 0,
    resetAtMs: 1_760_000_080_000,
    retryAfterSeconds: 45,
    degraded: false,
  };
  assert.equal(selectStrictestRateLimitDecision(ipTighter, emailBlocked), emailBlocked);

  // HTTP integration tests on POST /api/waitlist and POST /api/contact
  const pgSim = createSimulatedPostgresBackend(1_760_000_000_000);
  rateLimitStore.resetForTests();
  rateLimitStore.setQueryExecutorForTests(pgSim.executor);
  rateLimitStore.setEnforceLimitsInTests(true);

  const srv = await startTestServer();
  try {
    await withEnvOverrides(
      {
        RATE_LIMIT_WAITLIST_MAX: '5',
        RATE_LIMIT_WAITLIST_WINDOW_MS: '60000',
        RATE_LIMIT_CONTACT_MAX: '5',
        RATE_LIMIT_CONTACT_WINDOW_MS: '60000',
      },
      async () => {
        // Send 3 waitlist requests from same IP with 3 distinct emails -> IP remaining drops 4, 3, 2
        // while each new email bucket has remaining 4. Headers MUST report 4, 3, 2 (strictest bucket!).
        for (let i = 1; i <= 3; i += 1) {
          const res = await fetch(`${srv.baseUrl}/api/waitlist`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              firstName: 'Ada',
              lastName: 'Okafor',
              email: `waitlist.dual.${i}.${Date.now()}@example.com`,
              primaryInterest: 'savings',
              consentAccepted: true,
            }),
          });
          assert.equal(res.status, 201);
          assert.equal(res.headers.get('x-ratelimit-limit'), '5');
          assert.equal(
            res.headers.get('x-ratelimit-remaining'),
            String(5 - i),
            `Waitlist request #${i} must report stricter IP remaining (${5 - i}), not fresh email remaining (4)`
          );
        }

        // Same check on POST /api/contact
        for (let i = 1; i <= 3; i += 1) {
          const res = await fetch(`${srv.baseUrl}/api/contact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              firstName: 'Tunde',
              lastName: 'Bello',
              email: `contact.dual.${i}.${Date.now()}@example.com`,
              category: 'general',
              message: 'Testing dual-bucket rate limit header behavior for public contact form.',
              consentAccepted: true,
            }),
          });
          assert.equal(res.status, 201);
          assert.equal(res.headers.get('x-ratelimit-limit'), '5');
          assert.equal(
            res.headers.get('x-ratelimit-remaining'),
            String(5 - i),
            `Contact request #${i} must report stricter IP remaining (${5 - i}), not fresh email remaining (4)`
          );
        }
      }
    );

    // Reverse check: different client IPs (via TRUST_PROXY_HOPS=1) using the SAME email address
    // must report the stricter email bucket remaining count
    await withEnvOverrides(
      {
        TRUST_PROXY_HOPS: '1',
        RATE_LIMIT_CONTACT_MAX: '5',
        RATE_LIMIT_CONTACT_WINDOW_MS: '60000',
      },
      async () => {
        const proxySrv = await startTestServer();
        const sharedEmail = `shared.email.${Date.now()}@example.com`;
        try {
          for (let i = 1; i <= 3; i += 1) {
            const res = await fetch(`${proxySrv.baseUrl}/api/contact`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Forwarded-For': `198.51.100.${10 + i}`,
              },
              body: JSON.stringify({
                firstName: 'Chidi',
                lastName: 'Eze',
                email: sharedEmail,
                category: 'general',
                message: 'Testing shared email stricter bucket across rotating IP addresses.',
                consentAccepted: true,
              }),
            });
            assert.equal(res.status, 201);
            assert.equal(
              res.headers.get('x-ratelimit-remaining'),
              String(5 - i),
              `Shared-email request #${i} must report stricter email remaining (${5 - i}), not fresh IP remaining (4)`
            );
          }
        } finally {
          await proxySrv.close();
        }
      }
    );
  } finally {
    await srv.close();
    rateLimitStore.setEnforceLimitsInTests(false);
    rateLimitStore.setQueryExecutorForTests(null);
    rateLimitStore.resetForTests();
  }
});

test('P0-B1: Domain-separated CryptoService.hashRateLimitSubject preserves existing email bucket key compatibility', () => {
  const email = '  Ada.Okafor@Example.COM  ';
  const normalized = CryptoService.normalizeEmail(email);

  // Backwards compatibility: buildHashedEmailSubject keeps exact existing `email:<16hex>` key format
  const legacyKey = `email:${CryptoService.hashIp(`email:${normalized}`)}`;
  const currentKey = buildHashedEmailSubject(email);
  assert.equal(currentKey, legacyKey);
  assert.match(currentKey, /^email:[0-9a-f]{16}$/);

  // New domain-separated helper defaults to 32 hex chars (128 bits) and separates domains
  const defaultDigest = CryptoService.hashRateLimitSubject('email', normalized);
  assert.ok(defaultDigest);
  assert.match(defaultDigest, /^[0-9a-f]{32}$/);
  assert.notEqual(
    CryptoService.hashRateLimitSubject('email', 'same-value'),
    CryptoService.hashRateLimitSubject('ip', 'same-value')
  );
  assert.equal(defaultDigest.slice(0, 16), currentKey.slice('email:'.length));
});




