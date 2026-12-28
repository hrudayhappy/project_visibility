import 'server-only';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { db } from './db';

/** In the order they must be put back. Sessions, links and sign-in attempts are left out on purpose. */
export const TABLES = ['users', 'courses', 'course_members', 'sections', 'students', 'groups', 'exams', 'marks', 'mark_history', 'sends', 'messages', 'audit'] as const;

/** Everything in the database, compressed and locked with BACKUP_KEY. scripts/restore.mjs opens it. */
export async function makeBackup(key: string): Promise<{ data: Buffer; rows: number }> {
  const tables: Record<string, unknown[]> = {};
  await db().begin('isolation level repeatable read read only', async tx => {
    // Postgres writes each row as JSON itself, so nothing is lost on the way through JavaScript.
    for (const t of TABLES) tables[t] = (await tx`select to_jsonb(x)::text as r from ${tx(`app.${t}`)} x`).map(r => r.r);
  });
  const plain = gzipSync(JSON.stringify({ version: 1, at: new Date().toISOString(), tables }));
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', createHash('sha256').update(key).digest(), iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return { data: Buffer.concat([Buffer.from('MARKS1'), iv, cipher.getAuthTag(), body]), rows: Object.values(tables).reduce((n, t) => n + t.length, 0) };
}
