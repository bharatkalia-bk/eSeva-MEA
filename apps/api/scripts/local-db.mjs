/**
 * Local PostgreSQL 16 without Docker (development and tests only).
 *   npm run db:local -w @eseva/api   →  postgresql://eseva:eseva@localhost:5433/eseva
 *
 * Uses the binaries from the `embedded-postgres` package. Set LOCAL_PG_HOME to a short folder
 * (e.g. C:\pg) if the project path is long: Postgres tools fail beyond Windows' 260-character limit,
 * so the binaries are copied there first. Data goes to LOCAL_PG_HOME/data (or apps/api/.pgdata).
 * Ctrl+C stops the server.
 */
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const platformPkg = { win32: '@embedded-postgres/windows-x64', darwin: `@embedded-postgres/darwin-${process.arch === 'arm64' ? 'arm64' : 'x64'}`, linux: '@embedded-postgres/linux-x64' }[process.platform];
// The package does not export package.json, so walk up from its entry file to the folder holding native/
let pkgRoot = path.dirname(require.resolve(platformPkg));
while (!existsSync(path.join(pkgRoot, 'native')) && path.dirname(pkgRoot) !== pkgRoot) pkgRoot = path.dirname(pkgRoot);
const pkgNative = path.join(pkgRoot, 'native');

const home = process.env.LOCAL_PG_HOME;
let native = pkgNative;
if (home) {
  native = path.join(home, 'native');
  if (!existsSync(path.join(native, 'bin'))) {
    console.log(`Copying Postgres binaries to ${native} …`);
    cpSync(pkgNative, native, { recursive: true });
  }
}
const exe = (name) => path.join(native, 'bin', process.platform === 'win32' ? `${name}.exe` : name);
const dataDir = home ? path.join(home, 'data') : fileURLToPath(new URL('../.pgdata', import.meta.url));
const port = String(process.env.LOCAL_DB_PORT ?? 5433);

if (!existsSync(path.join(dataDir, 'PG_VERSION'))) {
  mkdirSync(dataDir, { recursive: true });
  const pw = path.join(tmpdir(), `eseva-pg-${process.pid}`);
  writeFileSync(pw, 'eseva');
  const r = spawnSync(exe('initdb'), [`--pgdata=${dataDir}`, '--auth=password', '--username=eseva', `--pwfile=${pw}`, '--encoding=UTF8', '--lc-messages=C'], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const server = spawn(exe('postgres'), ['-D', dataDir, '-p', port, '-h', 'localhost'], { stdio: ['ignore', 'inherit', 'inherit'] });

// Create the database once the server accepts connections
const pg = await import('pg');
for (let i = 0; i < 40; i++) {
  const client = new pg.default.Client({ connectionString: `postgresql://eseva:eseva@localhost:${port}/postgres` });
  try {
    await client.connect();
    const exists = await client.query("select 1 from pg_database where datname = 'eseva'");
    if (!exists.rowCount) await client.query('create database eseva');
    await client.end();
    console.log(`Local Postgres ready: postgresql://eseva:eseva@localhost:${port}/eseva`);
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 500));
  }
}

const stop = () => server.kill('SIGINT');
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
server.on('exit', (code) => process.exit(code ?? 0));
