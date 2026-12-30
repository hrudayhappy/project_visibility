'use client';
import Link from 'next/link';
import { useState } from 'react';
import { choosePassword, firstAccount, forgotPassword, signInAction } from '@/app/actions/account';
import { ErrorText, Field, useAct } from './ui';

const read = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
// A full page load, so nothing from the page before is left in memory.
const enter = () => window.location.replace(new URL('/', window.location.href));

export function SignInForm() {
  const { busy, error, act } = useAct();
  return <form onSubmit={e => { const d = read(e); act(() => signInAction(d), enter); }}>
    <h1>Sign in</h1>
    <Field label="Email"><input className="input" name="email" type="email" autoComplete="username" required autoFocus /></Field>
    <Field label="Password"><input className="input" name="password" type="password" autoComplete="current-password" required /></Field>
    <ErrorText>{error}</ErrorText>
    <button className="btn" disabled={busy}>{busy ? 'Signing in' : 'Sign in'}</button>
    <p className="soft small"><Link href="/forgot">Forgot your password?</Link></p>
  </form>;
}

export function ForgotForm() {
  const { busy, error, act } = useAct(), [sent, setSent] = useState(false);
  if (sent) return <div className="inner"><h1>Check your inbox</h1><p>If that address has an account, a link to choose a new password is on its way. It works for one hour.</p><Link className="btn" href="/login">Back to sign in</Link></div>;
  return <form onSubmit={e => { const d = read(e); act(() => forgotPassword(d), () => setSent(true)); }}>
    <div className="stack tight"><h1>Forgot your password?</h1><p className="soft">We will email you a link to choose a new one.</p></div>
    <Field label="Email"><input className="input" name="email" type="email" autoComplete="username" required autoFocus /></Field>
    <ErrorText>{error}</ErrorText>
    <button className="btn" disabled={busy}>{busy ? 'Sending' : 'Send the link'}</button><p className="soft small"><Link href="/login">Back to sign in</Link></p>
  </form>;
}

function NewPassword() {
  const [show, setShow] = useState(false);
  return <><Field label="Choose a password" hint="At least 10 characters. A short sentence works well."><input className="input" name="password" type={show ? 'text' : 'password'} autoComplete="new-password" minLength={10} required /></Field>
    <label className="check"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} />Show the password</label></>;
}
export function WelcomeForm({ token, name, email }: { token: string; name: string; email: string }) {
  const { busy, error, act } = useAct();
  return <form onSubmit={e => { const d = read(e); act(() => choosePassword({ ...d, token }), enter); }}>
    <div className="stack tight"><h1>Welcome, {name}</h1><p className="soft">You sign in as {email}.</p></div>
    <input type="hidden" name="username" autoComplete="username" value={email} readOnly /><NewPassword /><ErrorText>{error}</ErrorText>
    <button className="btn" disabled={busy}>{busy ? 'One moment' : 'Save and open the platform'}</button>
  </form>;
}
export function StartForm() {
  const { busy, error, act } = useAct();
  return <form onSubmit={e => { const d = read(e); act(() => firstAccount(d), enter); }}>
    <div className="stack tight"><h1>Set up the platform</h1><p className="soft">This first account runs the platform and adds professors. It cannot open anyone’s marks.</p></div>
    <Field label="Setup code" hint="The BACKUP_KEY you chose when you put the site online."><input className="input" name="code" type="password" autoComplete="off" required autoFocus /></Field>
    <Field label="Your name"><input className="input" name="name" autoComplete="name" required /></Field><Field label="Your email"><input className="input" name="email" type="email" autoComplete="username" required /></Field>
    <NewPassword /><ErrorText>{error}</ErrorText><button className="btn" disabled={busy}>{busy ? 'One moment' : 'Create the account'}</button>
  </form>;
}
