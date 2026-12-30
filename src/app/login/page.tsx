import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { Door } from '@/components/door';
import { SignInForm } from '@/components/forms';
import { currentUser } from '@/server/auth';
import { db } from '@/server/db';
import { env } from '@/server/env';

export const metadata: Metadata = { title: 'Sign in' };
export default async function Page() {
  await connection(); // Decided on every visit, not once when the site is built.
  if (!env.databaseUrl) return <Door><div className="inner"><h1>Almost there</h1><p>The site is running, but it has no database yet. Add DATABASE_URL and DATABASE_PASSWORD on the host, then deploy again.</p></div></Door>;
  if (await currentUser()) redirect('/');
  if (!(await db()`select 1 from app.users limit 1`).length) redirect('/start');
  return <Door><SignInForm /></Door>;
}
