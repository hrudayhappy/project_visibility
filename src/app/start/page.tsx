import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Door } from '@/components/door';
import { StartForm } from '@/components/forms';
import { db } from '@/server/db';
import { env } from '@/server/env';

export const metadata: Metadata = { title: 'Set up' };
export const dynamic = 'force-dynamic';
export default async function Page() {
  if (!env.databaseUrl) redirect('/login');
  if ((await db()`select 1 from app.users limit 1`).length) redirect('/login');
  return <Door><StartForm /></Door>;
}
