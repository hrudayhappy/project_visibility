'use client';
import { useRouter } from 'next/navigation';
import { changeName, changePassword } from '@/app/actions/account';
import { ErrorText, Field, useAct, useToast } from './ui';

export function NameForm({ name }: { name: string }) {
  const { busy, error, act } = useAct(), toast = useToast(), router = useRouter();
  return <form method="post" className="card stack" onSubmit={e => { e.preventDefault(); void act(() => changeName(Object.fromEntries(new FormData(e.currentTarget))), () => { toast('Name changed'); router.refresh(); }); }}>
    <div><h2>Your name</h2><p className="soft">As students see it in their emails, for example Prof. A. Sharma.</p></div>
    <Field label="Name"><input className="input" name="name" autoComplete="name" required minLength={2} maxLength={100} defaultValue={name} /></Field>
    <ErrorText>{error}</ErrorText><div><button className="btn" disabled={busy}>Save name</button></div></form>;
}
export function PasswordForm() {
  const { busy, error, act } = useAct(), toast = useToast();
  return <form method="post" className="card stack" onSubmit={e => { e.preventDefault(); const form = e.currentTarget; void act(() => changePassword(Object.fromEntries(new FormData(form))), () => { form.reset(); toast('Password changed'); }); }}>
    <div><h2>Change your password</h2><p className="soft">You will be signed out everywhere else.</p></div>
    <Field label="Current password"><input className="input" name="old" type="password" autoComplete="current-password" required /></Field><Field label="New password" hint="At least 10 characters"><input className="input" name="next" type="password" autoComplete="new-password" minLength={10} required /></Field>
    <ErrorText>{error}</ErrorText><div><button className="btn" disabled={busy}>Change password</button></div></form>;
}
