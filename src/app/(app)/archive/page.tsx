import { Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cumulative, fmt, fmtMark, markOf, plural, rollKey } from '@/lib/engine';
import { requireUser } from '@/server/auth';
import { coursesOf } from '@/server/courses';

export const metadata: Metadata = { title: 'Archive' };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireUser(), q = ((await searchParams).q ?? '').trim().slice(0, 80);
  if (user.role !== 'professor') notFound();
  const closed = (await coursesOf(user.id, true)).filter(c => c.role === 'professor'), all = q ? [...(await coursesOf(user.id, false)).filter(c => c.role === 'professor'), ...closed] : closed;
  const key = rollKey(q), found = q.length > 1 ? all.flatMap(({ course: c }) => c.students.filter(s => s.name.toLowerCase().includes(q.toLowerCase()) || (/\d/.test(key) && rollKey(s.roll).includes(key))).map(s => ({ c, s, st: cumulative(c).by.get(s.id)! }))).slice(0, 50) : [];
  const years = [...new Set(closed.map(c => c.course.academicYear || 'Other years'))];
  return <>
    <div className="top"><div><h1>Archive</h1><p className="soft">Courses you have closed, with every mark as it was. Look up any student across all your courses.</p></div></div>
    <form className="row nowrap" style={{ maxWidth: 620, marginBottom: 24 }}><input className="input" type="search" name="q" defaultValue={q} placeholder="A student’s name or roll number" aria-label="Find a student" /><button className="btn"><Search size={18} />Find</button></form>
    <div className="stack">
      {q.length > 1 && <section className="card stack"><h2>{found.length ? plural(found.length, 'result') : `Nobody matches “${q}”`}</h2>{found.map(({ c, s, st }) => <div key={c.id + s.id} className="person"><div><div className="strong">{s.name} <span className="soft small">{s.roll}</span></div><div className="soft"><Link href={`/courses/${c.id}`}>{c.name}</Link>{[c.term, c.academicYear].filter(Boolean).map(x => `, ${x}`)}</div><div className="small">{c.exams.filter(e => markOf(c, e.id, s.id) != null).map(e => `${e.name} ${fmtMark(markOf(c, e.id, s.id))}`).join(', ')}</div></div>{st.score != null && <span className="strong num">{fmt(st.earned)} of {fmt(st.outOf)}</span>}</div>)}</section>}
      {!closed.length && !q && <div className="card empty"><h2>Nothing in the archive yet</h2><p>When a course is over, open its Settings and close it. It moves here and stays readable for as long as you keep it.</p></div>}
      {!q && years.map(y => <section key={y} className="card stack"><h2>{y}</h2><div className="table-wrap"><table className="plain"><tbody>{closed.filter(c => (c.course.academicYear || 'Other years') === y).map(({ course: c }) => <tr key={c.id}><td><Link className="strong" href={`/courses/${c.id}`}>{c.name}</Link></td><td>{c.term}</td><td>{c.batch}</td><td>{c.sections.map(s => s.name).join(', ')}</td><td className="r">{plural(c.students.length, 'student')}</td></tr>)}</tbody></table></div></section>)}
    </div></>;
}
