/**
 * Beyond Financials - PostgreSQL-Backed Distributed Rate Limiting Store
 *
 * Security & Reliability Guarantees:
 * - Persistent, cross-instance rate-limit state stored in PostgreSQL (`rate_limit_buckets`).
 * - Single-statement atomic UPSERT (`INSERT ... ON CONFLICT (bucket_key) DO UPDATE`) using
 *   PostgreSQL row-level locking and server-side `NOW()` timestamps to prevent race-condition
 *   bypass and cross-replica clock drift.
 * - Uses schema-aware `query()` from `server/db/pool.ts` so cold-start schema initialization
 *   is never bypassed on Node or Vercel serverless instances.
 * - Privacy-preserving bucket keys: client IPs and emails are keyed-HMAC hashed via
 *   domain-separated `CryptoService` helpers using `IP_HASH_SALT`. Zero raw IPs or emails are stored.
 * - Bounded, concurrency-safe cleanup (`WITH ... FOR UPDATE SKIP LOCKED`) invoked via an
 *   awaited authenticated maintenance endpoint on serverless (and jittered opportunistic cleanup
 *   only on warm long-lived Node runtimes).
 * - Configurable failure behavior: security-sensitive endpoints strictly fail closed (`503`),
 *   while documented low-risk public marketing intake routes may fail open with sanitized logging.
 */

import crypto from 'crypto';
import type { Request } from 'express';
import type { QueryResult, QueryResultRow } from 'pg';
import { isDatabaseConfigured, query } from '../db/pool';
import { CryptoService } from './cryptoService';
import { AppError } from '../middleware/errorHandler';

export type RateLimitFailureMode = 'fail-closed' | 'fail-open';

export interface ConsumeRateLimitInput {
  scope: string;
  subjectKey: string;
  windowMs: number;
  maxRequests: number;
  failureMode?: RateLimitFailureMode;
  enforceInTests?: boolean;
}

export interface RateLimitDecision {
  allowed: boolean;
  hitCount: number;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
  degraded: boolean;
}

interface UpsertBucketRow extends QueryResultRow {
  hit_count: number;
  reset_at: Date | string;
  server_now: Date | string;
}

interface MemBucket {
  scope: string;
  hitCount: number;
  resetAtMs: number;
}

export type RateLimitQueryExecutor = <T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: readonly unknown[]
) => Promise<QueryResult<T>>;

export const CONSUME_BUCKET_SQL = `
  INSERT INTO rate_limit_buckets (bucket_key, scope, hit_count, reset_at, created_at, updated_at)
  VALUES ($1, $2, 1, NOW() + ($3::double precision * INTERVAL '1 millisecond'), NOW(), NOW())
  ON CONFLICT (bucket_key) DO UPDATE
    SET hit_count = CASE
          WHEN rate_limit_buckets.reset_at <= NOW() THEN 1
          ELSE rate_limit_buckets.hit_count + 1
        END,
        reset_at = CASE
          WHEN rate_limit_buckets.reset_at <= NOW() THEN NOW() + ($3::double precision * INTERVAL '1 millisecond')
          ELSE rate_limit_buckets.reset_at
        END,
        updated_at = NOW()
  RETURNING hit_count, reset_at, NOW() AS server_now
`;

export const PRUNE_EXPIRED_BUCKETS_SQL = `
  WITH candidates AS (
    SELECT bucket_key
    FROM rate_limit_buckets
    WHERE reset_at <= NOW() - ($1::double precision * INTERVAL '1 millisecond')
    ORDER BY reset_at ASC
    LIMIT $2::integer
    FOR UPDATE SKIP LOCKED
  )
  DELETE FROM rate_limit_buckets AS target
  USING candidates
  WHERE target.bucket_key = candidates.bucket_key
`;

