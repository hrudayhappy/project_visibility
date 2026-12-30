import type { Metadata } from 'next';
import { NameForm, PasswordForm } from '@/components/password-form';
import { requireUser } from '@/server/auth';

export const metadata: Metadata = { title: 'Account' };
export default async function Page() {
  const u = await requireUser();
  return <div style={{ maxWidth: 560 }}><div className="top"><div><h1>{u.name}</h1><p className="soft">{u.email}</p></div></div><div className="stack"><NameForm name={u.name} /><PasswordForm /></div></div>;
}
