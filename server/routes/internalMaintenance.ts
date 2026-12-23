/**
 * Beyond Financials - Authenticated Internal Maintenance Routes
 *
 * Narrowly scoped operational maintenance endpoint strictly for bounded pruning
 * of expired PostgreSQL rate-limit buckets (`rate_limit_buckets`).
 *
 * Security & Serverless Guarantees:
 * - Authentication policy: accepts an `Authorization: Bearer <secret>` header matching
 *   either configured secret — `CRON_SECRET` (sent automatically by Vercel Cron) or
 *   `RATE_LIMIT_CLEANUP_SECRET` (for an independently configured external scheduler).
 *   When both environment variables are configured with different values, BOTH are
 *   accepted without precedence so Vercel Cron and external schedulers do not conflict.
 * - All configured secrets are checked in constant time via SHA-256 + `crypto.timingSafeEqual`
 *   without short-circuiting.
 * - Never accepts cookies, query-string tokens, request-body tokens, or `ADMIN_API_KEY`.
 * - Fails closed (`503 MAINTENANCE_UNCONFIGURED`) when neither secret is configured or when
 *   any configured maintenance secret is shorter than 16 characters.
 * - Ignores client-supplied query/body parameters and executes only bounded server-controlled
 *   `rateLimitStore.pruneExpiredBucketsBatched()` (which calls `pruneExpiredBuckets()`).
 * - Awaits cleanup completion before responding (safe for Vercel Serverless & Cron).
 * - Never logs secrets, headers, comparison details, SQL, or raw database error messages;
 *   only logs allowlisted codes.
 */

import crypto from 'crypto';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { AppError } from '../middleware/errorHandler';
import {
  CLEANUP_BATCH_LIMIT,
  CLEANUP_GRACE_MS,
  CLEANUP_MAX_BATCHES_PER_RUN,
  classifyDatabaseErrorCode,
  rateLimitStore,
} from '../services/rateLimitStore';

export const internalMaintenanceRouter = Router();

const MIN_MAINTENANCE_SECRET_LENGTH = 16;

function resolveConfiguredMaintenanceSecrets(): {
  secrets: string[];
  misconfigured: boolean;
} {
  const configuredCandidates = [
    process.env.CRON_SECRET?.trim(),
    process.env.RATE_LIMIT_CLEANUP_SECRET?.trim(),
  ].filter((value): value is string => Boolean(value));

  if (configuredCandidates.length === 0) {
    return { secrets: [], misconfigured: false };
  }

  // Fail closed if ANY configured maintenance secret does not meet minimum strength.
  if (configuredCandidates.some((candidate) => candidate.length < MIN_MAINTENANCE_SECRET_LENGTH)) {
    return { secrets: [], misconfigured: true };
  }

  return { secrets: configuredCandidates, misconfigured: false };
}

function readBearerSecret(req: Request): string {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string') return '';
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  return match ? match[1] : '';
}

function matchesAnyConfiguredSecretConstantTime(
  provided: string,
  expectedSecrets: readonly string[]
): boolean {
  const providedDigest = crypto.createHash('sha256').update(provided, 'utf8').digest();
  let matched = false;
  for (const expected of expectedSecrets) {
    const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest();
    if (crypto.timingSafeEqual(providedDigest, expectedDigest)) {
      matched = true;
    }
  }
  return matched;
}

function maintenanceSecretAuthMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('Cache-Control', 'no-store');

  const { secrets, misconfigured } = resolveConfiguredMaintenanceSecrets();
  if (secrets.length === 0) {
    if (misconfigured) {
      console.error(
        '[RATE_LIMIT] Maintenance endpoint rejected: a configured maintenance secret does not meet minimum length requirement.'
      );
    }
    return next(
      new AppError(
        'Internal maintenance endpoint is not configured.',
        503,
        'MAINTENANCE_UNCONFIGURED'
      )
    );
  }

  const provided = readBearerSecret(req);
  if (!provided || !matchesAnyConfiguredSecretConstantTime(provided, secrets)) {
    return next(
      new AppError(
        'Unauthorized internal maintenance request.',
        401,
        'MAINTENANCE_UNAUTHORIZED'
      )
    );
  }

  return next();
}

async function handleRateLimitPrune(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await rateLimitStore.pruneExpiredBucketsBatched({
      graceMs: CLEANUP_GRACE_MS,
      batchLimit: CLEANUP_BATCH_LIMIT,
      maxBatches: CLEANUP_MAX_BATCHES_PER_RUN,
    });

    console.info(
      `[RATE_LIMIT] Maintenance cleanup completed (pruned=${result.prunedCount}, batches=${result.batchesExecuted}, hasMore=${result.hasMore}).`
    );

    res.status(200).json({
      success: true,
      message: 'Expired rate-limit buckets pruned.',
      data: {
        prunedCount: result.prunedCount,
        batchesExecuted: result.batchesExecuted,
        hasMore: result.hasMore,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    const errorCode = classifyDatabaseErrorCode(error);
    console.error(
      `[RATE_LIMIT] Maintenance cleanup failed (errorCode=${errorCode}).`
    );
    return next(
      new AppError(
        'Service temporarily unavailable. Please try again shortly.',
        503,
        'RATE_LIMIT_BACKEND_UNAVAILABLE'
      )
    );
  }
}

// Vercel Cron invokes configured paths with HTTP GET + `Authorization: Bearer <CRON_SECRET>`.
// POST is also supported for external schedulers and ops automation.
internalMaintenanceRouter.get(
  '/rate-limits/prune',
  maintenanceSecretAuthMiddleware,
  handleRateLimitPrune
);
internalMaintenanceRouter.post(
  '/rate-limits/prune',
  maintenanceSecretAuthMiddleware,
  handleRateLimitPrune
);
