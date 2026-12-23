/**
 * Beyond Financials - Reproducible Live PostgreSQL Rate-Limit Integration Verification (P0-B1/P0-B2)
 *
 * Designed strictly for CI or staging environments with a dedicated non-production PostgreSQL database.
 * NEVER runs in production runtimes, NEVER inherits ambient DATABASE_URL / POSTGRES_URL,
 * and NEVER deletes or mutates pre-existing application rows.
 *
 * Usage (CI / staging non-production PostgreSQL):
 *   TEST_USE_DATABASE=true \
 *   ALLOW_PG_INTEGRATION_TEST=true \
 *   TEST_DATABASE_URL="postgres://user:pass@host:5432/beyond_staging_test" \
 *   npm run test:pg:ratelimit
 *
 * Optional for Neon/PgBouncer staging branches (unpooled DDL connection):
 *   TEST_DATABASE_URL_UNPOOLED="postgres://user:pass@direct-host:5432/beyond_staging_test"
 *
 * Verifies against a real PostgreSQL instance:
 * 1. Normal migration runner (`runMigrations`) applies `0011_distributed_rate_limits`.
 * 2. Exact `rate_limit_buckets` columns, primary key, CHECK (hit_count >= 1) constraint, and indexes.
 * 3. Two genuinely independent PostgreSQL pools/connections (verified via distinct `pg_backend_pid()`).
 * 4. Actual `CONSUME_BUCKET_SQL` execution and concurrent burst atomicity across independent instances.
 * 5. Real PostgreSQL server-clock window expiry and counter reset.
 * 6. Bounded expiry cleanup (`PRUNE_EXPIRED_BUCKETS_SQL`) removing expired rows while preserving active rows.
 * 7. Real PostgreSQL failure behavior (`fail-closed` -> 503, `fail-open` -> degraded allowed) with zero leaked rows.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { Pool } from 'pg';
import { buildSslConfig, runMigrations } from '../db/migrations';
import {
  DistributedRateLimitStore,
  type RateLimitQueryExecutor,
} from './rateLimitStore';

// Require a dedicated TEST_DATABASE_URL; never silently inherit ambient DATABASE_URL / POSTGRES_URL.
const rawTestDbUrl = (process.env.TEST_DATABASE_URL || '').trim();
const rawTestUnpooledUrl = (process.env.TEST_DATABASE_URL_UNPOOLED || '').trim();

const isProdEnv =
  (process.env.NODE_ENV || '').trim().toLowerCase() === 'production' ||
  (process.env.VERCEL_ENV || '').trim().toLowerCase() === 'production' ||
  (process.env.APP_ENV || '').trim().toLowerCase() === 'production';

const isEnabled =
  !isProdEnv &&
  process.env.TEST_USE_DATABASE === 'true' &&
  process.env.ALLOW_PG_INTEGRATION_TEST === 'true' &&
  rawTestDbUrl.length > 0;

const skipReason = isProdEnv
  ? 'Refusing to run PostgreSQL integration test in production runtime.'
  : 'Live PostgreSQL integration environment not configured. Set TEST_USE_DATABASE=true, ALLOW_PG_INTEGRATION_TEST=true, and dedicated non-production TEST_DATABASE_URL to run.';

function createPoolExecutor(pool: Pool): RateLimitQueryExecutor {
  return (text, params = []) => pool.query(text, params as unknown[]);
}

test(
  'Live PostgreSQL integration: migrations, schema/constraints/indexes, independent pools, concurrency, reset, cleanup, and failure modes',
  { skip: isEnabled ? false : skipReason },
  async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevDatabaseUrl = process.env.DATABASE_URL;
    const prevUnpooledUrl = process.env.DATABASE_URL_UNPOOLED;
    const prevNonPoolingUrl = process.env.POSTGRES_URL_NON_POOLING;

    // Ensure DistributedRateLimitStore test hooks (`setQueryExecutorForTests`, `setEnforceLimitsInTests`)
    // are active even when the caller did not explicitly pass NODE_ENV=test.
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = rawTestDbUrl;
    if (rawTestUnpooledUrl) {
      process.env.DATABASE_URL_UNPOOLED = rawTestUnpooledUrl;
    } else {
      delete process.env.DATABASE_URL_UNPOOLED;
    }
    delete process.env.POSTGRES_URL_NON_POOLING;

    const runPrefix = `pg-int-${crypto.randomBytes(6).toString('hex')}`;
    const poolA = new Pool({
      connectionString: rawTestDbUrl,
      ssl: buildSslConfig(rawTestDbUrl),
      max: 8,
    });
    const poolB = new Pool({
      connectionString: rawTestDbUrl,
      ssl: buildSslConfig(rawTestDbUrl),
      max: 8,
    });

    try {
      // 1. Apply migrations through the normal migration runner
      const migrationResult = await runMigrations();
      const allTracked = new Set([
        ...migrationResult.applied,
        ...migrationResult.alreadyApplied,
      ]);
      assert.ok(
        allTracked.has('0011'),
        'Migration 0011_distributed_rate_limits must be applied by runMigrations()'
      );

      // 2. Verify rate_limit_buckets table columns, constraints, and indexes in PostgreSQL catalogs
      const colRes = await poolA.query<{ column_name: string; data_type: string; is_nullable: string }>(
        `
          SELECT column_name, data_type, is_nullable
          FROM information_schema.columns
          WHERE table_schema = current_schema()
            AND table_name = 'rate_limit_buckets'
          ORDER BY ordinal_position ASC
        `
      );
      const colMap = new Map(colRes.rows.map((r) => [r.column_name, r]));
      assert.equal(colMap.get('bucket_key')?.data_type, 'text');
      assert.equal(colMap.get('scope')?.data_type, 'text');
      assert.equal(colMap.get('hit_count')?.data_type, 'integer');
      assert.equal(colMap.get('reset_at')?.data_type, 'timestamp with time zone');
      assert.equal(colMap.get('created_at')?.data_type, 'timestamp with time zone');
      assert.equal(colMap.get('updated_at')?.data_type, 'timestamp with time zone');

      const constraintRes = await poolA.query<{ contype: string; def: string }>(
        `
          SELECT c.contype, pg_get_constraintdef(c.oid) AS def
          FROM pg_constraint c
          JOIN pg_class t ON t.oid = c.conrelid
          JOIN pg_namespace n ON n.oid = t.relnamespace
          WHERE n.nspname = current_schema()
            AND t.relname = 'rate_limit_buckets'
        `
      );
      assert.ok(
        constraintRes.rows.some((r) => r.contype === 'p' && /bucket_key/i.test(r.def)),
        'Expected PRIMARY KEY constraint on rate_limit_buckets(bucket_key)'
      );
      assert.ok(
        constraintRes.rows.some((r) => r.contype === 'c' && /hit_count\s*>=\s*1/i.test(r.def)),
        'Expected CHECK (hit_count >= 1) constraint on rate_limit_buckets'
      );

      const idxRes = await poolA.query<{ indexname: string }>(
        `
          SELECT indexname
          FROM pg_indexes
          WHERE schemaname = current_schema()
            AND tablename = 'rate_limit_buckets'
        `
      );
      const indexNames = new Set(idxRes.rows.map((r) => r.indexname));
      assert.ok(
        indexNames.has('idx_rate_limit_buckets_reset_at'),
        'Expected idx_rate_limit_buckets_reset_at index to exist'
      );
      assert.ok(
        indexNames.has('idx_rate_limit_buckets_scope_reset'),
        'Expected idx_rate_limit_buckets_scope_reset index to exist'
      );

      // 3. Verify poolA and poolB hold genuinely independent PostgreSQL connections
      const [clientA, clientB] = await Promise.all([poolA.connect(), poolB.connect()]);
      try {
        const [pidA, pidB] = await Promise.all([
          clientA.query<{ pid: number }>('SELECT pg_backend_pid() AS pid'),
          clientB.query<{ pid: number }>('SELECT pg_backend_pid() AS pid'),
        ]);
        assert.notEqual(
          pidA.rows[0]?.pid,
          pidB.rows[0]?.pid,
          'Independent pools must hold distinct PostgreSQL backend connections'
        );
      } finally {
        clientA.release();
        clientB.release();
      }

      const storeA = new DistributedRateLimitStore();
      const storeB = new DistributedRateLimitStore();
      storeA.setQueryExecutorForTests(createPoolExecutor(poolA));
      storeB.setQueryExecutorForTests(createPoolExecutor(poolB));
      storeA.setEnforceLimitsInTests(true);
      storeB.setEnforceLimitsInTests(true);

      // 4. Concurrent burst across both independent pools (20 simultaneous hits, max 6)
      const burstScope = `${runPrefix}:burst`;
      const burstSubject = 'user:usr_pg_concurrent';
      const burstLimit = 6;
      const burstResults = await Promise.all([
        ...Array.from({ length: 10 }, () =>
          storeA.consume({
            scope: burstScope,
            subjectKey: burstSubject,
            windowMs: 60_000,
            maxRequests: burstLimit,
            failureMode: 'fail-closed',
            enforceInTests: true,
          })
        ),
        ...Array.from({ length: 10 }, () =>
          storeB.consume({
            scope: burstScope,
            subjectKey: burstSubject,
            windowMs: 60_000,
            maxRequests: burstLimit,
            failureMode: 'fail-closed',
            enforceInTests: true,
          })
        ),
      ]);

      const allowedCount = burstResults.filter((r) => r.allowed).length;
      const blockedCount = burstResults.filter((r) => !r.allowed).length;
      assert.equal(allowedCount, burstLimit, 'Exactly 6 concurrent PostgreSQL hits must be allowed');
      assert.equal(blockedCount, 14, 'Remaining 14 concurrent PostgreSQL hits must be blocked');

      const dbRow = await poolA.query<{ hit_count: number }>(
        'SELECT hit_count FROM rate_limit_buckets WHERE bucket_key = $1',
        [`${burstScope}:${burstSubject}`]
      );
      assert.equal(dbRow.rows[0]?.hit_count, 20, 'PostgreSQL row must record exact atomic hit_count=20');

      // 5. Real PostgreSQL window expiry & counter reset
      const resetScope = `${runPrefix}:reset`;
      const resetSubject = 'user:usr_pg_reset';
      const firstHit = await storeA.consume({
        scope: resetScope,
        subjectKey: resetSubject,
        windowMs: 1_100,
        maxRequests: 1,
        failureMode: 'fail-closed',
        enforceInTests: true,
      });
      assert.equal(firstHit.allowed, true);
      assert.equal(firstHit.hitCount, 1);

      const secondHit = await storeB.consume({
        scope: resetScope,
        subjectKey: resetSubject,
        windowMs: 1_100,
        maxRequests: 1,
        failureMode: 'fail-closed',
        enforceInTests: true,
      });
      assert.equal(secondHit.allowed, false);
      assert.equal(secondHit.hitCount, 2);

      // Wait for real PostgreSQL NOW() to advance past reset_at
      await new Promise((resolve) => setTimeout(resolve, 1_300));

      const afterWindowHit = await storeA.consume({
        scope: resetScope,
        subjectKey: resetSubject,
        windowMs: 60_000,
        maxRequests: 1,
        failureMode: 'fail-closed',
        enforceInTests: true,
      });
      assert.equal(afterWindowHit.allowed, true, 'Counter must reset after PostgreSQL reset_at elapses');
      assert.equal(afterWindowHit.hitCount, 1);

      // 6. Bounded CTE + FOR UPDATE SKIP LOCKED expiry cleanup & concurrent pruning across independent pools
      const expiredScope = `${runPrefix}:expired`;
      const activeScope = `${runPrefix}:active`;
      for (let i = 0; i < 12; i += 1) {
        await storeA.consume({
          scope: expiredScope,
          subjectKey: `user:stale_${i}`,
          windowMs: 1_000,
          maxRequests: 5,
          enforceInTests: true,
        });
      }
      await storeB.consume({
        scope: activeScope,
        subjectKey: 'user:active_1',
        windowMs: 300_000,
        maxRequests: 5,
        enforceInTests: true,
      });
      await storeB.consume({
        scope: activeScope,
        subjectKey: 'user:active_2',
        windowMs: 300_000,
        maxRequests: 5,
        enforceInTests: true,
      });

      await new Promise((resolve) => setTimeout(resolve, 1_200));

      // Run two concurrent bounded prune queries (limit=4 each) on independent PostgreSQL pools.
      // FOR UPDATE SKIP LOCKED ensures each worker deletes a disjoint bounded batch without blocking.
      const [prunedA, prunedB] = await Promise.all([
        storeA.pruneExpiredBuckets(0, 4),
        storeB.pruneExpiredBuckets(0, 4),
      ]);
      assert.ok(prunedA >= 0 && prunedA <= 4, 'Pool A prune batch must respect LIMIT 4');
      assert.ok(prunedB >= 0 && prunedB <= 4, 'Pool B prune batch must respect LIMIT 4');
      assert.ok(prunedA + prunedB >= 4, 'Concurrent SKIP LOCKED pruning must delete expired rows cleanly');

      // Drain remaining expired buckets via awaited batched cleanup helper
      const batchSummary = await storeA.pruneExpiredBucketsBatched({
        graceMs: 0,
        batchLimit: 5,
        maxBatches: 10,
      });
      assert.ok(batchSummary.batchesExecuted >= 1, 'Batched cleanup must execute at least one batch');

      const expiredCheck = await poolA.query(
        'SELECT bucket_key FROM rate_limit_buckets WHERE scope = $1',
        [expiredScope]
      );
      const activeCheck = await poolA.query(
        'SELECT bucket_key FROM rate_limit_buckets WHERE scope = $1',
        [activeScope]
      );
      assert.equal(expiredCheck.rowCount, 0, 'All expired buckets must be removed by bounded pruning');
      assert.equal(activeCheck.rowCount, 2, 'Active buckets must remain intact after concurrent cleanup');

      // 7. Database failure behavior using a deliberately closed pool (must NOT write any rows)
      const closedPool = new Pool({
        connectionString: rawTestDbUrl,
        ssl: buildSslConfig(rawTestDbUrl),
        max: 1,
      });
      await closedPool.end();

      const failingStore = new DistributedRateLimitStore();
      failingStore.setQueryExecutorForTests(createPoolExecutor(closedPool));
      failingStore.setEnforceLimitsInTests(true);

      await assert.rejects(
        () =>
          failingStore.consume({
            scope: `${runPrefix}:fail-closed`,
            subjectKey: 'user:fail_test',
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

      const failOpenDecision = await failingStore.consume({
        scope: `${runPrefix}:fail-open`,
        subjectKey: 'ip:fail_open_test',
        windowMs: 60_000,
        maxRequests: 5,
        failureMode: 'fail-open',
        enforceInTests: true,
      });
      assert.equal(failOpenDecision.allowed, true);
      assert.equal(failOpenDecision.degraded, true);

      const leakedFailRows = await poolA.query(
        'SELECT 1 FROM rate_limit_buckets WHERE scope IN ($1, $2)',
        [`${runPrefix}:fail-closed`, `${runPrefix}:fail-open`]
      );
      assert.equal(leakedFailRows.rowCount, 0, 'Failure-mode checks must not write rows to PostgreSQL');
    } finally {
      // Remove only rows created by this test run (never touch other data)
      await poolA
        .query('DELETE FROM rate_limit_buckets WHERE scope LIKE $1', [`${runPrefix}:%`])
        .catch(() => {});
      await poolA.end().catch(() => {});
      await poolB.end().catch(() => {});

      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevDatabaseUrl;
      if (prevUnpooledUrl === undefined) delete process.env.DATABASE_URL_UNPOOLED;
      else process.env.DATABASE_URL_UNPOOLED = prevUnpooledUrl;
      if (prevNonPoolingUrl === undefined) delete process.env.POSTGRES_URL_NON_POOLING;
      else process.env.POSTGRES_URL_NON_POOLING = prevNonPoolingUrl;
    }
  }
);
