'use client';
import { useState } from 'react';
import { addCoProfessor, removeMember } from '@/app/actions/account';
import { deleteCourse, saveDetails, setClosed } from '@/app/actions/course';
import type { Member } from '@/server/courses';
import { Dialog, ErrorText, Field, useAct, useToast } from './ui';
import { useRouter } from 'next/navigation';

interface C { id: string; name: string; batch: string; academicYear: string; term: string; closed: boolean }
export function Settings({ course, members, me }: { course: C; members: Member[]; me: string }) {
  const details = useAct(), people = useAct(), end = useAct(), toast = useToast(), router = useRouter(), [f, setF] = useState(course), [who, setWho] = useState(false), [erase, setErase] = useState(false);
  const box = (k: 'name' | 'batch' | 'academicYear' | 'term', label: string) => <Field label={label}><input className="input" disabled={course.closed} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></Field>;
  return <div className="grid two">
    <section className="card stack"><h2>Course</h2><form className="stack" onSubmit={e => { e.preventDefault(); void details.act(() => saveDetails({ courseId: course.id, name: f.name, batch: f.batch, academicYear: f.academicYear, term: f.term }), () => toast('Course details saved')); }}>
      {box('name', 'Course name')}<div className="grid two">{box('term', 'Term')}{box('academicYear', 'Academic year')}</div>{box('batch', 'Batch')}<ErrorText>{details.error}</ErrorText>{!course.closed && <div><button className="btn" disabled={details.busy}>Save</button></div>}</form></section>
    <div className="stack">
      <section className="card stack"><div><h2>People</h2><p className="soft">Everyone here can do everything in this course. A TA who helps you uses your own sign-in, so share it only with someone you trust.</p></div>
        <div className="people">{members.map(m => <div key={m.id} className="person"><div><span className="strong">{m.name}</span>{m.id === me && ' (you)'}<div className="soft small">{m.email}</div></div><span className="chip">{m.waiting ? 'Invited' : m.role === 'ta' ? 'TA' : 'Professor'}</span>{m.id !== me && !course.closed && <button className="link small" disabled={people.busy} onClick={() => people.act(() => removeMember({ courseId: course.id, userId: m.id }), () => { toast(`${m.name} no longer has access`); router.refresh(); })}>Remove<span className="sr"> {m.name}</span></button>}</div>)}</div>
        <ErrorText>{people.error}</ErrorText>{!course.closed && <div className="row"><button className="btn light" onClick={() => setWho(true)}>Add a professor</button></div>}</section>
      <section className="card stack"><div><h2>{course.closed ? 'This course is closed' : 'Close the course'}</h2><p className="soft">{course.closed ? 'It stays in the archive for as long as you keep it. Reopen it to change something.' : 'When grading is over, close it. It moves to the archive, where everything can be read and nothing can be changed by accident.'}</p></div><ErrorText>{end.error}</ErrorText>
        <div className="row"><button className={`btn${course.closed ? '' : ' light'}`} disabled={end.busy} onClick={() => end.act(() => setClosed({ courseId: course.id, closed: !course.closed }), () => toast(course.closed ? 'Course reopened' : 'Course closed'))}>{course.closed ? 'Reopen the course' : 'Close the course'}</button><button className="link push" onClick={() => setErase(true)}>Delete the course</button></div></section>
    </div>
    {who && <AddPerson courseId={course.id} onClose={() => { setWho(false); router.refresh(); }} />}
    {erase && <Erase course={course} onClose={() => setErase(false)} />}
  </div>;
}

function AddPerson({ courseId, onClose }: { courseId: string; onClose: () => void }) {
  const { busy, error, act } = useAct(), toast = useToast(), [email, setEmail] = useState('');
  return <Dialog title="Add a professor" sub="They can do everything you can in this course." onClose={onClose} locked={busy} footer={<><button className="btn" form="person" disabled={busy}>Add</button><button className="btn light" onClick={onClose}>Cancel</button></>}>
    <form id="person" className="stack" onSubmit={e => { e.preventDefault(); void act(() => addCoProfessor({ courseId, email }), () => { toast('Professor added'); onClose(); }); }}><Field label="Email" hint="The address they sign in with"><input className="input" type="email" required data-first value={email} onChange={e => setEmail(e.target.value)} /></Field><ErrorText>{error}</ErrorText></form></Dialog>;
}

function Erase({ course, onClose }: { course: C; onClose: () => void }) {
  const { busy, error, act } = useAct(), [name, setName] = useState('');
  return <Dialog title="Delete this course?" onClose={onClose} locked={busy} footer={<><button className="btn danger" disabled={busy || name.trim() !== course.name} onClick={() => act(() => deleteCourse({ courseId: course.id, name }))}>Delete for good</button><button className="btn light" onClick={onClose}>Keep it</button></>}>
    <div className="stack"><p>All its students, marks, emails and history are deleted. This cannot be undone. To keep them, close the course instead.</p><Field label={`Type “${course.name}” to confirm`}><input className="input" value={name} onChange={e => setName(e.target.value)} autoComplete="off" /></Field><ErrorText>{error}</ErrorText></div></Dialog>;
}
