import 'dotenv/config';
import { defineConfig } from 'prisma/config';

/**
 * All eSeva tables live in their own Postgres schema (default "eseva", DB_SCHEMA to change),
 * so they never clash with tables other tools create in "public" (DECISIONS.md D27).
 */
function withSchema(url: string | undefined) {
  if (!url) return '';
  const u = new URL(url);
  u.searchParams.set('schema', process.env.DB_SCHEMA || 'eseva');
  return u.toString();
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Not required for `prisma generate` (e.g. during a Vercel build without a database yet)
    url: withSchema(process.env.DATABASE_URL),
  },
});
