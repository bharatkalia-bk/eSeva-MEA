/**
 * Vercel build step: apply pending migrations when a database is configured.
 * Skips (without failing) when DATABASE_URL is missing, e.g. before Neon is connected.
 */
import { spawnSync } from 'node:child_process';

if (!process.env.DATABASE_URL) {
  console.log('DATABASE_URL not set – skipping prisma migrate deploy.');
  process.exit(0);
}
const r = spawnSync('npx', ['--no-install', 'prisma', 'migrate', 'deploy'], { stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(r.status ?? 1);