export const CLEANUP_EVERY_N_HITS = 100;
export const CLEANUP_MIN_INTERVAL_MS = 5 * 60 * 1000;
export const CLEANUP_STARTUP_JITTER_MAX_MS = 2 * 60 * 1000;
export const CLEANUP_GRACE_MS = 60 * 1000;
export const CLEANUP_BATCH_LIMIT = 500;
export const CLEANUP_MAX_BATCHES_PER_RUN = 10;
const TEST_MODE_MIN_CEILING = 10_000;

export interface PruneExpiredBucketsBatchResult {
  prunedCount: number;
  batchesExecuted: number;
  hasMore: boolean;
}

const ALLOWLISTED_PG_SQLSTATES = new Set<string>([
  // Class 08 — Connection Exception
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '08007',
  '08P01',
  // Class 28 — Invalid Authorization Specification
  '28000',
  '28P01',
  // Class 40 — Transaction Rollback / Serialization / Deadlock
  '40001',
  '40P01',
  // Class 42 — Schema / Permission Error
  '42501',
  '42703',
  '42883',
  '42P01',
  // Class 53 — Insufficient Resources
  '53000',
  '53100',
  '53200',
  '53300',
  '53400',
  // Class 57 — Operator Intervention / Timeout / Shutdown
  '57000',
  '57014',
  '57P01',
  '57P02',
  '57P03',
]);

const ALLOWLISTED_NODE_NET_CODES = new Set<string>([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  'ERR_SOCKET_CLOSED',
  'UND_ERR_CONNECT_TIMEOUT',
]);

function extractAllowlistedCode(candidate: unknown): string | null {
  if (typeof candidate !== 'string') return null;
  const normalized = candidate.trim().toUpperCase();
  if (ALLOWLISTED_PG_SQLSTATES.has(normalized)) {
    return `PG_${normalized}`;
  }
  if (ALLOWLISTED_NODE_NET_CODES.has(normalized)) {
    return `NODE_${normalized}`;
  }
  return null;
}

/**
 * Maps an arbitrary database/network exception to a strictly allowlisted,
 * privacy-safe operational error classification.
 *
 * NEVER inspects or returns `err.message`, SQL text, parameters, connection strings,
 * credentials, or user identifiers.
 */
export function classifyDatabaseErrorCode(error: unknown): string {
  if (error === undefined || error === null) {
    return 'DB_UNCONFIGURED';
  }
  if (typeof error === 'object') {
    const record = error as { code?: unknown; cause?: unknown };
    const direct = extractAllowlistedCode(record.code);
    if (direct) return direct;

    if (record.cause && typeof record.cause === 'object') {
      const nested = extractAllowlistedCode((record.cause as { code?: unknown }).code);
      if (nested) return nested;
    }
  }
  return 'UNKNOWN_DB_ERROR';
}

/**
 * Resolves Express `trust proxy` setting from deployment environment without
 * blindly trusting arbitrary `X-Forwarded-For` headers.
 *
 * - Explicit `TRUST_PROXY_HOPS` env var always wins (`0` or `false` disables trust;
 *   positive integer `1..10` trusts exactly that many rightmost proxy hops).
 * - When unset: defaults to `1` on Vercel, production deployments behind a single
 *   reverse proxy, or Cloud Run managed preview runtimes (`NODE_ENV=development` with
 *   `K_SERVICE`), and `false` in direct local development/test runs.
 */
export function resolveTrustProxySetting(): boolean | number {
  const raw = process.env.TRUST_PROXY_HOPS?.trim().toLowerCase();
  if (raw !== undefined && raw !== '') {
    if (raw === '0' || raw === 'false' || raw === 'off' || raw === 'none') {
      return false;
    }
    const parsed = Number.parseInt(raw, 10);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 10) {
      return parsed;
    }
    // Reject ambiguous or unsafe strings by failing safe to no proxy trust
    return false;
  }

  if (Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production') {
    return 1;
  }

  // Google Cloud Run (including AI Studio preview containers) always fronts the container
  // with a single managed HTTPS reverse proxy (setting K_SERVICE). Keep NODE_ENV=test at false.
  if (process.env.NODE_ENV === 'development' && Boolean(process.env.K_SERVICE?.trim())) {
    return 1;
  }

  return false;
}

