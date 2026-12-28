import { FlaskConical, Lock } from 'lucide-react';
import type { Metadata } from 'next';
import { CourseTabs, SendButton } from '@/components/course-nav';
import { plural } from '@/lib/engine';
import { openCourse } from '@/server/courses';
import { isPractice } from '@/server/sends';

type P = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { return { title: (await openCourse((await params).id)).course.name }; }
export default async function CourseLayout({ children, params }: P & { children: React.ReactNode }) {
  const { course: c, role } = await openCourse((await params).id);
  return <>
    <div className="top"><div><h1>{c.name}</h1><p className="soft">{[c.term, c.academicYear, c.batch, plural(c.students.length, 'student')].filter(Boolean).join(' · ')}</p></div>{!c.closed && c.students.length > 0 && <SendButton id={c.id} />}</div>
    {c.closed ? <div className="banner"><Lock size={20} /><span>This course is closed. Everything can be read, and nothing can be changed.</span></div> : isPractice(c) && c.students.length > 0 && <div className="banner"><FlaskConical size={20} /><span>Practice mode: mails for this course come to you, not to the students.</span></div>}
    <CourseTabs id={c.id} role={role} sections={c.sections} />
    {children}
  </>;
}
