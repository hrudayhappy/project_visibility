import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { People } from '@/components/people';
import { requireUser } from '@/server/auth';
import { db } from '@/server/db';
import { env } from '@/server/env';

export const metadata: Metadata = { title: 'People' };
export default async function Page() {
  const me = await requireUser();
  if (me.role !== 'admin') notFound();
  const rows = await db()`select u.id, u.name, u.email, u.role, u.active, u.last_login_at is null as waiting, u.practice_since is not null as own, (select count(*)::int from app.course_members m where m.user_id = u.id) as courses from app.users u order by u.role = 'ta', u.name`;
  const setup = [
    { ok: env.mail.ready, text: env.mail.ready ? `Emails go out from ${env.mail.from}` : 'The sending mailbox is not connected (MAIL_USER and MAIL_PASSWORD)' },
    { ok: env.mail.live, text: env.mail.live ? 'Students receive emails' : 'Practice mode: every email goes to whoever pressed send (MAIL_LIVE switches this off)' },
    { ok: true, text: `When someone gets a login on the sign-in page, ${env.ownerEmail ?? 'every administrator'} is told by email` },
    { ok: !!env.backupKey && env.mail.ready && !!env.cronSecret, text: env.backupKey && env.mail.ready && env.cronSecret ? `An encrypted backup is emailed to ${env.backupTo} every night` : 'Nightly backups are not switched on (BACKUP_KEY and CRON_SECRET)' },
  ];
  return <People people={rows.map(r => ({ ...r })) as never} me={me.id} setup={setup} />;
}