/**
 * Parses a positive integer environment variable with bounded fallback.
 */
export function readRateLimitEnvInt(
  envVarName: string,
  defaultValue: number,
  minValue = 1,
  maxValue = 86_400_000
): number {
  const raw = process.env[envVarName]?.trim();
  if (!raw) return defaultValue;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < minValue || parsed > maxValue) {
    return defaultValue;
  }
  return parsed;
}

/**
 * Normalizes a client IP extracted strictly from Express's `trust proxy`-aware `req.ip`
 * (never directly trusting raw `X-Forwarded-For` headers).
 */
export function normalizeClientIp(rawIp: string | undefined): string {
  if (!rawIp || typeof rawIp !== 'string') return 'unknown';
  let cleaned = rawIp.trim();
  if (!cleaned) return 'unknown';

  // Strip IPv6 zone identifier if present (e.g. fe80::1%eth0)
  const zoneIdx = cleaned.indexOf('%');
  if (zoneIdx !== -1) {
    cleaned = cleaned.slice(0, zoneIdx);
  }

  // Canonicalize IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 -> 127.0.0.1)
  if (cleaned.toLowerCase().startsWith('::ffff:')) {
    const v4Candidate = cleaned.slice(7);
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(v4Candidate)) {
      cleaned = v4Candidate;
    }
  }

  return cleaned.toLowerCase();
}

/**
 * Resolves the authoritative client IP from the Express request object,
 * respecting the configured `trust proxy` hop count.
 */
export function resolveClientIp(req: Request): string {
  const raw = req.ip || req.socket?.remoteAddress || '';
  return normalizeClientIp(raw);
}

/**
 * Produces a privacy-preserving hashed IP subject key (`ip:<hmac16>`).
 * Raw client IP addresses are never persisted in `rate_limit_buckets`.
 */
export function buildHashedIpSubject(req: Request): string {
  const normalizedIp = resolveClientIp(req);
  const hashed = CryptoService.hashIp(normalizedIp);
  return `ip:${hashed || 'unknown'}`;
}

/**
 * Produces a privacy-preserving, domain-separated keyed HMAC digest for email-scoped
 * rate limiting (`email:<hmac16>`). Raw email addresses are never persisted in `rate_limit_buckets`.
 *
 * Keeps the established 16-hex digest length (`CryptoService.hashRateLimitSubject('email', ..., 16)`)
 * so active bucket keys remain 100% compatible across rolling deployments.
 */
export function buildHashedEmailSubject(email: string): string {
  const normalized = CryptoService.normalizeEmail(email);
  if (!normalized) return 'email:unknown';
  const hashed = CryptoService.hashRateLimitSubject('email', normalized, 16);
  return `email:${hashed || 'unknown'}`;
}

/**
 * Identifies an authenticated user by stable internal user ID, falling back to hashed IP.
 */
export function buildUserOrHashedIpSubject(req: Request): string {
  if (req.user?.id) {
    return `user:${req.user.id}`;
  }
  return buildHashedIpSubject(req);
}

export class DistributedRateLimitStore {
  private memBuckets = new Map<string, MemBucket>();
  private hitsSinceCleanup = 0;
  private lastCleanupAtMs: number = DistributedRateLimitStore.computeInitialCleanupTimestamp();
  private cleanupInFlight = false;

  // Test-only hooks (strictly ignored outside explicit development/test runtimes)
  private testQueryExecutor: RateLimitQueryExecutor | null = null;
  private testEnforceLimits = false;
  private testClockOffsetMs = 0;

  private static computeInitialCleanupTimestamp(): number {
    // Initialize with startup time + bounded jitter so cold-started instances never
    // trigger an immediate cleanup query on their first rate-limited request.
    return Date.now() + crypto.randomInt(0, CLEANUP_STARTUP_JITTER_MAX_MS);
  }

