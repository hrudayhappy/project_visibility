import { FlaskConical, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SampleButton } from '@/components/sample-button';
import { Tour, type Tip } from '@/components/tour';
import { Capsules } from '@/components/ui';
import { cumulative, fmt, plural } from '@/lib/engine';
import { requireUser } from '@/server/auth';
import { coursesOf, sendsOf } from '@/server/courses';
import { db } from '@/server/db';
import { env } from '@/server/env';
import { mailed, nextStep } from '@/server/status';

export const metadata: Metadata = { title: 'Courses' };
const TIPS: Tip[] = [
  { at: 'first', text: 'Start here. Drop in the marks sheet you already keep, and the course sets itself up.' },
  { at: 'sample', text: 'Or look around first, in a course with made-up students.' },
  { at: 'course', text: 'Your course. Click it to open the marksheet, or a section to see only that one.' },
  { at: 'next', text: 'What comes next is always here, one click away.' },
];
export default async function Home() {
  const user = await requireUser();
  if (user.role === 'admin') redirect('/people');
  const all = await Promise.all((await coursesOf(user.id, false)).map(async ({ course, role }) => {
    const [sent, sends] = await Promise.all([mailed(course.id), sendsOf(db(), course.id)]), open = sends.find(s => s.status === 'sending' || s.status === 'paused');
    return { course, role, next: nextStep(course, sent, open ? { id: open.id, left: (open.counts.queued ?? 0) + (open.counts.sending ?? 0) } : null), covered: cumulative(course).covered };
  }));
  const prof = user.role === 'professor';
  return <>
    <div className="top"><div><h1>Your courses</h1>{all.length > 0 && <p className="soft">{plural(all.length, 'course')} this term, {plural(all.reduce((n, a) => n + a.course.students.length, 0), 'student')}</p>}</div>{prof && all.length > 0 && <Link className="btn" href="/courses/new"><Plus size={19} />Add course</Link>}</div>
    {!env.mail.live && prof && <div className="banner"><FlaskConical size={20} /><span>Practice mode for now: every email comes to you. Once the platform goes live, students will start getting them.</span></div>}
    {!all.length ? prof ? <div className="grid two"><div className="card dark empty" style={{ minHeight: 320, alignContent: 'space-between' }}><h2 style={{ fontSize: '2rem', maxWidth: '14ch' }}>Add your first course</h2><p className="soft">Drop in the marks sheet you already keep. The sections, the students and the marks are read from it.</p><Link className="btn orange" data-tour="first" href="/courses/new"><Plus size={19} />Add course</Link></div>
      <div className="card empty" style={{ minHeight: 320, alignContent: 'space-between' }}><h2>Look around first</h2><p className="soft">Open a sample course with 128 made-up students and marks. You can change anything in it, and delete it when you are done.</p><span data-tour="sample"><SampleButton /></span></div></div>
      : <div className="card empty"><h2>No courses yet</h2><p>A professor has to give you access to a course. It will show up here.</p></div>
      : <div className="courses">{all.map(({ course: c, role, next, covered }) => <article key={c.id} className="card course" data-tour="course">
        <div className="stack tight"><h2><Link href={`/courses/${c.id}`}>{c.name}</Link></h2><p className="soft">{[c.term, c.academicYear, plural(c.students.length, 'student')].filter(Boolean).join(' · ')}</p><div className="row tight">{c.sections.map(s => <Link key={s.id} className="chip" href={`/courses/${c.id}?section=${s.id}`}>Section {s.name}</Link>)}</div></div>
        {role === 'professor' && <div className="stack tight"><div><span className="big">{fmt(covered)}</span> <span className="soft">of 100 marks assessed</span></div><Capsules value={covered} label={`${fmt(covered)} of 100 marks assessed`} /></div>}
        <div className="next" data-tour="next"><span className={next.loud ? 'strong' : 'soft'}>{next.text}</span><Link className={`btn sm ${next.loud ? 'orange' : 'light'}`} href={next.href}>{next.button}</Link></div>
      </article>)}</div>}
    {prof && <Tour id="home" tips={TIPS} />}
  </>;
}
