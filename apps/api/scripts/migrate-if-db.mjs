/**
 * Vercel build step:
 *  1. apply pending migrations when a database is configured (direct connection, not the pooler);
 *  2. on preview builds with SEED_ON_BUILD=true, run the idempotent seed so testers get demo data.
 * Skips (without failing) when DATABASE_URL is missing, e.g. before Neon is connected.
 */
import { spawnSync } from 'node:child_process';

const pooled = process.env.DATABASE_URL;
if (!pooled) {
  console.log('DATABASE_URL not set – skipping migrations and seed.');
  process.exit(0);
}
// Neon: migrations need a direct connection (advisory locks do not work through the pooler)
const direct = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || pooled;
const env = { ...process.env, DATABASE_URL: direct };
const run = (args) => spawnSync('npx', ['--no-install', ...args], { stdio: 'inherit', env, shell: process.platform === 'win32' });

const migrate = run(['prisma', 'migrate', 'deploy']);
if (migrate.status !== 0) process.exit(migrate.status ?? 1);

if (process.env.SEED_ON_BUILD === 'true' && process.env.VERCEL_ENV !== 'production') {
  console.log(`Seeding (SEED_DEMO=${process.env.SEED_DEMO ?? 'false'})…`);
  const seed = run(['tsx', 'prisma/seed.ts']);
  if (seed.status !== 0) process.exit(seed.status ?? 1);
}