  private isServerlessRuntime(): boolean {
    return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  }

  private isDevOrTestRuntime(): boolean {
    if ((process.env.VERCEL_ENV || '').trim().toLowerCase() === 'production') {
      return false;
    }
    const env = (process.env.NODE_ENV || '').trim();
    return env === 'development' || env === 'test';
  }

  private isTestEnv(): boolean {
    return this.isDevOrTestRuntime() && (process.env.NODE_ENV || '').trim() === 'test';
  }

  private resolveEffectiveLimit(maxRequests: number, enforceInTests?: boolean): number {
    if (this.isTestEnv() && !enforceInTests && !this.testEnforceLimits) {
      return Math.max(maxRequests, TEST_MODE_MIN_CEILING);
    }
    return maxRequests;
  }

  private getExecutor(): RateLimitQueryExecutor | null {
    if (this.testQueryExecutor) {
      return this.testQueryExecutor;
    }
    if (isDatabaseConfigured()) {
      return query;
    }
    return null;
  }

  private getMemNowMs(): number {
    return Date.now() + (this.isTestEnv() ? this.testClockOffsetMs : 0);
  }

  private handleBackendUnavailable(
    scope: string,
    windowMs: number,
    limit: number,
    failureMode: RateLimitFailureMode,
    error?: unknown
  ): RateLimitDecision {
    const errorCode = classifyDatabaseErrorCode(error);
    // Log ONLY the allowlisted diagnostic classification — never log err.message, SQL,
    // parameters, connection strings, secrets, IPs, or emails, and never expose errorCode to clients.
    if (failureMode === 'fail-open') {
      console.warn(
        `[RATE_LIMIT] Persistent rate-limit store unavailable; failing open for non-security scope=${scope} (errorCode=${errorCode}).`
      );
      const now = Date.now();
      return {
        allowed: true,
        hitCount: 0,
        limit,
        remaining: limit,
        resetAtMs: now + windowMs,
        retryAfterSeconds: 0,
        degraded: true,
      };
    }

    console.error(
      `[RATE_LIMIT] Persistent rate-limit store unavailable; failing closed for security-sensitive scope=${scope} (errorCode=${errorCode}).`
    );
    throw new AppError(
      'Service temporarily unavailable. Please try again shortly.',
      503,
      'RATE_LIMIT_BACKEND_UNAVAILABLE'
    );
  }

  /**
   * Atomically consumes 1 token from a distributed rate-limit bucket.
   */
  public async consume(input: ConsumeRateLimitInput): Promise<RateLimitDecision> {
    const scope = input.scope.trim();
    const subjectKey = input.subjectKey.trim();
    const windowMs = Math.max(1_000, Math.floor(input.windowMs));
    const limit = Math.max(1, Math.floor(this.resolveEffectiveLimit(input.maxRequests, input.enforceInTests)));
    const failureMode: RateLimitFailureMode = input.failureMode ?? 'fail-closed';
    const bucketKey = `${scope}:${subjectKey}`;

    const executor = this.getExecutor();
    if (!executor) {
      // Production (and any non-dev/test runtime) MUST NEVER silently fall back to
      // process-local Maps when PostgreSQL is unconfigured/unavailable.
      if (!this.isDevOrTestRuntime()) {
        return this.handleBackendUnavailable(scope, windowMs, limit, failureMode);
      }
      return this.consumeInMemory(bucketKey, scope, windowMs, limit);
    }

    try {
      const result = await executor<UpsertBucketRow>(CONSUME_BUCKET_SQL, [
        bucketKey,
        scope,
        windowMs,
      ]);

      const row = result.rows[0];
      if (!row) {
        throw new Error('Rate-limit upsert returned no rows.');
      }

      const hitCount = Number(row.hit_count);
      const resetAtMs =
        row.reset_at instanceof Date ? row.reset_at.getTime() : new Date(row.reset_at).getTime();
      const serverNowMs =
        row.server_now instanceof Date
          ? row.server_now.getTime()
          : new Date(row.server_now).getTime();

      if (
        !Number.isFinite(hitCount) ||
        hitCount < 1 ||
        !Number.isFinite(resetAtMs) ||
        !Number.isFinite(serverNowMs)
      ) {
        throw new Error('Rate-limit upsert returned invalid numeric/timestamp values.');
      }

      const remaining = Math.max(0, limit - hitCount);
      const allowed = hitCount <= limit;
      const retryAfterSeconds = allowed
        ? 0
        : Math.max(1, Math.ceil((resetAtMs - serverNowMs) / 1000));

      this.maybeTriggerCleanup(executor);

      return {
        allowed,
        hitCount,
        limit,
        remaining,
        resetAtMs,
        retryAfterSeconds,
        degraded: false,
      };
    } catch (error) {
      return this.handleBackendUnavailable(scope, windowMs, limit, failureMode, error);
    }
  }

