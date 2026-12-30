'use client';
import { Plus, Search, Upload } from 'lucide-react';
import { useState } from 'react';
import { saveStudent, setStudentActive, uploadStudents } from '@/app/actions/course';
import { type Course, type Student, emailFor, plural } from '@/lib/engine';
import { ClassListReview, useClassList } from './class-list';
import { Dialog, Drop, ErrorText, Field, useAct, useToast } from './ui';

export function Students({ course, removed, domain }: { course: Course; removed: { id: string; name: string; roll: string }[]; domain: string }) {
  const [find, setFind] = useState(''), [edit, setEdit] = useState<Student | 'new' | null>(null), [upload, setUpload] = useState(false), names = new Map(course.sections.map(s => [s.id, s.name])), { act, busy, error } = useAct(), toast = useToast();
  const q = find.trim().toLowerCase(), list = course.students.filter(s => !q || `${s.name} ${s.roll} ${s.email}`.toLowerCase().includes(q));
  const back = (id: string, name: string) => act(() => setStudentActive({ courseId: course.id, studentId: id, active: true }), () => toast(`${name} is back in the course`));
  return <div className="stack">
    {!course.students.length ? <ListUpload course={course} domain={domain} plain /> : <section className="card stack">
      <div className="row"><label className="row tight nowrap" style={{ flex: '1 1 260px' }}><Search size={19} /><input className="input" type="search" placeholder="Find by name or roll number" aria-label="Find a student" value={find} onChange={e => setFind(e.target.value)} /></label>
        {!course.closed && <><button className="btn light" onClick={() => setUpload(true)}><Upload size={18} />Upload a class list</button><button className="btn" onClick={() => setEdit('new')}><Plus size={18} />Add student</button></>}</div>
      <div className="table-wrap"><table className="plain"><thead><tr><th>Roll no.</th><th>Name</th><th>Section</th><th>Email</th><th /></tr></thead><tbody>{list.map(s => <tr key={s.id}><td className="num">{s.roll}</td><td className="strong">{s.name}</td><td>{names.get(s.sectionId)}</td><td>{s.email}</td><td className="r">{!course.closed && <button className="link small" onClick={() => setEdit(s)}>Edit<span className="sr"> {s.name}</span></button>}</td></tr>)}</tbody></table>{!list.length && <p className="soft" style={{ padding: '18px 0' }}>Nobody matches “{find}”.</p>}</div>
    </section>}
    {!course.students.length && !course.closed && <p><button className="link" onClick={() => setEdit('new')}>Add students one at a time instead</button></p>}
    {removed.length > 0 && <section className="card stack"><div><h2>Removed</h2><p className="soft">Their marks are kept, but they are in no statistics and get no email.</p></div><ErrorText>{error}</ErrorText><div className="people">{removed.map(s => <div key={s.id} className="person"><div>{s.name} <span className="soft small">{s.roll}</span></div>{!course.closed && <button className="btn light sm" disabled={busy} onClick={() => back(s.id, s.name)}>Bring back</button>}</div>)}</div></section>}
    {edit && <StudentDialog course={course} student={edit === 'new' ? null : edit} domain={domain} onClose={() => setEdit(null)} />}
    {upload && <Dialog title="Upload a class list" sub="New students are added. Everyone already here stays as they are." onClose={() => setUpload(false)}><ListUpload course={course} domain={domain} onDone={() => setUpload(false)} /></Dialog>}
  </div>;
}

function ListUpload({ course, domain, plain, onDone }: { course: Course; domain: string; plain?: boolean; onDone?: () => void }) {
  const list = useClassList(domain), { busy, error, act } = useAct(), toast = useToast();
  if (!list.files.length) return <div className="stack"><Drop title="Drop the class sheet here" multiple busy={list.busy} onFiles={list.add}><p className="soft">One file for all sections, or one for each. The blank marks sheet you were given works.</p></Drop><ErrorText>{list.error}</ErrorText></div>;
  return <div className={`${plain ? 'card ' : ''}stack loose`}><ClassListReview list={list} /><ErrorText>{list.error ?? error}</ErrorText><div className="row"><button className="btn" disabled={busy || !list.students.length || list.problems.length > 0} onClick={() => act(() => uploadStudents({ courseId: course.id, students: list.students }), d => { toast(`${plural(d.added, 'student')} added${d.already ? `, ${d.already} already here` : ''}`); onDone?.(); })}>Add {plural(list.students.length, 'student')}</button><button className="btn light" onClick={() => list.setFiles([])}>Choose another file</button></div></div>;
}

function StudentDialog({ course, student, domain, onClose }: { course: Course; student: Student | null; domain: string; onClose: () => void }) {
  const { busy, error, act } = useAct(), toast = useToast(), section = course.sections.find(s => s.id === student?.sectionId)?.name ?? course.sections[0]?.name ?? '';
  const [f, setF] = useState({ roll: student?.roll ?? '', name: student?.name ?? '', section, email: student?.email ?? '' }), [own, setOwn] = useState(!!student), email = own ? f.email : f.roll ? emailFor(f.roll, domain) : '';
  return <Dialog title={student ? student.name : 'Add a student'} onClose={onClose} locked={busy} footer={<><button className="btn" form="student" disabled={busy}>{student ? 'Save' : 'Add student'}</button><button className="btn light" onClick={onClose}>Cancel</button>{student && <button className="link push" disabled={busy} onClick={() => act(() => setStudentActive({ courseId: course.id, studentId: student.id, active: false }), () => { toast(`${student.name} removed`); onClose(); })}>Remove from the course</button>}</>}>
    <form id="student" className="stack" onSubmit={e => { e.preventDefault(); void act(() => saveStudent({ courseId: course.id, studentId: student?.id ?? null, ...f, email }), () => { toast(`${f.name} saved`); onClose(); }); }}>
      <Field label="Name"><input className="input" required data-first value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
      <div className="grid two"><Field label="Roll number"><input className="input" required value={f.roll} onChange={e => setF({ ...f, roll: e.target.value })} placeholder="PGP/42/001" /></Field>
        <Field label="Section">{student ? <select className="input" value={f.section} onChange={e => setF({ ...f, section: e.target.value })}>{course.sections.map(s => <option key={s.id}>{s.name}</option>)}</select> : <><input className="input" required list="sections" value={f.section} maxLength={20} onChange={e => setF({ ...f, section: e.target.value })} /><datalist id="sections">{course.sections.map(s => <option key={s.id} value={s.name} />)}</datalist></>}</Field></div>
      <Field label="Email" hint={own ? 'Marks are sent to this address, so check it with care.' : 'Worked out from the roll number. Change it if it is different.'}><input className="input" type="email" required value={email} onChange={e => { setOwn(true); setF({ ...f, email: e.target.value }); }} /></Field>
      <ErrorText>{error}</ErrorText>
    </form>
  </Dialog>;
}
