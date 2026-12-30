'use client';
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, History, Lock, Mail, Send } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { confirmSend, mailMeCopy } from '@/app/actions/course';
import { type Stats, fmt, plural } from '@/lib/engine';
import type { PlanInput } from '@/lib/plan';
import { Tour, type Tip } from './tour';
import { ErrorText, useAct, useToast } from './ui';

export interface PickColumn { /** 'standing' is the total. */ id: string; name: string; of: string; state: 'empty' | 'partial' | 'due' | 'sent'; note: string }
export interface SendDeskProps {
  /** Components that have no marks yet, so there is nothing to pick. */ waiting: string[];
  courseId: string; input: PlanInput; fingerprint: string; practice: boolean; mailReady: boolean;
  columns: PickColumn[]; few: { id: string; name: string; values: string[] }[]; classSize: number; sections: { id: string; name: string }[]; blocked: string[]; missing: string[]; upToDate: number;
  people: { id: string; name: string; email: string }[]; corrections: number; spot: { name: string; roll: string; value: string }[]; stats: { name: string; stats: Stats | null }[];
  covered: { of: number; included: string[]; left: string[] } | null; room: number; unfinished: string | null; shown: string | null; preview: { subject: string; html: string } | null; sentBefore: number;
}

const TIPS: Tip[] = [
  { at: 'pick', text: 'Click the column you want to share. Only that mark goes into the email.' },
  { at: 'mail', text: 'This is exactly what a student opens. Step through the class to see everyone’s.' },
  { at: 'go', text: 'Hold a few marks against your own sheet, then send. Nobody gets the same email twice.' },
];

