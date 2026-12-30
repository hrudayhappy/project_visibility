import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { Course, Mark } from '@/lib/engine';
import type { LastSent } from '@/lib/plan';
import { requireUser, type User } from './auth';
import { db, type Sql, type Tx } from './db';
import { Problem } from './problem';

export interface Member { id: string; name: string; email: string; role: 'professor' | 'ta'; waiting: boolean }

/** Reads a whole course. Callers must have checked access first. */
export async function loadCourse(sql: Sql, id: string): Promise<Course | null> {
  const [c] = await sql`select id, name, batch, academic_year, term, rev, closed_at from app.courses where id = ${id}`;
  if (!c) return null;
  const [sections, students, exams, groups, marks, professors] = await Promise.all([
    sql`select id, name from app.sections where course_id = ${id} order by name`,
    sql`select s.id, s.section_id, s.roll, s.name, s.email from app.students s join app.sections x on x.id = s.section_id where s.course_id = ${id} and s.active order by x.name, s.position, s.roll_key`,
    sql`select id, name, max, weight, group_id from app.exams where course_id = ${id} order by position, name`,
    sql`select id, name, best from app.groups where course_id = ${id} order by name`,
    sql`select m.exam_id, m.student_id, m.status, m.value from app.marks m join app.students s on s.id = m.student_id where m.course_id = ${id} and s.active`,
    sql`select u.name, u.practice_since from app.course_members m join app.users u on u.id = m.user_id where m.course_id = ${id} and m.role = 'professor' order by m.added_at`,
  ]);
  const by: Course['marks'] = Object.fromEntries(exams.map(e => [e.id, {}]));
  for (const m of marks) by[m.exam_id][m.student_id] = (m.status === 'mark' ? m.value : m.status === 'absent' ? 'AB' : 'EX') as Mark;
  return {
    id: c.id, name: c.name, batch: c.batch, academicYear: c.academic_year, term: c.term, rev: c.rev, closed: !!c.closed_at, professors: professors.map(p => p.name), practiceOnly: professors.some(p => p.practice_since),
    sections: sections.map(s => ({ id: s.id, name: s.name })),
    students: students.map(s => ({ id: s.id, sectionId: s.section_id, roll: s.roll, name: s.name, email: s.email })),
    exams: exams.map(e => ({ id: e.id, name: e.name, max: e.max, weight: e.weight, groupId: e.group_id })),
    groups: groups.map(g => ({ id: g.id, name: g.name, best: g.best })), marks: by,
  };
}

const isId = (s: string) => /^[0-9a-f-]{36}$/i.test(s);
export async function roleIn(sql: Sql, courseId: string, userId: string): Promise<'professor' | 'ta' | null> {
  if (!isId(courseId)) return null;
  const [m] = await sql`select role from app.course_members where course_id = ${courseId} and user_id = ${userId}`;
  return m?.role ?? null;
}

/** For pages: the course and the visitor's role in it. Anyone else gets "not found", which does not confirm that it exists. */
export const openCourse = cache(async (id: string) => {
  const user = await requireUser(), role = await roleIn(db(), id, user.id);
  if (!role) notFound();
  const course = await loadCourse(db(), id);
  if (!course) notFound();
  return { user, role, course };
});
/** The parts of a course a TA cannot open. */
export async function openAsProfessor(id: string) {
  const all = await openCourse(id);
  if (all.role !== 'professor') notFound();
  return all;
}

export type Need = 'marks' | 'send' | 'own';
/**
 * The only way anything in a course is changed. Checks access, locks the course so that two people
 * cannot save over each other, records who did it, and moves the course's revision on.
 */
export async function change<T>(user: User, courseId: string, need: Need, fn: (tx: Tx, course: Course) => Promise<T>, opt: { source?: string; evenClosed?: boolean; sameRev?: boolean; log?: string } = {}): Promise<T> {
  return await db().begin(async tx => {
    const role = await roleIn(tx, courseId, user.id);
    if (!role) throw new Problem('You do not have access to this course.');
    if (need === 'own' && role !== 'professor') throw new Problem('Only a professor of this course can do that.');
    const [lock] = await tx`select closed_at from app.courses where id = ${courseId} for update`;
    if (!lock) throw new Problem('This course no longer exists.');
    if (lock.closed_at && !opt.evenClosed) throw new Problem('This course is closed. Reopen it in Settings to make changes.');
    await tx`select set_config('app.user', ${user.id}, true), set_config('app.source', ${opt.source ?? 'typed'}, true)`;
    const course = (await loadCourse(tx, courseId))!;
    const out = await fn(tx, course);
    if (!opt.sameRev) await tx`update app.courses set rev = rev + 1 where id = ${courseId}`;
    if (opt.log) await tx`insert into app.audit (course_id, user_id, action) values (${courseId}, ${user.id}, ${opt.log})`;
    return out;
  }) as T;
}

export async function membersOf(sql: Sql, courseId: string): Promise<Member[]> {
  return (await sql`select u.id, u.name, u.email, m.role, u.password_hash is null as waiting from app.course_members m join app.users u on u.id = m.user_id where m.course_id = ${courseId} order by m.role, m.added_at`).map(m => ({ ...m })) as Member[];
}

/** What each student was last told. Mails that failed, bounced or went to an address since corrected do not count. */
export async function lastSent(sql: Sql, courseId: string, kind: 'exam' | 'standing', examId: string | null): Promise<LastSent> {
  const rows = await sql`select distinct on (m.student_id) m.student_id, m.value from app.messages m join app.sends s on s.id = m.send_id join app.students st on st.id = m.student_id and lower(st.email) = lower(m.email)
    where m.course_id = ${courseId} and s.kind = ${kind} and not s.practice and m.exam_id is not distinct from ${examId} and m.status = 'sent'
    order by m.student_id, m.sent_at desc`;
  return Object.fromEntries(rows.map(r => [r.student_id, r.value]));
}

export interface SendRow { id: string; kind: 'exam' | 'standing'; examId: string | null; title: string; status: string; note: string | null; practice: boolean; by: string | null; at: string; counts: Record<string, number>; total: number }
export async function sendsOf(sql: Sql, courseId: string, sendId?: string): Promise<SendRow[]> {
  const rows = await sql`select s.id, s.kind, s.exam_id, s.title, s.status, s.note, s.practice, u.name as by, s.created_at,
      (select coalesce(jsonb_object_agg(x.status, x.n), '{}') from (select status, count(*)::int as n from app.messages where send_id = s.id group by status) x) as counts
    from app.sends s left join app.users u on u.id = s.created_by where s.course_id = ${courseId} ${sendId ? sql`and s.id = ${sendId}` : sql``} order by s.created_at desc limit 200`;
  return rows.map(r => ({ id: r.id, kind: r.kind, examId: r.exam_id, title: r.title, status: r.status, note: r.note, practice: r.practice, by: r.by, at: r.created_at.toISOString(), counts: r.counts, total: (Object.values(r.counts) as number[]).reduce((a, b) => a + b, 0) }));
}

export async function coursesOf(userId: string, closed: boolean) {
  const ids = await db()`select c.id, m.role, c.created_at from app.courses c join app.course_members m on m.course_id = c.id where m.user_id = ${userId} and (c.closed_at is not null) = ${closed} order by c.created_at desc`;
  return await Promise.all(ids.map(async r => ({ role: r.role as 'professor' | 'ta', course: (await loadCourse(db(), r.id))! })));
}
