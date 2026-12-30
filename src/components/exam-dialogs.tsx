'use client';
import { useState } from 'react';
import { addExam, deleteExam, editExam, removeGroup, saveGroup } from '@/app/actions/course';
import { type Course, type Exam, fmt, plural, totalWeight } from '@/lib/engine';
import { COMMON } from './import-parts';
import { Dialog, ErrorText, Field, useAct, useToast } from './ui';

const num = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? null : Number(s));

export function ExamDialog({ course, exam, onClose, onAbsent, without = 0, where = '' }: { course: Course; exam?: Exam; onClose: () => void; onAbsent?: () => void; without?: number; where?: string }) {
  const { busy, error, act } = useAct(), toast = useToast(), [sure, setSure] = useState(false);
  const [f, setF] = useState({ name: exam?.name ?? '', max: exam ? String(exam.max) : '', weight: exam ? String(exam.weight) : '' });
  const group = course.groups.find(g => g.id === exam?.groupId), w = num(f.weight) ?? 0, mates = group ? course.exams.filter(e => e.groupId === group.id) : [];
  const after = totalWeight({ ...course, exams: exam ? course.exams.map(e => (e.id === exam.id || (group && e.groupId === group.id) ? { ...e, weight: w } : e)) : [...course.exams, { id: 'new', name: '', max: 1, weight: w, groupId: null }] });
  const has = exam ? Object.keys(course.marks[exam.id] ?? {}).length : 0;
  const save = () => act(() => (exam ? editExam : addExam)({ courseId: course.id, examId: exam?.id, name: f.name, max: num(f.max), weight: num(f.weight) }), () => { toast(exam ? `${f.name} saved` : `${f.name} added`); onClose(); });
  return <Dialog title={exam ? exam.name : 'Add a component'} sub={exam ? undefined : 'It becomes a new column in the grid.'} onClose={onClose} locked={busy}
    footer={sure ? <><button className="btn danger" disabled={busy} onClick={() => act(() => deleteExam({ courseId: course.id, examId: exam!.id }), () => { toast(`${exam!.name} deleted`); onClose(); })}>Delete {exam!.name}{has ? ` and its ${plural(has, 'mark')}` : ''}</button><button className="btn light" onClick={() => setSure(false)}>Keep it</button></>
      : <><button className="btn" form="exam" disabled={busy}>{exam ? 'Save' : 'Add component'}</button><button className="btn light" onClick={onClose}>Cancel</button>{exam && <button className="link push" onClick={() => setSure(true)}>Delete this component</button>}</>}>
    <form id="exam" className="stack" onSubmit={e => { e.preventDefault(); void save(); }}>
      <Field label="Name"><input className="input" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Quiz 1" required data-first maxLength={80} /></Field>
      {!exam && <div className="picks" role="group" aria-label="Common names">{COMMON.filter(n => !course.exams.some(e => e.name.toLowerCase() === n.toLowerCase())).slice(0, 7).map(n => <button key={n} type="button" aria-pressed={f.name === n} onClick={() => setF({ ...f, name: n })}>{n}</button>)}</div>}
      <div className="grid two"><Field label="Maximum marks" hint="What the paper is out of"><input className="input" inputMode="decimal" value={f.max} onChange={e => setF({ ...f, max: e.target.value })} required /></Field>
        <Field label="Weightage" hint="How much of the final 100"><input className="input" inputMode="decimal" value={f.weight} onChange={e => setF({ ...f, weight: e.target.value })} required /></Field></div>
      {group && <p className="soft">Part of “{group.name}”, where the best {group.best} of {mates.length} count. A new weightage applies to all {mates.length}.</p>}
      <p className={after > 100 ? 'error' : 'soft'}>{after > 100 ? `All components together would come to ${fmt(after)}, over 100.${exam ? '' : ' If only the best of some quizzes count, add this one and then use “Best of”.'}` : `All components together: ${fmt(after)} of 100.`}</p>
      {exam && onAbsent && without > 0 && <div className="row" style={{ background: 'var(--well)', borderRadius: 16, padding: '12px 16px' }}><span style={{ flex: 1 }}>{plural(without, 'student')} without an entry in {where}</span><button type="button" className="btn light sm" onClick={onAbsent}>Mark as absent</button></div>}
      <ErrorText>{error}</ErrorText>
    </form>
  </Dialog>;
}

export function RulesDialog({ course, onClose }: { course: Course; onClose: () => void }) {
  const { busy, error, act } = useAct(), toast = useToast(), first = course.groups[0];
  const [f, setF] = useState<{ groupId: string | null; name: string; best: string; examIds: string[] }>(first ? { groupId: first.id, name: first.name, best: String(first.best), examIds: course.exams.filter(e => e.groupId === first.id).map(e => e.id) } : { groupId: null, name: 'Quizzes', best: '2', examIds: [] });
  const free = course.exams.filter(e => !e.groupId || e.groupId === f.groupId);
  return <Dialog title="Best of" sub="Tick the components, and say how many of them count. Each student’s best ones are picked for them." onClose={onClose} locked={busy}
    footer={<><button className="btn" disabled={busy} onClick={() => act(() => saveGroup({ courseId: course.id, ...f, best: Number(f.best) }), () => { toast('Rule saved'); onClose(); })}>Save rule</button><button className="btn light" onClick={onClose}>Cancel</button>
      {f.groupId && <button className="link push" disabled={busy} onClick={() => act(() => removeGroup({ courseId: course.id, groupId: f.groupId }), () => { toast('Rule removed'); onClose(); })}>Remove this rule</button>}</>}>
    <div className="stack loose">
      {course.groups.length > 0 && <div className="tabs">{course.groups.map(g => <button key={g.id} className="tab sm" style={{ background: g.id === f.groupId ? undefined : 'var(--canvas)' }} aria-pressed={g.id === f.groupId} onClick={() => setF({ groupId: g.id, name: g.name, best: String(g.best), examIds: course.exams.filter(e => e.groupId === g.id).map(e => e.id) })}>{g.name}</button>)}
        <button className="tab sm" style={{ background: f.groupId ? 'var(--canvas)' : undefined }} aria-pressed={!f.groupId} onClick={() => setF({ groupId: null, name: '', best: '2', examIds: [] })}>New rule</button></div>}
      <div className="stack">{free.map(e => <label key={e.id} className="check"><input type="checkbox" checked={f.examIds.includes(e.id)} onChange={x => setF({ ...f, examIds: x.target.checked ? [...f.examIds, e.id] : f.examIds.filter(i => i !== e.id) })} /><span>{e.name} <span className="soft">out of {fmt(e.max)}, weightage {fmt(e.weight)}</span></span></label>)}</div>
      <div className="row"><span>Count the best</span><input className="input" style={{ width: 80 }} inputMode="numeric" aria-label="How many count" value={f.best} onChange={e => setF({ ...f, best: e.target.value })} /><span>of these {f.examIds.length || ''}</span></div>
      <Field label="Name for these together" hint="Students see it in their email"><input className="input" value={f.name} maxLength={80} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
      <ErrorText>{error}</ErrorText>
    </div>
  </Dialog>;
}
