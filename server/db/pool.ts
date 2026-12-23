/**
 * Beyond Financials - PostgreSQL Connection Pool & Transaction Foundation
 *
 * - Reads DATABASE_URL (pooled, e.g. Neon PgBouncer) for runtime queries
 * - Uses DATABASE_URL_UNPOOLED for DDL schema migrations
 * - Enforces TLS/SSL on remote PostgreSQL connections
 * - Provides parameterized query & ACID transaction helpers ready for KYC & ledger modules
 * - Never logs connection strings, passwords, or raw driver credentials
 */

import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { buildSslConfig, runMigrations, runMigrationsWithClient } from './migrations';

let pool: Pool | null = null;
let schemaReadyPromise: Promise<void> | null = null;

function resolveRuntimeDatabaseUrl(): string {
  return (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim();
}

/**
 * Returns true when a persistent PostgreSQL database should be used.
 * In automated unit/integration tests (NODE_ENV=test), defaults to in-memory
 * unless TEST_USE_DATABASE=true is explicitly set.
 */
export function isDatabaseConfigured(): boolean {
  if (process.env.NODE_ENV === 'test' && process.env.TEST_USE_DATABASE !== 'true') {
    return false;
  }
  return resolveRuntimeDatabaseUrl().length > 0;
}

/**
 * Lazily creates and returns the shared PostgreSQL connection pool.
 */
export function getPool(): Pool {
  if (pool) return pool;

  const connectionString = resolveRuntimeDatabaseUrl();
  if (!connectionString) {
    throw new Error('PostgreSQL DATABASE_URL is not configured.');
  }

  pool = new Pool({
    connectionString,
    ssl: buildSslConfig(connectionString),
    max: process.env.VERCEL ? 5 : 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: Boolean(process.env.VERCEL),
  });

  pool.on('error', () => {
    // Log generic message only; never print raw connection parameters.
    console.error('[DB] Unexpected idle PostgreSQL client error.');
  });

  return pool;
}

/**
 * Ensures all versioned SQL migrations have been applied once per process lifecycle.
 * Safe across concurrent cold starts via PostgreSQL advisory lock.
 */
export async function ensureSchemaReady(): Promise<void> {
  if (!isDatabaseConfigured()) return;

  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const hasUnpooled = Boolean(
        (process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || '').trim()
      );
      if (hasUnpooled) {
        await runMigrations();
      } else {
        const client = await getPool().connect();
        try {
          await runMigrationsWithClient(client);
        } finally {
          client.release();
        }
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }

  await schemaReadyPromise;
}

/**
 * Executes a parameterized SQL query against the shared pool.
 */
export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: readonly unknown[] = []
): Promise<QueryResult<T>> {
  await ensureSchemaReady();
  return getPool().query<T>(text, params as unknown[]);
}

export type TransactionIsolation = 'READ COMMITTED' | 'REPEATABLE READ' | 'SERIALIZABLE';

const VALID_ISOLATIONS: ReadonlySet<TransactionIsolation> = new Set([
  'READ COMMITTED',
  'REPEATABLE READ',
  'SERIALIZABLE',
]);

/**
 * Executes a callback inside an ACID PostgreSQL transaction with automatic commit/rollback.
 * Supports SERIALIZABLE isolation for future double-entry ledger postings.
 */
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
  options?: { isolationLevel?: TransactionIsolation }
): Promise<T> {
  await ensureSchemaReady();
  const client = await getPool().connect();
  try {
    const isolation = options?.isolationLevel;
    if (isolation && VALID_ISOLATIONS.has(isolation)) {
      await client.query(`BEGIN ISOLATION LEVEL ${isolation}`);
    } else {
      await client.query('BEGIN');
    }

    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export interface DatabaseHealthStatus {
  configured: boolean;
  mode: 'postgresql' | 'memory';
  connected: boolean;
  latencyMs?: number;
}

/**
 * Checks PostgreSQL connectivity without exposing connection details or raw errors.
 */
export async function checkDatabaseHealth(): Promise<DatabaseHealthStatus> {
  if (!isDatabaseConfigured()) {
    return {
      configured: false,
      mode: 'memory',
      connected: true,
    };
  }

  const startedAt = Date.now();
  try {
    await ensureSchemaReady();
    await getPool().query('SELECT 1');
    return {
      configured: true,
      mode: 'postgresql',
      connected: true,
      latencyMs: Date.now() - startedAt,
    };
  } catch {
    return {
      configured: true,
      mode: 'postgresql',
      connected: false,
      latencyMs: Date.now() - startedAt,
    };
  }
}

/**
 * Gracefully drains and closes the connection pool.
 */
export async function closePool(): Promise<void> {
  schemaReadyPromise = null;
  if (pool) {
    const current = pool;
    pool = null;
    await current.end();
  }
}
