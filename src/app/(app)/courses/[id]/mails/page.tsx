import Link from 'next/link';
import { When } from '@/components/when';
import { plural } from '@/lib/engine';
import { openCourse, sendsOf } from '@/server/courses';
import { db } from '@/server/db';

const word: Record<string, string> = { sending: 'Going out', paused: 'Waiting', stopped: 'Stopped', done: 'Finished' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { course } = await openCourse((await params).id), sends = await sendsOf(db(), course.id);
  if (!sends.length) return <div className="card empty"><h2>No emails yet</h2><p>Everything you send is kept here: who got which mark, when, and any address that did not work.</p></div>;
  return <div className="card table-wrap" style={{ margin: 0 }}><table className="plain"><thead><tr><th>Email</th><th>Sent by</th><th>When</th><th className="r">Delivered</th><th /></tr></thead><tbody>{sends.map(s => { const bad = (s.counts.failed ?? 0) + (s.counts.bounced ?? 0) + (s.counts.unsure ?? 0); return <tr key={s.id}><td><Link className="strong" href={`/courses/${course.id}/mails/${s.id}`}>{s.title}</Link> {s.practice && <span className="chip">Practice</span>}</td><td>{s.by ?? 'A former user'}</td><td><When at={s.at} /></td><td className="r">{s.counts.sent ?? 0} of {s.total}</td><td>{bad ? <span className="chip bad">{plural(bad, 'problem')}</span> : <span className={`chip${s.status === 'done' ? '' : ' on'}`}>{word[s.status]}</span>}</td></tr>; })}</tbody></table></div>;
}
