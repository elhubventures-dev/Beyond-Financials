/**
 * Beyond Financials - Standalone Database Migration CLI
 * Usage: npm run db:migrate
 *
 * Uses DATABASE_URL_UNPOOLED (preferred for Neon DDL) or falls back to DATABASE_URL.
 */

import 'dotenv/config';
import { runMigrations } from './migrations';

async function main() {
  const result = await runMigrations();
  console.log(
    `[DB:MIGRATE] Complete. Applied: ${result.applied.length} (${result.applied.join(', ') || 'none'}). Already present: ${result.alreadyApplied.length}.`
  );
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : 'Migration failed.';
  console.error(`[DB:MIGRATE] Error: ${message}`);
  process.exit(1);
});