  private consumeInMemory(
    bucketKey: string,
    scope: string,
    windowMs: number,
    limit: number
  ): RateLimitDecision {
    const now = this.getMemNowMs();
    let bucket = this.memBuckets.get(bucketKey);

    if (!bucket || bucket.resetAtMs <= now) {
      bucket = {
        scope,
        hitCount: 1,
        resetAtMs: now + windowMs,
      };
      this.memBuckets.set(bucketKey, bucket);
    } else {
      bucket.hitCount += 1;
    }

    // Periodic in-memory cleanup so tests/local mode never leak memory
    this.hitsSinceCleanup += 1;
    if (this.hitsSinceCleanup >= CLEANUP_EVERY_N_HITS) {
      this.hitsSinceCleanup = 0;
      for (const [k, entry] of this.memBuckets.entries()) {
        if (entry.resetAtMs <= now) {
          this.memBuckets.delete(k);
        }
      }
    }

    const allowed = bucket.hitCount <= limit;
    const remaining = Math.max(0, limit - bucket.hitCount);
    const retryAfterSeconds = allowed ? 0 : Math.max(1, Math.ceil((bucket.resetAtMs - now) / 1000));

    return {
      allowed,
      hitCount: bucket.hitCount,
      limit,
      remaining,
      resetAtMs: bucket.resetAtMs,
      retryAfterSeconds,
      degraded: false,
    };
  }

  private maybeTriggerCleanup(executor: RateLimitQueryExecutor): void {
    // Never fire unawaited post-response background cleanup in serverless runtimes.
    // Serverless deployments run cleanup via the awaited authenticated maintenance endpoint
    // invoked by Vercel Cron (or an external scheduler).
    if (this.isServerlessRuntime()) {
      return;
    }

    this.hitsSinceCleanup += 1;
    const now = Date.now();
    const shouldRun =
      !this.cleanupInFlight &&
      (this.hitsSinceCleanup >= CLEANUP_EVERY_N_HITS ||
        now - this.lastCleanupAtMs >= CLEANUP_MIN_INTERVAL_MS);

    if (!shouldRun) return;

    this.hitsSinceCleanup = 0;
    this.lastCleanupAtMs = now;
    this.cleanupInFlight = true;

    void executor(PRUNE_EXPIRED_BUCKETS_SQL, [CLEANUP_GRACE_MS, CLEANUP_BATCH_LIMIT])
      .catch((error: unknown) => {
        const errorCode = classifyDatabaseErrorCode(error);
        console.warn(
          `[RATE_LIMIT] Opportunistic cleanup failed (non-fatal; errorCode=${errorCode}).`
        );
      })
      .finally(() => {
        this.cleanupInFlight = false;
      });
  }

