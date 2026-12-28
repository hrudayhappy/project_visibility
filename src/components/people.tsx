'use client';
import { AlertCircle, CheckCircle2, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { addProfessor, newLink, setActive } from '@/app/actions/account';
import { plural } from '@/lib/engine';
import { CopyLink, Dialog, ErrorText, Field, useAct, useToast } from './ui';

interface Person { id: string; name: string; email: string; role: 'admin' | 'professor' | 'ta'; active: boolean; waiting: boolean; courses: number }
const word = { admin: 'Administrator', professor: 'Professor', ta: 'TA' };

export function People({ people, me, setup }: { people: Person[]; me: string; setup: { ok: boolean; text: string }[] }) {
  const [add, setAdd] = useState(false), [f, setF] = useState({ name: '', email: '' }), [link, setLink] = useState<{ who: string; link: string; mailed: boolean } | null>(null), form = useAct(), row = useAct(), toast = useToast(), router = useRouter();
  return <>
    <div className="top"><div><h1>People</h1><p className="soft">You add professors here. You cannot see anyone’s courses or marks from this account.</p></div><button className="btn" onClick={() => { setF({ name: '', email: '' }); setAdd(true); }}><Plus size={19} />Add professor</button></div>
    <div className="stack">
      <section className="card stack"><h2>Is everything connected?</h2><ul className="check-list">{setup.map(s => <li key={s.text} className={s.ok ? '' : 'warn'}>{s.ok ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}<span>{s.text}</span></li>)}</ul></section>
      <section className="card stack"><ErrorText>{row.error}</ErrorText><div className="table-wrap"><table className="plain"><thead><tr><th>Name</th><th>Role</th><th className="r">Courses</th><th /></tr></thead><tbody>{people.map(p => <tr key={p.id}><td><span className="strong">{p.name}</span><div className="soft small">{p.email}</div></td><td><span className="row tight">{word[p.role]}{!p.active ? <span className="chip">Switched off</span> : p.waiting && <span className="chip on">Has not signed in yet</span>}</span></td><td className="r">{p.courses}</td>
        <td className="r">{p.id !== me && <span className="row" style={{ justifyContent: 'flex-end' }}>{p.active && <button className="link small" disabled={row.busy} onClick={() => row.act(() => newLink({ id: p.id }), d => setLink({ who: p.name, ...d }))}>New sign-in link</button>}<button className="link small" disabled={row.busy} onClick={() => row.act(() => setActive({ id: p.id, active: !p.active }), () => { toast(p.active ? `${p.name} can no longer sign in` : `${p.name} can sign in again`); router.refresh(); })}>{p.active ? 'Switch off' : 'Switch on'}</button></span>}</td></tr>)}</tbody></table></div>{people.length === 1 && <p className="soft">Add the first professor. You get a link to pass on, with which they choose their own password.</p>}</section></div>
    {add && <Dialog title="Add a professor" onClose={() => setAdd(false)} locked={form.busy} footer={<><button className="btn" form="prof" disabled={form.busy}>Add professor</button><button className="btn light" onClick={() => setAdd(false)}>Cancel</button></>}><form id="prof" className="stack" onSubmit={e => { e.preventDefault(); void form.act(() => addProfessor(f), d => { setAdd(false); setLink({ who: f.name, ...d }); router.refresh(); }); }}><Field label="Name" hint="As students should see it, for example Prof. A. Sharma"><input className="input" required autoFocus value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field><Field label="Email" hint="They sign in with it, and students’ replies go to it"><input className="input" type="email" required value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field><ErrorText>{form.error}</ErrorText></form></Dialog>}
    {link && <Dialog title={`A sign-in link for ${link.who}`} onClose={() => setLink(null)} footer={<button className="btn" onClick={() => setLink(null)}>Done</button>}><div className="stack"><p>{link.mailed ? 'It has been mailed to them. You can also pass it on yourself.' : 'Pass this on to them. With it they choose their own password.'} It works once, for {plural(7, 'day')}.</p><CopyLink link={link.link} /></div></Dialog>}
  </>;
}
