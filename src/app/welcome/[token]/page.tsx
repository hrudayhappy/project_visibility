import type { Metadata } from 'next';
import Link from 'next/link';
import { Door } from '@/components/door';
import { WelcomeForm } from '@/components/forms';
import { readLink } from '@/server/auth';

export const metadata: Metadata = { title: 'Welcome', referrer: 'no-referrer' };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, u = await readLink(token);
  return <Door>{u ? <WelcomeForm token={token} name={u.name} email={u.email} /> : <div className="inner"><h1>This link no longer works</h1><p>It has expired or was already used. Ask for a new one, or sign in if you have already chosen a password.</p><Link className="btn" href="/login">Go to sign in</Link></div>}</Door>;
}
