import 'server-only';
import { type Course, examState, mailCode, markOf, plural, totalWeight, withoutEntry } from '@/lib/engine';
import type { LastSent } from '@/lib/plan';
import { db } from './db';

/** For every exam of a course, what each student was last mailed. */
export async function mailed(courseId: string): Promise<Record<string, LastSent>> {
  const rows = await db()`select distinct on (m.exam_id, m.student_id) m.exam_id, m.student_id, m.value from app.messages m join app.sends s on s.id = m.send_id join app.students st on st.id = m.student_id and lower(st.email) = lower(m.email)
    where m.course_id = ${courseId} and s.kind = 'exam' and not s.practice and m.status = 'sent' order by m.exam_id, m.student_id, m.sent_at desc`;
  const out: Record<string, LastSent> = {};
  for (const r of rows) (out[r.exam_id] ??= {})[r.student_id] = r.value;
  return out;
}

/** Is there a component every student has an entry for, with someone who has not been told? */
export const readyToSend = (c: Course, sent: Record<string, LastSent>) => c.students.length > 0 && c.exams.some(e => examState(c, e) === 'complete' && c.students.some(s => sent[e.id]?.[s.id] !== mailCode(markOf(c, e.id, s.id)!, e)));

export interface Next { text: string; href: string; button: string; loud: boolean }
/** The one thing to do next in a course, so the professor never has to work it out. */
export function nextStep(c: Course, sent: Record<string, LastSent>, unfinished: { id: string; left: number } | null): Next {
  const at = (p: string) => `/courses/${c.id}${p}`;
  if (unfinished) return { text: `${plural(unfinished.left, 'email')} still to go out`, href: at(`/mails/${unfinished.id}`), button: 'Continue', loud: true };
  if (!c.students.length) return { text: 'No students yet', href: at('/students'), button: 'Add the class list', loud: false };
  if (!c.exams.length) return { text: 'Ready for the first marks', href: at(''), button: 'Enter marks', loud: false };
  for (const e of [...c.exams].reverse()) {
    const state = examState(c, e);
    if (state === 'empty') continue;
    if (state === 'partial') return { text: `${e.name}: ${plural(withoutEntry(c, e.id).length, 'student')} without an entry`, href: at(''), button: 'Open marks', loud: false };
    const due = c.students.filter(s => sent[e.id]?.[s.id] !== mailCode(markOf(c, e.id, s.id)!, e)).length;
    if (due) return { text: due === c.students.length ? `${e.name} is ready to send` : `${e.name}: ${plural(due, 'student')} to be told`, href: at(`/send?exam=${e.id}`), button: 'Send', loud: true };
  }
  return totalWeight(c) === 100 && c.exams.every(e => examState(c, e) === 'complete') ? { text: 'Every mark is in and sent', href: at('/statistics'), button: 'See statistics', loud: false } : { text: 'Up to date', href: at(''), button: 'Open marks', loud: false };
}
