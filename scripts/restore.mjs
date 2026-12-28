// Puts a nightly backup into an EMPTY database.
//   BACKUP_KEY=... DATABASE_URL=... node scripts/restore.mjs marks-2026-12-28.backup
import { createDecipheriv, createHash } from 'node:crypto';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { databaseUrl } from '../src/server/database-url.mjs';
import { connect, migrate } from './migrate.mjs';

try { process.loadEnvFile('.env.local'); } catch { /* variables may come from the shell */ }
const [file] = process.argv.slice(2), key = process.env.BACKUP_KEY, url = databaseUrl(process.env.DATABASE_URL, process.env.DATABASE_PASSWORD);
if (!file || !key || !url) { console.error('Usage: BACKUP_KEY=... DATABASE_URL=... node scripts/restore.mjs <file>'); process.exit(1); }

const raw = fs.readFileSync(file);
if (raw.subarray(0, 6).toString() !== 'MARKS1') { console.error('This is not a backup made by the platform.'); process.exit(1); }
const open = createDecipheriv('aes-256-gcm', createHash('sha256').update(key).digest(), raw.subarray(6, 18));
open.setAuthTag(raw.subarray(18, 34));
let backup;
try { backup = JSON.parse(gunzipSync(Buffer.concat([open.update(raw.subarray(34)), open.final()]))); }
catch { console.error('The backup could not be opened. The key is wrong, or the file is damaged.'); process.exit(1); }

await migrate(url);
const sql = connect(url);
const [{ n }] = await sql`select count(*)::int as n from app.users`;
if (n) { console.error('This database already has accounts in it. Restore into an empty one.'); await sql.end(); process.exit(1); }
await sql.begin(async tx => {
  // The history comes from the backup, so it is not written a second time.
  await tx`alter table app.marks disable trigger marks_log`;
  for (const [table, rows] of Object.entries(backup.tables)) {
    for (let i = 0; i < rows.length; i += 500)
      await tx.unsafe(`insert into app.${table} overriding system value select * from jsonb_populate_recordset(null::app.${table}, $1::text::jsonb)`, [`[${rows.slice(i, i + 500).join(',')}]`]);
    const [{ n: now }] = await tx.unsafe(`select count(*)::int as n from app.${table}`);
    if (now !== rows.length) throw new Error(`${table}: ${rows.length} rows in the backup, ${now} restored`);
    console.log(`${table}: ${now}`);
  }
  await tx`alter table app.marks enable trigger marks_log`;
  for (const t of ['mark_history', 'audit']) await tx.unsafe(`select setval(pg_get_serial_sequence('app.${t}', 'id'), coalesce((select max(id) from app.${t}), 0) + 1, false)`);
});
await sql.end();
console.log(`Restored the backup of ${backup.at}.`);
