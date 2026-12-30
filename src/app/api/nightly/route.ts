import { createHash, timingSafeEqual } from 'node:crypto';
import { makeBackup } from '@/server/backup';
import { readBounces } from '@/server/bounces';
import { db } from '@/server/db';
import { env } from '@/server/env';
import { sendMail } from '@/server/mailer';
import { work } from '@/server/sends';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

/** Once a day: finish sends held over by the daily limit, read bounce reports, keep a backup, tidy up. */
export async function GET(req: Request) {
  if (!env.cronSecret || !same(req.headers.get('authorization') ?? '', `Bearer ${env.cronSecret}`)) return new Response('Not allowed', { status: 401 });
  const report: Record<string, unknown> = {}, until = Date.now() + 200_000;
  const step = async (name: string, fn: () => Promise<unknown>) => { try { report[name] = await fn(); } catch (e) { console.error(name, e); report[name] = 'failed'; } };

  await step('backup', async () => {
    if (!env.backupKey || !env.backupTo || !env.mail.ready) return 'not set up';
    const { data, rows } = await makeBackup(env.backupKey), day = new Date().toISOString().slice(0, 10);
    if (data.length > 18_000_000) throw new Error('The backup is too large to email.');
    await sendMail({ to: env.backupTo, subject: `Marks platform backup ${day}`, text: `${rows} rows, encrypted. Keep this email. To open it you need the BACKUP_KEY and scripts/restore.mjs.`, html: `<p>${rows} rows, encrypted. Keep this email. To open it you need the BACKUP_KEY and scripts/restore.mjs.</p>`, attachments: [{ filename: `marks-${day}.backup`, content: data }] });
    return `${rows} rows, ${Math.ceil(data.length / 1024)} KB`;
  });
  await step('bounces', readBounces);
  await step('sends', async () => {
    const waiting = await db()`update app.sends set status = 'sending', note = null where status in ('sending', 'paused') and created_at > now() - interval '3 days' returning id, created_at`;
    for (const s of waiting.sort((a, b) => a.created_at - b.created_at)) if (Date.now() < until) await work(s.id, until);
    return waiting.length;
  });
  await step('tidy', async () => {
    await db()`delete from app.sessions where expires_at < now()`;
    await db()`delete from app.links where expires_at < now() - interval '30 days'`;
    await db()`delete from app.login_attempts where at < now() - interval '1 day'`;
    return 'ok';
  });
  return Response.json(report, { status: Object.values(report).includes('failed') ? 500 : 200 });
}
