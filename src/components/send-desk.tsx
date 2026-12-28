'use client';
import { AlertCircle, CheckCircle2, Mail, Send } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
import { confirmSend, mailMeCopy } from '@/app/actions/course';
import { type Stats, fmt, plural } from '@/lib/engine';
import type { PlanInput } from '@/lib/plan';
import { ErrorText, useAct, useToast } from './ui';

export interface SendDeskProps {
  courseId: string; input: PlanInput; fingerprint: string; practice: boolean; mailReady: boolean; canStand: boolean;
  exams: { id: string; name: string; due: boolean }[]; sections: { id: string; name: string }[]; blocked: string[]; missing: string[]; upToDate: number;
  people: { id: string; name: string; email: string }[]; corrections: number; spot: { name: string; roll: string; value: string }[]; stats: { name: string; stats: Stats | null }[];
  covered: { of: number; included: string[]; left: string[] } | null; room: number; unfinished: string | null; shown: string | null; preview: { subject: string; html: string } | null;
}

export function SendDesk(d: SendDeskProps) {
  const { busy, error, act } = useAct(), copy = useAct(), toast = useToast(), router = useRouter(), requestId = useRef<string>(null), [leaveOut, setLeaveOut] = useState(false), [checked, setChecked] = useState(false), [height, setHeight] = useState(640);
  // The frame may have loaded before this page came to life, so it is measured then as well.
  const fit = useCallback((f: HTMLIFrameElement | null) => { const h = f?.contentDocument?.body?.scrollHeight; if (h && h > 200) setHeight(h + 4); }, []);
  const standing = d.input.kind === 'standing', here = (x: Record<string, string | null | undefined>) => { const q = new URLSearchParams(); for (const [k, v] of Object.entries({ exam: standing ? 'standing' : d.input.examId, section: d.input.sectionId, everyone: d.input.everyone ? '1' : null, ...x })) if (v) q.set(k, v); return `/courses/${d.courseId}/send?${q}`; };
  const n = d.people.length, base = { courseId: d.courseId, kind: d.input.kind, examId: d.input.examId ?? null, sectionId: d.input.sectionId ?? null, everyone: !!d.input.everyone };
  const go = () => { requestId.current ??= crypto.randomUUID(); void act(() => confirmSend({ ...base, requestId: requestId.current, fingerprint: d.fingerprint, leaveOut }), id => router.push(`/courses/${d.courseId}/mails/${id}`)); };
  const stop = d.blocked.length > 0 || !d.mailReady || !!d.unfinished, ready = !stop && n > 0 && checked && (!d.missing.length || leaveOut);
  return <div className="stack">
    <div className="bar" style={{ margin: 0 }}><div className="tabs">{d.exams.map(e => <Link key={e.id} replace className="tab" aria-current={!standing && e.id === d.input.examId ? 'page' : undefined} href={here({ exam: e.id, student: null, everyone: null })}>{e.name}{!e.due && <CheckCircle2 size={17} aria-label="Sent" />}</Link>)}{d.canStand && <Link replace className="tab" aria-current={standing ? 'page' : undefined} href={here({ exam: 'standing', section: null, student: null, everyone: null })}>Cumulative standing</Link>}</div>
      {!standing && d.sections.length > 1 && <nav className="segments push" aria-label="Section"><Link replace href={here({ section: null, student: null })} aria-current={!d.input.sectionId}>All sections</Link>{d.sections.map(s => <Link replace key={s.id} href={here({ section: s.id, student: null })} aria-current={d.input.sectionId === s.id}>{s.name}</Link>)}</nav>}</div>
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' }}>
      <section className="card stack loose">
        <div className="stack tight"><h2>{n ? d.corrections && d.corrections === n ? `${plural(n, 'corrected mark')} to send` : `${plural(n, 'student')} will get a mail` : d.blocked.length ? 'Not ready yet' : 'Everyone has this mail already'}</h2>
          <p className="soft">{standing ? 'Each student sees their own score so far and their place across all your sections.' : 'Each student sees their own mark and their place in their own section.'}</p></div>
        <ul className="check-list">
          {d.unfinished && <li className="warn"><AlertCircle size={20} /><span>An earlier send of this is not finished. <Link href={`/courses/${d.courseId}/mails/${d.unfinished}`}>Open it to continue or stop</Link></span></li>}
          {!d.mailReady && <li className="bad"><AlertCircle size={20} /><span>The platform’s sending mailbox is not connected yet, so nothing can go out. You can still check the preview.</span></li>}
          {d.blocked.map(b => <li key={b} className="bad"><AlertCircle size={20} /><span>{b}</span></li>)}
          {d.covered && d.covered.included.length > 0 && <li><CheckCircle2 size={20} /><span>Covers {fmt(d.covered.of)} of the 100 marks: {d.covered.included.join(', ')}.{d.covered.left.length > 0 && ` The mail says that ${d.covered.left.join(', ')} ${d.covered.left.length > 1 ? 'are' : 'is'} still to come.`}{!d.covered.left.length && d.covered.of < 100 && ` The mail says that the other ${fmt(100 - d.covered.of)} are still to come.`}</span></li>}
          {d.stats.map(s => s.stats && <li key={s.name}><CheckCircle2 size={20} /><span>{standing ? 'All sections' : `Section ${s.name}`}: {plural(s.stats.n, 'student')}, mean {fmt(s.stats.mean)}, highest {fmt(s.stats.max)}, lowest {fmt(s.stats.min)}</span></li>)}
          {d.corrections > 0 && <li><CheckCircle2 size={20} /><span>{plural(d.corrections, 'student')} got a different mark before. Their mail says that it is a correction.</span></li>}
          {d.upToDate > 0 && !d.input.everyone && <li><CheckCircle2 size={20} /><span>{plural(d.upToDate, 'student')} already {d.upToDate > 1 ? 'have' : 'has'} exactly this and will not be mailed again. <Link replace href={here({ everyone: '1' })}>Send to everyone again</Link></span></li>}
          {d.practice && n > 0 && <li className="warn"><AlertCircle size={20} /><span>Practice mode: a few of these mails come to your own inbox. No student gets one.</span></li>}
          {!d.practice && n > d.room && <li className="warn"><AlertCircle size={20} /><span>The mailbox can send {d.room} more today. The other {n - d.room} go out tomorrow.</span></li>}
          {d.missing.length > 0 && <li className="warn"><AlertCircle size={20} /><div className="stack tight"><span>{plural(d.missing.length, 'student')} {d.missing.length > 1 ? 'have' : 'has'} no entry and will get no mail: {d.missing.slice(0, 4).join(', ')}{d.missing.length > 4 && ` and ${d.missing.length - 4} more`}. If they were absent, <Link href={`/courses/${d.courseId}`}>mark them absent first</Link>.</span><label className="check"><input type="checkbox" checked={leaveOut} onChange={e => setLeaveOut(e.target.checked)} />Leave them out</label></div></li>}
        </ul>
        {n > 0 && !stop && <div className="stack"><h3>Hold these against your own sheet</h3><div><table className="plain"><tbody>{d.spot.map(s => <tr key={s.roll}><td>{s.name} <span className="soft small">{s.roll}</span></td><td className="r strong">{s.value}</td></tr>)}</tbody></table></div>
          <label className="check"><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} />These match my sheet</label></div>}
        <ErrorText>{error}</ErrorText>
        {n > 0 && <div className="row"><button className="btn orange" disabled={!ready || busy} onClick={go}><Send size={18} />{busy ? 'Starting' : d.practice ? 'Send the practice mails to me' : `Send to ${plural(n, 'student')}`}</button></div>}
      </section>
      <section className="card stack">
        <div className="row"><h2 style={{ flex: 1 }}>What they receive</h2>{d.preview && d.mailReady && <button className="btn light sm" disabled={copy.busy} onClick={() => copy.act(() => mailMeCopy({ ...base, studentId: d.shown }), to => toast(`Sent to ${to}`))}><Mail size={16} />{copy.busy ? 'Sending' : 'Mail me this one'}</button>}</div>
        {d.preview ? <><select className="input" aria-label="Whose mail to look at" value={d.shown ?? ''} onChange={e => router.replace(here({ student: e.target.value }), { scroll: false })}>{d.people.map(p => <option key={p.id} value={p.id}>{p.name}, {p.email}</option>)}</select>
          <p className="small"><span className="soft">Subject:</span> {d.preview.subject}</p><ErrorText>{copy.error}</ErrorText>
          <iframe className="mail-frame" title="Mail preview" sandbox="allow-same-origin" srcDoc={d.preview.html} style={{ height }} ref={fit} onLoad={e => fit(e.currentTarget)} /></>
          : <p className="soft">There is nobody left to mail for this.</p>}
      </section>
    </div>
  </div>;
}
