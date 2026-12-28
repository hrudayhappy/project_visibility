'use client';
import { useState } from 'react';
import { addCoProfessor, inviteTa, removeMember } from '@/app/actions/account';
import { deleteCourse, saveDetails, setClosed } from '@/app/actions/course';
import type { Member } from '@/server/courses';
import { CopyLink, Dialog, ErrorText, Field, useAct, useToast } from './ui';
import { useRouter } from 'next/navigation';

interface C { id: string; name: string; batch: string; academicYear: string; term: string; closed: boolean }
export function Settings({ course, members, me }: { course: C; members: Member[]; me: string }) {
  const details = useAct(), people = useAct(), end = useAct(), toast = useToast(), router = useRouter(), [f, setF] = useState(course), [who, setWho] = useState<'ta' | 'professor' | null>(null), [erase, setErase] = useState(false);
  const box = (k: 'name' | 'batch' | 'academicYear' | 'term', label: string) => <Field label={label}><input className="input" disabled={course.closed} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></Field>;
  return <div className="grid two">
    <section className="card stack"><h2>Course</h2><form className="stack" onSubmit={e => { e.preventDefault(); void details.act(() => saveDetails({ courseId: course.id, name: f.name, batch: f.batch, academicYear: f.academicYear, term: f.term }), () => toast('Course details saved')); }}>
      {box('name', 'Course name')}<div className="grid two">{box('term', 'Term')}{box('academicYear', 'Academic year')}</div>{box('batch', 'Batch')}<ErrorText>{details.error}</ErrorText>{!course.closed && <div><button className="btn" disabled={details.busy}>Save</button></div>}</form></section>
    <div className="stack">
      <section className="card stack"><div><h2>People</h2><p className="soft">A TA can enter marks and send exam mails. Statistics, standings and settings stay with the professors.</p></div>
        <div className="people">{members.map(m => <div key={m.id} className="person"><div><span className="strong">{m.name}</span>{m.id === me && ' (you)'}<div className="soft small">{m.email}</div></div><span className="chip">{m.waiting ? 'Invited' : m.role === 'ta' ? 'TA' : 'Professor'}</span>{m.id !== me && !course.closed && <button className="link small" disabled={people.busy} onClick={() => people.act(() => removeMember({ courseId: course.id, userId: m.id }), () => { toast(`${m.name} no longer has access`); router.refresh(); })}>Remove<span className="sr"> {m.name}</span></button>}</div>)}</div>
        <ErrorText>{people.error}</ErrorText>{!course.closed && <div className="row"><button className="btn" onClick={() => setWho('ta')}>Invite a TA</button><button className="btn light" onClick={() => setWho('professor')}>Add a professor</button></div>}</section>
      <section className="card stack"><div><h2>{course.closed ? 'This course is closed' : 'Close the course'}</h2><p className="soft">{course.closed ? 'It stays in the archive for as long as you keep it. Reopen it to change something.' : 'When grading is over, close it. It moves to the archive, where everything can be read and nothing can be changed by accident.'}</p></div><ErrorText>{end.error}</ErrorText>
        <div className="row"><button className={`btn${course.closed ? '' : ' light'}`} disabled={end.busy} onClick={() => end.act(() => setClosed({ courseId: course.id, closed: !course.closed }), () => toast(course.closed ? 'Course reopened' : 'Course closed'))}>{course.closed ? 'Reopen the course' : 'Close the course'}</button><button className="link push" onClick={() => setErase(true)}>Delete the course</button></div></section>
    </div>
    {who && <AddPerson courseId={course.id} role={who} onClose={() => { setWho(null); router.refresh(); }} />}
    {erase && <Erase course={course} onClose={() => setErase(false)} />}
  </div>;
}

function AddPerson({ courseId, role, onClose }: { courseId: string; role: 'ta' | 'professor'; onClose: () => void }) {
  const { busy, error, act } = useAct(), toast = useToast(), [f, setF] = useState({ name: '', email: '' }), [made, setMade] = useState<{ link: string | null; mailed: boolean } | null>(null);
  if (made?.link) return <Dialog title={`${f.name} has access`} onClose={onClose} footer={<button className="btn" onClick={onClose}>Done</button>}><div className="stack"><p>{made.mailed ? 'We have mailed them a link to choose a password. You can also pass it on yourself.' : 'Send them this link, so that they can choose a password. It works once, for seven days.'}</p><CopyLink link={made.link} /></div></Dialog>;
  const save = () => (role === 'ta' ? act(() => inviteTa({ courseId, ...f }), d => { if (d.link) setMade(d); else { toast(`${f.name} has access`); onClose(); } }) : act(() => addCoProfessor({ courseId, email: f.email }), () => { toast('Professor added'); onClose(); }));
  return <Dialog title={role === 'ta' ? 'Invite a TA' : 'Add a professor'} sub={role === 'ta' ? 'They can enter marks and send exam mails for this course, and nothing else.' : 'They can do everything you can in this course.'} onClose={onClose} locked={busy} footer={<><button className="btn" form="person" disabled={busy}>{role === 'ta' ? 'Give access' : 'Add'}</button><button className="btn light" onClick={onClose}>Cancel</button></>}>
    <form id="person" className="stack" onSubmit={e => { e.preventDefault(); void save(); }}>{role === 'ta' && <Field label="Name"><input className="input" required autoFocus value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>}<Field label="Email" hint={role === 'professor' ? 'The address they sign in with' : undefined}><input className="input" type="email" required value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field><ErrorText>{error}</ErrorText></form></Dialog>;
}

function Erase({ course, onClose }: { course: C; onClose: () => void }) {
  const { busy, error, act } = useAct(), [name, setName] = useState('');
  return <Dialog title="Delete this course?" onClose={onClose} locked={busy} footer={<><button className="btn danger" disabled={busy || name.trim() !== course.name} onClick={() => act(() => deleteCourse({ courseId: course.id, name }))}>Delete for good</button><button className="btn light" onClick={onClose}>Keep it</button></>}>
    <div className="stack"><p>All its students, marks, mails and history are deleted. This cannot be undone. To keep them, close the course instead.</p><Field label={`Type “${course.name}” to confirm`}><input className="input" value={name} onChange={e => setName(e.target.value)} autoComplete="off" /></Field><ErrorText>{error}</ErrorText></div></Dialog>;
}
