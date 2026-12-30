import 'server-only';
import { db } from './db';
import { env } from './env';

/** The addresses a "could not be delivered" report is about. */
export function failedAddresses(raw: string): string[] {
  const found = [...raw.matchAll(/^(?:X-Failed-Recipients|Final-Recipient):\s*(?:rfc822;\s*)?(.+)$/gim)].flatMap(m => m[1].split(',')).map(s => s.trim().replace(/[<>]/g, '').toLowerCase()).filter(s => s.includes('@'));
  // A delay notice is not a failure: the mail server is still trying.
  if (/^Action:\s*delayed/im.test(raw) && !/^Action:\s*failed/im.test(raw)) return [];
  return [...new Set(found)];
}

/**
 * Gmail accepts every mail and reports a wrong address minutes later, as a mail to the sender.
 * This reads those reports and marks the students they are about.
 */
export async function readBounces(): Promise<number> {
  if (!env.mail.ready || env.mail.host === 'localhost') return 0;
  const { ImapFlow } = await import('imapflow');
  const box = new ImapFlow({ host: env.mail.imapHost, port: 993, secure: true, logger: false, auth: { user: env.mail.user!, pass: env.mail.password! }, socketTimeout: 20_000 });
  let marked = 0;
  await box.connect();
  try {
    const lock = await box.getMailboxLock('INBOX');
    try {
      const since = new Date(Date.now() - 3 * 86400_000);
      const ids = (await box.search({ since, or: [{ from: 'mailer-daemon' }, { from: 'postmaster' }] }, { uid: true })) || [];
      for (const uid of ids.slice(-200)) {
        const m = await box.fetchOne(String(uid), { source: true, internalDate: true }, { uid: true });
        if (!m || !m.source) continue;
        const at = m.internalDate ? new Date(m.internalDate) : new Date();
        for (const email of failedAddresses(m.source.toString('utf8'))) {
          const done = await db()`update app.messages set status = 'bounced', error = 'This address does not exist or did not accept the email.' where id in (
            select m.id from app.messages m join app.sends s on s.id = m.send_id where lower(m.email) = ${email} and m.status = 'sent' and not s.practice and m.sent_at between ${at}::timestamptz - interval '3 days' and ${at}::timestamptz + interval '1 minute') returning 1`;
          marked += done.length;
        }
      }
    } finally { lock.release(); }
  } finally { await box.logout().catch(() => {}); }
  return marked;
}