  /**
   * Explicitly removes expired rate-limit rows (bounded batch) for maintenance or tests.
   */
  public async pruneExpiredBuckets(
    graceMs = 0,
    limit = CLEANUP_BATCH_LIMIT
  ): Promise<number> {
    const safeGrace = Math.max(0, Math.floor(graceMs));
    const safeLimit = Math.max(1, Math.min(10_000, Math.floor(limit)));
    const executor = this.getExecutor();

    if (!executor) {
      if (!this.isDevOrTestRuntime()) {
        throw new AppError(
          'Service temporarily unavailable. Please try again shortly.',
          503,
          'RATE_LIMIT_BACKEND_UNAVAILABLE'
        );
      }
      const cutoff = this.getMemNowMs() - safeGrace;
      let deleted = 0;
      for (const [key, entry] of this.memBuckets.entries()) {
        if (entry.resetAtMs <= cutoff) {
          this.memBuckets.delete(key);
          deleted += 1;
          if (deleted >= safeLimit) break;
        }
      }
      return deleted;
    }

    const res = await executor(PRUNE_EXPIRED_BUCKETS_SQL, [safeGrace, safeLimit]);
    return res.rowCount ?? 0;
  }

  /**
   * Executes bounded sequential batches of `pruneExpiredBuckets()` and awaits completion.
   * Designed for scheduled maintenance endpoints (e.g., Vercel Cron) so table growth stays
   * bounded while each SQL statement deletes at most `batchLimit` unlocked rows.
   */
  public async pruneExpiredBucketsBatched(options?: {
    graceMs?: number;
    batchLimit?: number;
    maxBatches?: number;
  }): Promise<PruneExpiredBucketsBatchResult> {
    const safeGraceMs = Math.max(0, Math.floor(options?.graceMs ?? CLEANUP_GRACE_MS));
    const safeBatchLimit = Math.max(
      1,
      Math.min(CLEANUP_BATCH_LIMIT, Math.floor(options?.batchLimit ?? CLEANUP_BATCH_LIMIT))
    );
    const safeMaxBatches = Math.max(
      1,
      Math.min(CLEANUP_MAX_BATCHES_PER_RUN, Math.floor(options?.maxBatches ?? CLEANUP_MAX_BATCHES_PER_RUN))
    );

    let prunedCount = 0;
    let batchesExecuted = 0;
    let lastBatchDeleted = 0;

    for (let i = 0; i < safeMaxBatches; i += 1) {
      const deleted = await this.pruneExpiredBuckets(safeGraceMs, safeBatchLimit);
      batchesExecuted += 1;
      prunedCount += deleted;
      lastBatchDeleted = deleted;
      if (deleted < safeBatchLimit) {
        break;
      }
    }

    return {
      prunedCount,
      batchesExecuted,
      hasMore: batchesExecuted >= safeMaxBatches && lastBatchDeleted >= safeBatchLimit,
    };
  }

  /**
   * Test-only utilities (strictly no-ops outside explicit development/test runtimes).
   */
  public resetForTests(): void {
    if (!this.isDevOrTestRuntime()) return;
    this.memBuckets.clear();
    this.hitsSinceCleanup = 0;
    this.lastCleanupAtMs = DistributedRateLimitStore.computeInitialCleanupTimestamp();
    this.cleanupInFlight = false;
    this.testClockOffsetMs = 0;
  }

  public setEnforceLimitsInTests(enforce: boolean): void {
    if (!this.isDevOrTestRuntime()) return;
    this.testEnforceLimits = enforce;
  }

  public setQueryExecutorForTests(executor: RateLimitQueryExecutor | null): void {
    if (executor === null) {
      this.testQueryExecutor = null;
      return;
    }
    if (!this.isTestEnv()) return;
    this.testQueryExecutor = executor;
  }

  public advanceTestClockMs(deltaMs: number): void {
    if (!this.isTestEnv()) return;
    this.testClockOffsetMs += deltaMs;
  }

  public getInMemoryBucketKeysForTests(): string[] {
    if (!this.isDevOrTestRuntime()) return [];
    return Array.from(this.memBuckets.keys());
  }
}

export const rateLimitStore = new DistributedRateLimitStore();
