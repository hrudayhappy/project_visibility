// Works out exactly who gets which mail, before anything is sent. The screen shows this plan,
// the professor confirms it, and the server works it out again from the database. If the two
// differ in any way, nothing goes out.
import { type Course, type Student, cumulative, isEmail, isNum, mailCode, markOf, stats, studentsIn, totalWeight } from './engine';
import type { ExamPayload, Snapshot, StandingPayload } from './mail';

export interface Recipient { studentId: string; email: string; value: string; payload: ExamPayload | StandingPayload }
export interface Plan {
  snapshot: Snapshot; recipients: Recipient[];
  /** Students who will get nothing because they have no entry yet. */
  missing: Student[];
  /** Students left out because their last mail already says the same. */
  upToDate: number;
  /** Reasons this cannot be sent at all. */
  blocked: string[];
  title: string;
}
/** The value last mailed to each student for this exam, or for the cumulative standing. */
export type LastSent = Record<string, string>;
export interface PlanInput { kind: 'exam' | 'standing'; examId?: string | null; sectionId?: string | null; everyone?: boolean }

const inWords = (code: string) => (code === 'AB' ? 'absent' : code === 'EX' ? 'excused' : code.replace('/', ' out of '));

export function makePlan(c: Course, professors: string[], last: LastSent, input: PlanInput): Plan | null {
  const blocked: string[] = [];
  if (c.closed) blocked.push('This course is closed. Reopen it in Settings to send emails.');
  const bad = c.students.filter(s => !isEmail(s.email));
  if (bad.length) blocked.push(`${bad[0].name} has no valid email address${bad.length > 1 ? `, and neither do ${bad.length - 1} others` : ''}. Fix it under Students.`);
  const who = studentsIn(c, input.kind === 'exam' ? input.sectionId : null);

  if (input.kind === 'exam') {
    const exam = c.exams.find(e => e.id === input.examId);
    if (!exam) return null;
    const missing = who.filter(s => markOf(c, exam.id, s.id) == null);
    const marked = who.filter(s => markOf(c, exam.id, s.id) != null);
    const over = marked.filter(s => { const m = markOf(c, exam.id, s.id); return isNum(m) && (m > exam.max || m < 0); });
    if (over.length) blocked.push(`${over[0].name} has a mark above the maximum.`);
    const sections: Extract<Snapshot, { kind: 'exam' }>['sections'] = {};
    for (const sec of c.sections) {
      const values = studentsIn(c, sec.id).map(s => markOf(c, exam.id, s.id)).filter(isNum).sort((a, b) => a - b);
      if (marked.some(s => s.sectionId === sec.id)) sections[sec.id] = { name: sec.name, values };
    }
    const chosen = input.everyone ? marked : marked.filter(s => last[s.id] !== mailCode(markOf(c, exam.id, s.id)!, exam));
    if (!marked.length) blocked.push(`No marks have been entered for ${exam.name} yet.`);
    const place = input.sectionId ? `Section ${c.sections.find(s => s.id === input.sectionId)?.name}` : c.sections.length > 1 ? 'All sections' : `Section ${c.sections[0]?.name}`;
    return {
      title: `${exam.name}, ${place}`, missing, blocked, upToDate: marked.length - chosen.length,
      snapshot: { kind: 'exam', course: c.name, professors, exam: { name: exam.name, max: exam.max }, sections },
      recipients: chosen.map(s => {
        const mark = markOf(c, exam.id, s.id)!, value = mailCode(mark, exam), was = last[s.id];
        return { studentId: s.id, email: s.email, value, payload: { name: s.name, roll: s.roll, sectionId: s.sectionId, mark, ...(was != null && was !== value ? { was: inWords(was) } : {}) } };
      }),
    };
  }

  const cum = cumulative(c), values = [...cum.by.values()].map(s => s.score).filter(isNum).sort((a, b) => a - b);
  if (!cum.included.length) blocked.push('No component has an entry for every student yet, so there is no standing to send.');
  if (totalWeight(c) > 100) blocked.push('The weightages add up to more than 100. Fix them on the Marks page.');
  const value = (s: Student) => { const st = cum.by.get(s.id)!; return `${st.earned}/${st.outOf}`; };
  const recipients = cum.included.length ? c.students.filter(s => input.everyone || last[s.id] !== value(s)) : [];
  return {
    title: 'Cumulative standing', missing: [], blocked, upToDate: cum.included.length ? c.students.length - recipients.length : 0,
    snapshot: {
      kind: 'standing', course: c.name, professors, sections: c.sections.filter(s => studentsIn(c, s.id).length).map(s => s.name), covered: cum.covered, left: cum.left,
      included: cum.included.map(e => e.name), values,
      best: c.groups.flatMap(g => { const of = cum.included.filter(e => e.groupId === g.id).length; return of > g.best ? [{ id: g.id, name: g.name, best: g.best, of }] : []; }),
    },
    recipients: recipients.map(s => ({ studentId: s.id, email: s.email, value: value(s), payload: { name: s.name, roll: s.roll, standing: cum.by.get(s.id)! } })),
  };
}

/** Everything the professor saw, as one string to compare. */
export const planText = (p: Plan) => JSON.stringify([p.title, p.snapshot, p.recipients.map(r => [r.studentId, r.email, r.value, r.payload])]);

/** A few marks to hold against the professor's own sheet: the ends, the middle, and the first and last on the list. */
export function spotCheck(c: Course, plan: Plan): { name: string; roll: string; value: string }[] {
  const all = plan.recipients.map(r => ({ r, n: r.payload && 'mark' in r.payload ? r.payload.mark : (r.payload as StandingPayload).standing.score }));
  const byMark = all.filter(x => isNum(x.n)).sort((a, b) => (a.n as number) - (b.n as number));
  const pick = [all[0], byMark[0], byMark[Math.floor(byMark.length / 2)], byMark[byMark.length - 1], all[all.length - 1], all.find(x => x.n === 'AB')].filter(Boolean);
  return [...new Set(pick as (typeof all))].map(({ r, n }) => ({ name: r.payload.name, roll: r.payload.roll, value: n === 'AB' ? 'Absent' : n === 'EX' ? 'Excused' : String(Math.round((n as number) * 100) / 100) }));
}
export const planStats = (p: Plan) => (p.snapshot.kind === 'exam' ? Object.values(p.snapshot.sections).map(s => ({ name: s.name, stats: stats(s.values) })) : [{ name: 'All sections', stats: stats(p.snapshot.values) }]);
