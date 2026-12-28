import { Settings } from '@/components/settings';
import { When } from '@/components/when';
import { membersOf, openAsProfessor } from '@/server/courses';
import { db } from '@/server/db';

const word = (v: string | null) => (v == null ? 'empty' : v === 'AB' ? 'Absent' : v === 'EX' ? 'Excused' : v);
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { course, user } = await openAsProfessor((await params).id);
  const [members, marks, acts] = await Promise.all([membersOf(db(), course.id),
    db()`select h.id, h.at, h.exam_name, h.old_value, h.new_value, h.source, s.name, u.name as by from app.mark_history h join app.students s on s.id = h.student_id left join app.users u on u.id = h.changed_by where h.course_id = ${course.id} and (h.old_value is not null or h.source = 'typed') order by h.id desc limit 100`,
    db()`select a.id, a.at, a.action, u.name as by from app.audit a left join app.users u on u.id = a.user_id where a.course_id = ${course.id} order by a.id desc limit 100`]);
  const rows = [...marks.map(m => ({ key: `m${m.id}`, at: m.at as Date, by: m.by as string, text: `${m.name}, ${m.exam_name}: ${word(m.old_value)} became ${word(m.new_value)}${m.source === 'typed' ? '' : ` (${m.source})`}` })), ...acts.map(a => ({ key: `a${a.id}`, at: a.at as Date, by: a.by as string, text: a.action as string }))].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 100);
  return <div className="stack">
    <Settings course={{ id: course.id, name: course.name, batch: course.batch, academicYear: course.academicYear, term: course.term, closed: course.closed }} members={members} me={user.id} />
    <section className="card stack"><div><h2>History</h2><p className="soft">Who changed what, and when. The latest 100 entries are shown, and nothing here can be edited.</p></div>
      <div className="table-wrap" style={{ maxHeight: 460, overflow: 'auto' }}><table className="plain"><tbody>{rows.map(r => <tr key={r.key}><td>{r.text}</td><td className="soft">{r.by ?? 'A former user'}</td><td className="soft r"><When at={r.at.toISOString()} /></td></tr>)}</tbody></table></div></section>
  </div>;
}