export function SendDesk(d: SendDeskProps) {
  const { busy, error, act } = useAct(), copy = useAct(), toast = useToast(), router = useRouter(), requestId = useRef<string>(null), [leaveOut, setLeaveOut] = useState(false), [checked, setChecked] = useState(false), [height, setHeight] = useState(760), [turning, turn] = useTransition();
  // The frame may have loaded before this page came to life, so it is measured then as well.
  const fit = useCallback((f: HTMLIFrameElement | null) => { const h = f?.contentDocument?.body?.scrollHeight; if (h && h > 200) setHeight(h + 4); }, []);
  const standing = d.input.kind === 'standing', here = (x: Record<string, string | null | undefined>) => { const q = new URLSearchParams(); for (const [k, v] of Object.entries({ exam: standing ? 'standing' : d.input.examId, section: d.input.sectionId, everyone: d.input.everyone ? '1' : null, ...x })) if (v) q.set(k, v); return `/courses/${d.courseId}/send?${q}`; };
  const n = d.people.length, base = { courseId: d.courseId, kind: d.input.kind, examId: d.input.examId ?? null, sectionId: d.input.sectionId ?? null, everyone: !!d.input.everyone };
  const go = () => { requestId.current ??= crypto.randomUUID(); void act(() => confirmSend({ ...base, requestId: requestId.current, fingerprint: d.fingerprint, leaveOut }), id => router.push(`/courses/${d.courseId}/mails/${id}`)); };
  // The picked column is brought into view, clear of the names on the left and the total on the right.
  const wrap = useRef<HTMLDivElement>(null), picked = standing ? 'standing' : d.input.examId;
  useEffect(() => {
    const w = wrap.current, on = w?.querySelector<HTMLElement>('th.on'); if (!w || !on || on.classList.contains('sum')) return;
    const first = w.querySelector<HTMLElement>('th')!.offsetWidth, sum = w.querySelector<HTMLElement>('th.sum'), last = sum && getComputedStyle(sum).position === 'sticky' ? sum.offsetWidth : 0;
    w.scrollLeft = Math.min(Math.max(w.scrollLeft, on.offsetLeft + on.offsetWidth + last + 24 - w.clientWidth), on.offsetLeft - first);
  }, [picked]);
  const stop = d.blocked.length > 0 || !d.mailReady || !!d.unfinished, ready = !stop && n > 0 && checked && (!d.missing.length || leaveOut);
  const to = (x: Record<string, string | null | undefined>) => turn(() => router.replace(here(x), { scroll: false }));
  const at = d.people.findIndex(p => p.id === d.shown), person = d.people[at], step = (by: number) => to({ student: d.people[(at + by + n) % n].id }), rest = d.classSize - d.few.length;
  return <><div className="send-grid">
    <div className="stack send-left">
      <section className="card stack" data-tour="pick">
        <div className="row"><div style={{ flex: 1 }}><h2>Pick what to share</h2><p className="soft">Click a column. Only that goes into the email.</p></div>
          {!standing && d.sections.length > 1 && <nav className="segments" aria-label="Section"><Link replace scroll={false} href={here({ section: null, student: null })} aria-current={!d.input.sectionId}>All</Link>{d.sections.map(s => <Link replace scroll={false} key={s.id} href={here({ section: s.id, student: null })} aria-current={d.input.sectionId === s.id}>{s.name}</Link>)}</nav>}</div>
        <div className="mini-wrap" ref={wrap}><table className="mini-sheet"><thead><tr><th>Student</th>{d.columns.map(c => <th key={c.id} className={`${c.id === 'standing' ? 'sum ' : ''}${c.id === picked ? 'on' : ''}`}><button aria-pressed={c.id === picked} disabled={c.state === 'empty'} title={c.note} onClick={() => to({ exam: c.id, student: null, everyone: null, ...(c.id === 'standing' ? { section: null } : {}) })}><span>{c.name}{c.state === 'sent' && <CheckCircle2 size={14} aria-label="Sent" />}</span><small>{c.of}</small></button></th>)}</tr></thead>
          <tbody>{d.few.map(s => <tr key={s.id}><td>{s.name}</td>{s.values.map((v, i) => <td key={i} className={`${d.columns[i].id === 'standing' ? 'sum ' : ''}${d.columns[i].id === picked ? 'on' : ''}`}>{v}</td>)}</tr>)}</tbody></table></div>
        <p className="soft small row tight">{rest > 0 && <span>And {plural(rest, 'more student')}.</span>}<span>{d.columns.find(c => c.id === picked)?.note}</span>{d.waiting.length > 0 && <span>{d.waiting.join(', ')} {d.waiting.length > 1 ? 'have' : 'has'} no marks yet.</span>}</p>
      </section>
      <section className="card stack" data-tour="go">
        <div className="stack tight"><h2>{n ? d.corrections && d.corrections === n ? `${plural(n, 'corrected mark')} to send` : `${plural(n, 'student')} will get an email` : d.blocked.length ? 'Not ready yet' : 'Everyone has this email already'}</h2>
          <p className="soft row tight nowrap" style={{ alignItems: 'flex-start' }}><Lock size={16} aria-hidden style={{ marginTop: 3 }} />{standing ? 'Each student sees only their own total, and their place across all your sections.' : 'Each student sees only their own mark, and their place in their own section.'}</p></div>
        <ul className="check-list">
          {d.unfinished && <li className="warn"><AlertCircle size={20} /><span>An earlier send of this is not finished. <Link href={`/courses/${d.courseId}/mails/${d.unfinished}`}>Open it to continue or stop</Link></span></li>}
          {!d.mailReady && <li className="bad"><AlertCircle size={20} /><span>The platform’s sending mailbox is not connected yet, so nothing can go out. You can still check the emails.</span></li>}
          {d.blocked.map(b => <li key={b} className="bad"><AlertCircle size={20} /><span>{b}</span></li>)}
          {d.covered && d.covered.included.length > 0 && <li><CheckCircle2 size={20} /><span>Covers {fmt(d.covered.of)} of the 100 marks: {d.covered.included.join(', ')}.{d.covered.left.length > 0 && ` The email says that ${d.covered.left.join(', ')} ${d.covered.left.length > 1 ? 'are' : 'is'} still to come.`}{!d.covered.left.length && d.covered.of < 100 && ` The email says that the other ${fmt(100 - d.covered.of)} are still to come.`}</span></li>}
          {d.stats.map(s => s.stats && <li key={s.name}><CheckCircle2 size={20} /><span>{standing ? 'All sections' : `Section ${s.name}`}: {plural(s.stats.n, 'student')}, mean {fmt(s.stats.mean)}, highest {fmt(s.stats.max)}, lowest {fmt(s.stats.min)}</span></li>)}
          {d.corrections > 0 && <li><CheckCircle2 size={20} /><span>{plural(d.corrections, 'student')} got a different mark before. Their email says that it is a correction.</span></li>}
          {d.upToDate > 0 && !d.input.everyone && <li><CheckCircle2 size={20} /><span>{plural(d.upToDate, 'student')} already {d.upToDate > 1 ? 'have' : 'has'} exactly this and will not be emailed again. <Link replace scroll={false} href={here({ everyone: '1' })}>Send to everyone again</Link></span></li>}
          {d.practice && n > 0 && <li className="warn"><AlertCircle size={20} /><span>Practice mode: a few of these emails come to your own inbox. No student gets one.</span></li>}
          {!d.practice && n > d.room && <li className="warn"><AlertCircle size={20} /><span>The mailbox can send {d.room} more today. The other {n - d.room} go out tomorrow.</span></li>}
          {d.missing.length > 0 && <li className="warn"><AlertCircle size={20} /><div className="stack tight"><span>{plural(d.missing.length, 'student')} {d.missing.length > 1 ? 'have' : 'has'} no entry and will get no email: {d.missing.slice(0, 4).join(', ')}{d.missing.length > 4 && ` and ${d.missing.length - 4} more`}. If they were absent, <Link href={`/courses/${d.courseId}`}>mark them absent first</Link>.</span><label className="check"><input type="checkbox" checked={leaveOut} onChange={e => setLeaveOut(e.target.checked)} />Leave them out</label></div></li>}
        </ul>
        {n > 0 && !stop && <div className="spot"><h3>Hold these against your own sheet</h3><div className="spot-list">{d.spot.map(s => <p key={s.roll}><span>{s.name}<small className="soft">{s.roll}</small></span><b>{s.value}</b></p>)}</div>
          <label className="check"><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} />These match my sheet</label></div>}
        <ErrorText>{error}</ErrorText>
      </section>
    </div>
    <section className={`mail-window${turning ? ' turning' : ''}`} data-tour="mail" aria-label="What the student receives">
      {d.preview && person ? <><div className="mail-to"><div className="row nowrap"><select className="input" aria-label="Whose email to look at" value={d.shown ?? ''} onChange={e => to({ student: e.target.value })}>{d.people.map(p => <option key={p.id} value={p.id}>{p.name}, {p.email}</option>)}</select>
          {n > 1 && <><button className="icon-btn" aria-label="The student before" onClick={() => step(-1)}><ChevronLeft size={22} /></button><button className="icon-btn" aria-label="The next student" onClick={() => step(1)}><ChevronRight size={22} /></button></>}</div>
          <div className="row nowrap"><p><span className="soft">Subject</span> {d.preview.subject}</p>{d.mailReady && <button className="btn light sm push" disabled={copy.busy} onClick={() => copy.act(() => mailMeCopy({ ...base, studentId: d.shown }), t => toast(`Sent to ${t}`))}><Mail size={16} />{copy.busy ? 'Sending' : 'Email me this one'}</button>}</div><ErrorText>{copy.error}</ErrorText></div>
        <iframe className="mail-frame" title="Email preview" sandbox="allow-same-origin" srcDoc={d.preview.html} style={{ height }} ref={fit} onLoad={e => fit(e.currentTarget)} /></>
        : <div className="mail-empty"><Mail size={30} aria-hidden /><p>There is nobody left to email for this.</p></div>}
    </section>
  </div>
  {(n > 0 || d.sentBefore > 0) && <div className="dock only">{n > 0 && <button className="btn orange big-btn" disabled={!ready || busy} onClick={go}><Send size={19} />{busy ? 'Starting' : d.practice ? 'Send the practice emails to me' : `Send to ${plural(n, 'student')}`}</button>}
    {n > 0 && !stop && !ready && <span className="soft">{d.missing.length > 0 && !leaveOut ? 'First settle the students without an entry.' : 'First tick “These match my sheet”.'}</span>}
    {d.sentBefore > 0 && <Link className="link push row tight" href={`/courses/${d.courseId}/mails`}><History size={17} />Sent before</Link>}</div>}
  <Tour id="send" tips={TIPS} /></>;
}
