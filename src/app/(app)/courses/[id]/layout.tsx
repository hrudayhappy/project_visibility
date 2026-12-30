import { FlaskConical, Lock } from 'lucide-react';
import type { Metadata } from 'next';
import { CourseTabs } from '@/components/course-nav';
import { plural } from '@/lib/engine';
import { openCourse } from '@/server/courses';
import { env } from '@/server/env';
import { isPractice } from '@/server/sends';
import { mailed, readyToSend } from '@/server/status';

type P = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { return { title: (await openCourse((await params).id)).course.name }; }
export default async function CourseLayout({ children, params }: P & { children: React.ReactNode }) {
  const { course: c, role } = await openCourse((await params).id), due = !c.closed && readyToSend(c, await mailed(c.id));
  return <>
    <div className="top"><div><h1>{c.name}</h1><p className="soft">{[c.term, c.academicYear, c.batch, plural(c.students.length, 'student')].filter(Boolean).join(' · ')}</p></div>
      {c.closed ? <div className="banner pill"><Lock size={18} /><span>This course is closed. Everything can be read, and nothing can be changed.</span></div> : isPractice(c) && c.students.length > 0 && <div className="banner pill"><FlaskConical size={18} /><span>{env.mail.live && c.practiceOnly ? 'Practice mode: every email comes to you until the administrator allows emails to students' : 'Practice mode: every email comes to you, not to students'}</span></div>}</div>
    <CourseTabs id={c.id} role={role} sections={c.sections} due={due} />
    {children}
  </>;
}
