import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SendProgress } from '@/components/send-progress';
import { When } from '@/components/when';
import { openCourse, sendsOf } from '@/server/courses';
import { db } from '@/server/db';

const word: Record<string, string> = { queued: 'Waiting', sending: 'Going out', sent: 'Sent', failed: 'Not sent', bounced: 'Bounced', unsure: 'May have arrived', cancelled: 'Stopped before sending', changed: 'Held back' };
const order = ['failed', 'bounced', 'unsure', 'changed', 'cancelled', 'sending', 'queued', 'sent'];
export default async function Page({ params }: { params: Promise<{ id: string; send: string }> }) {
  const { id, send } = await params, { course, role } = await openCourse(id);
  const [s] = /^[0-9a-f-]{36}$/i.test(send) ? await sendsOf(db(), id, send) : [];
  if (!s || (s.kind === 'standing' && role !== 'professor')) notFound();
  const rows = (await db()`select m.id, st.name, st.roll, m.email, m.value, m.status, m.error from app.messages m join app.students st on st.id = m.student_id where m.send_id = ${send} order by m.position`).sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const show = (v: string) => (v === 'AB' ? 'Absent' : v === 'EX' ? 'Excused' : v.includes('/') ? v.split('/').map(n => Math.round(Number(n) * 100) / 100).join(' of ') : v);
  return <div className="stack">
    <SendProgress courseId={course.id} initial={s} />
    <section className="card stack"><div><h2>{s.title}</h2><p className="soft"><When at={s.at} />{s.by && `, by ${s.by}`}{s.practice && '. Practice: these went to the person who pressed send'}</p></div>
      <div className="table-wrap"><table className="plain"><thead><tr><th>Student</th><th>Address</th><th className="r">{s.kind === 'exam' ? 'Mark' : 'Score'}</th><th /></tr></thead><tbody>{rows.map(m => <tr key={m.id}><td>{m.name} <span className="soft small">{m.roll}</span></td><td>{m.email}</td><td className="r strong">{show(m.value)}</td><td><span className={`chip${['failed', 'bounced', 'unsure'].includes(m.status) ? ' bad' : ''}`}>{word[m.status]}</span>{m.error && <div className="small soft" style={{ marginTop: 4, maxWidth: '44ch' }}>{m.error}</div>}</td></tr>)}</tbody></table></div>
      <p><Link href={`/courses/${course.id}/mails`}>All emails of this course</Link></p></section>
  </div>;
}
