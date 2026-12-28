// Brings the database up to date. Safe to run any number of times.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import postgres from 'postgres';
import { databaseUrl } from '../src/server/database-url.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../db/migrations');

/** Encrypted, unless the database is on this same computer. */
export const connect = url => postgres(url, { prepare: false, max: 1, onnotice: () => {}, ssl: /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(url).hostname) ? false : 'require' });

export async function migrate(url) {
  const sql = connect(url);
  try {
    await sql.unsafe('create schema if not exists app; create table if not exists app.migrations (name text primary key, at timestamptz not null default now()); alter table app.migrations enable row level security;');
    for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
      const ran = await sql.begin(async tx => {
        await tx`select pg_advisory_xact_lock(4227601)`;
        if ((await tx`select 1 from app.migrations where name = ${name}`).length) return false;
        await tx.unsafe(fs.readFileSync(path.join(dir, name), 'utf8'));
        await tx`insert into app.migrations (name) values (${name})`;
        return true;
      });
      if (ran) console.log(`Applied ${name}`);
    }
  } finally { await sql.end(); }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.loadEnvFile('.env.local'); } catch { /* the host sets the variables */ }
  const url = databaseUrl(process.env.DATABASE_URL, process.env.DATABASE_PASSWORD);
  if (url) { await migrate(url); console.log('Database is up to date.'); }
  else if (process.argv.includes('--if-configured')) console.log('The database is not connected yet, so the database was left alone.');
  else { console.error('Set DATABASE_URL (and DATABASE_PASSWORD) first.'); process.exit(1); }
}
