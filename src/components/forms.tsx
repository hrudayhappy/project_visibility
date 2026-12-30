'use client';
import { KeyRound } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { askForLogin, choosePassword, firstAccount, forgotPassword, signInAction } from '@/app/actions/account';
import { Dialog, ErrorText, Field, useAct } from './ui';

// Every form here is "post", so a press before the page has loaded its code never puts a password in the address bar.
const read = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
// A full page load, so nothing from the page before is left in memory.
const enter = () => window.location.replace(new URL('/', window.location.href));

/** Someone new types their email address, and their login details arrive there. */
function GetLogin({ onClose }: { onClose: (email: string) => void }) {
  const { busy, error, act } = useAct(), [email, setEmail] = useState(''), [sent, setSent] = useState(false), close = () => onClose(sent ? email.trim() : '');
  if (sent) return <Dialog title="Check your inbox" onClose={close} footer={<button className="btn" autoFocus onClick={close}>Back to sign in</button>}>
    <div className="stack" role="status"><p>We have emailed <b className="break">{email.trim()}</b>. Everything you need to sign in is in there.</p><p className="soft">Nothing after a few minutes? Look in your spam folder, and check that the address above is right.</p></div></Dialog>;
  return <Dialog title="Get your login" sub="For professors. Students need no login, their marks come by email." onClose={close} locked={busy} footer={<button className="btn orange" form="get-login" disabled={busy}>{busy ? 'Sending' : 'Email me my login'}</button>}>
    <form id="get-login" className="stack" onSubmit={e => { e.preventDefault(); void act(() => askForLogin({ email }), () => setSent(true)); }}>
      <Field label="Your email ID" hint="Your login details go only to this address. The person who runs the platform is told that you joined, not what your password is."><input className="input" type="email" autoComplete="email" required data-first value={email} onChange={e => setEmail(e.target.value)} /></Field><ErrorText>{error}</ErrorText>
    </form></Dialog>;
}

export function SignInForm() {
  const { busy, error, act } = useAct(), [asking, setAsking] = useState(false), box = useRef<HTMLInputElement>(null);
  return <><form method="post" onSubmit={e => { const d = read(e); act(() => signInAction(d), enter); }}>
    <h1>Sign in</h1>
    <Field label="Email"><input className="input" name="email" type="email" autoComplete="username" required autoFocus ref={box} /></Field>
    <Field label="Password"><input className="input" name="password" type="password" autoComplete="current-password" required /></Field>
    <ErrorText>{error}</ErrorText>
    <button className="btn" disabled={busy}>{busy ? 'Signing in' : 'Sign in'}</button>
    <p className="soft small"><Link href="/forgot">Forgot your password?</Link></p>
    <div className="newcomer"><p><b>New here?</b><span className="soft small">It takes a minute.</span></p><button type="button" className="btn orange" onClick={() => setAsking(true)}><KeyRound size={19} />Get your login</button></div>
  </form>
    {asking && <GetLogin onClose={email => { setAsking(false); if (email && box.current) box.current.value = email; }} />}</>;
}

export function ForgotForm() {
  const { busy, error, act } = useAct(), [sent, setSent] = useState(false);
  if (sent) return <div className="inner"><h1>Check your inbox</h1><p>If that address has an account, a link to choose a new password is on its way. It works for one hour.</p><Link className="btn" href="/login">Back to sign in</Link></div>;
  return <form method="post" onSubmit={e => { const d = read(e); act(() => forgotPassword(d), () => setSent(true)); }}>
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
  return <form method="post" onSubmit={e => { const d = read(e); act(() => choosePassword({ ...d, token }), enter); }}>
    <div className="stack tight"><h1>Welcome, {name}</h1><p className="soft">You sign in as {email}.</p></div>
    <input type="hidden" name="username" autoComplete="username" value={email} readOnly /><NewPassword /><ErrorText>{error}</ErrorText>
    <button className="btn" disabled={busy}>{busy ? 'One moment' : 'Save and open the platform'}</button>
  </form>;
}
export function StartForm() {
  const { busy, error, act } = useAct();
  return <form method="post" onSubmit={e => { const d = read(e); act(() => firstAccount(d), enter); }}>
    <div className="stack tight"><h1>Set up the platform</h1><p className="soft">This first account runs the platform and adds professors. It cannot open anyone’s marks.</p></div>
    <Field label="Setup code" hint="The BACKUP_KEY you chose when you put the site online."><input className="input" name="code" type="password" autoComplete="off" required autoFocus /></Field>
    <Field label="Your name"><input className="input" name="name" autoComplete="name" required /></Field><Field label="Your email"><input className="input" name="email" type="email" autoComplete="username" required /></Field>
    <NewPassword /><ErrorText>{error}</ErrorText><button className="btn" disabled={busy}>{busy ? 'One moment' : 'Create the account'}</button>
  </form>;
}
