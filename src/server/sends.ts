import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { type Course, cumulative, mailCode, markOf } from '@/lib/engine';
import { type ExamPayload, type Snapshot, type StandingPayload, renderMail } from '@/lib/mail';
import { logo } from './notes';
import { type Plan, type PlanInput, makePlan, planText, spotCheck } from '@/lib/plan';
import type { User } from './auth';
import { change, lastSent, loadCourse, membersOf } from './courses';
import { db, type Sql } from './db';
import { env } from './env';
import { readError, sendMail } from './mailer';
import { Problem } from './problem';

/** What a professor reads while emails do not reach students yet. */
export const practiceNote = (c: Course) => (!env.mail.live ? 'Practice mode for now: every email comes to you. Once the platform goes live, students will start getting them.' : c.practiceOnly ? 'Practice mode for now: every email comes to you. Students will start getting them once the administrator allows it.' : 'This is a sample course, so every email comes to you.');
/** Practice is part of it: whoever saw "practice" on the page must never press send and reach students. */
export const fingerprint = (p: Plan, practice: boolean) => createHash('sha256').update(planText(p) + (practice ? '\npractice' : '')).digest('hex');
/**
 * Sample courses use made-up addresses, so they can only ever be practised with. The same goes for a professor
 * who got a login by themselves and is not yet known to the administrator.
 */
export const isPractice = (c: Course) => !env.mail.live || !!c.practiceOnly || c.students.every(s => /@example\.(edu|com|org)$/.test(s.email));

export async function planFor(sql: Sql, course: Course, input: PlanInput) {
  const [members, last] = await Promise.all([membersOf(sql, course.id), lastSent(sql, course.id, input.kind, input.kind === 'exam' ? input.examId ?? null : null)]);
  const professors = members.filter(m => m.role === 'professor');
  const plan = makePlan(course, professors.map(m => m.name), last, input);
  const practice = isPractice(course);
  return plan && { plan, fingerprint: fingerprint(plan, practice), practice, replyTo: professors.map(m => m.email) };
}

export async function sentToday(sql: Sql) {
  const [{ n }] = await sql`select count(*)::int as n from app.messages where sent_at > now() - interval '24 hours'`;
  return n as number;
}

/** Creates the send. Refuses unless what is in the database now is exactly what the professor was shown. */
export async function startSend(user: User, courseId: string, input: PlanInput & { requestId: string; fingerprint: string; leaveOut: boolean }) {
  return change(user, courseId, 'send', async (tx, course) => {
    if ((await tx`select 1 from app.sends where id = ${input.requestId}`).length) return input.requestId; // A second press of the same button.
    if (input.kind === 'standing' && (await tx`select 1 from app.course_members where course_id = ${courseId} and user_id = ${user.id} and role = 'ta'`).length) throw new Problem('Only a professor can send the cumulative standing.');
    const made = await planFor(tx, course, input);
    if (!made) throw new Problem('That component no longer exists.');
    const { plan, practice } = made;
    if (plan.blocked.length) throw new Problem(plan.blocked[0]);
    if (made.fingerprint !== input.fingerprint) throw new Problem('Something changed since this page was opened, so nothing was sent. Reload the page and check again.');
    if (plan.missing.length && !input.leaveOut) throw new Problem('Some students have no entry. Confirm that they get no email.');
    if (!plan.recipients.length) throw new Problem('Every student already has this email.');
    const [busy] = await tx`select 1 from app.sends where course_id = ${courseId} and kind = ${input.kind} and exam_id is not distinct from ${input.kind === 'exam' ? input.examId! : null} and status in ('sending', 'paused')`;
    if (busy) throw new Problem('An earlier send of this is not finished. Continue it or stop it first.');
    // Practice shows what would happen with a handful of mails, not a full inbox.
    const sample = new Set(spotCheck(plan)), to = practice ? plan.recipients.filter(r => sample.has(r.payload.roll)) : plan.recipients;
    const examId = input.kind === 'exam' ? input.examId! : null;
    await tx`insert into app.sends (id, course_id, kind, practice, exam_id, title, section_id, rev, fingerprint, snapshot, created_by)
      values (${input.requestId}, ${courseId}, ${input.kind}, ${practice}, ${examId}, ${plan.title}, ${input.sectionId ?? null}, ${course.rev}, ${made.fingerprint}, ${tx.json(plan.snapshot as never)}, ${user.id})`;
    await tx`insert into app.messages ${tx(to.map((r, i) => ({ send_id: input.requestId, course_id: courseId, student_id: r.studentId, exam_id: examId, email: r.email, value: r.value, payload: tx.json(r.payload as never), position: i })) as never)}`;
    return input.requestId;
  }, { sameRev: true, log: `Sent out emails: ${input.kind === 'exam' ? 'component marks' : 'where everyone stands so far'}` });
}

/** Is what this mail says still true? Asked again for every single mail, right before it leaves. */
function stillTrue(course: Course, kind: string, m: { student_id: string; exam_id: string | null; email: string; value: string }, rev: number) {
  const s = course.students.find(x => x.id === m.student_id);
  if (!s || s.email !== m.email) return false;
  if (kind === 'exam') {
    const exam = course.exams.find(e => e.id === m.exam_id), mark = exam && markOf(course, exam.id, s.id);
    return mark != null && mailCode(mark, exam!) === m.value;
  }
  if (course.rev === rev) return true;
  const st = cumulative(course).by.get(s.id)!;
  return `${st.earned}/${st.outOf}` === m.value;
}

/**
 * Sends queued mails until they run out or the time is up. Several of these can run at once
 * (two open tabs, say): each mail is claimed by one of them, so none goes out twice.
 */
export async function work(sendId: string, until: number): Promise<void> {
  const sql = db();
  const [send] = await sql`select s.*, u.email as sender from app.sends s left join app.users u on u.id = s.created_by where s.id = ${sendId}`;
  if (!send || send.status !== 'sending') return;
  const replyTo = (await membersOf(sql, send.course_id)).filter(m => m.role === 'professor').map(m => m.email);
  // A mail claimed long ago belongs to a run that died part-way. Nobody can say whether it left.
  await sql`update app.messages set status = 'unsure', error = 'The connection dropped while this email was going out. It may have arrived.' where send_id = ${sendId} and status = 'sending' and claimed_at < now() - interval '3 minutes'`;
  const pause = (note: string) => sql`update app.sends set status = 'paused', note = ${note} where id = ${sendId} and status = 'sending'`;

  while (Date.now() < until) {
    const room = env.mail.dailyLimit - await sentToday(sql);
    if (room <= 0) { await pause("Today's limit of the sending mailbox is used up. The rest can go out tomorrow."); return; }
    const batch = await sql`update app.messages set status = 'sending', claimed_at = now() where id in (
      select m.id from app.messages m join app.sends s on s.id = m.send_id where m.send_id = ${sendId} and m.status = 'queued' and s.status = 'sending' order by m.position limit ${Math.min(3, room)} for update of m skip locked) returning *`;
    if (!batch.length) break;
    const course = await loadCourse(sql, send.course_id);
    const stops = await Promise.all(batch.map(async (m): Promise<string | null> => {
      if (!course || !stillTrue(course, send.kind, m as never, send.rev)) {
        await sql`update app.messages set status = 'changed', error = 'The mark or address changed after the send began, so this email was held back.' where id = ${m.id}`;
        return null;
      }
      const mail = renderMail(send.snapshot as Snapshot, m.payload as ExamPayload | StandingPayload);
      try {
        await sendMail({ ...mail, attachments: [logo], to: send.practice ? send.sender : m.email, subject: send.practice ? `[Practice, for ${m.email}] ${mail.subject}` : mail.subject, replyTo, messageId: `<${m.id}@${(env.mail.from ?? 'x@marks').split('@')[1]}>` });
        await sql`update app.messages set status = 'sent', sent_at = now(), error = null where id = ${m.id}`;
        return null;
      } catch (e) {
        const why = readError(e);
        await sql`update app.messages set status = ${why.mailbox ? 'queued' : why.unsure ? 'unsure' : 'failed'}, claimed_at = null, error = ${why.mailbox ? null : why.text} where id = ${m.id}`;
        return why.mailbox ? why.text : null;
      }
    }));
    const stop = stops.find(Boolean);
    if (stop) { await pause(stop); return; }
  }
  await sql`update app.sends set status = 'done', note = null where id = ${sendId} and status = 'sending' and not exists (select 1 from app.messages where send_id = ${sendId} and status in ('queued', 'sending'))`;
}

export async function resumeSend(user: User, courseId: string, sendId: string) {
  await change(user, courseId, 'send', tx => tx`update app.sends set status = 'sending', note = null where id = ${sendId} and course_id = ${courseId} and status = 'paused'`, { sameRev: true });
}
export async function stopSend(user: User, courseId: string, sendId: string) {
  await change(user, courseId, 'send', async tx => {
    await tx`update app.sends set status = 'stopped', note = null where id = ${sendId} and course_id = ${courseId} and status in ('sending', 'paused')`;
    await tx`update app.messages set status = 'cancelled' where send_id = ${sendId} and course_id = ${courseId} and status = 'queued'`;
  }, { sameRev: true, evenClosed: true, log: 'Stopped a send' });
}

/** Sends the professor one real mail from the plan, to look at in their own inbox. */
export async function sendCopy(user: User, course: Course, input: PlanInput, studentId: string) {
  const made = await planFor(db(), course, { ...input, everyone: true });
  const r = made?.plan.recipients.find(x => x.studentId === studentId);
  if (!made || !r) throw new Problem('That preview is out of date. Reload the page.');
  const mail = renderMail(made.plan.snapshot, r.payload);
  try { await sendMail({ ...mail, attachments: [logo], to: user.email, subject: `[Copy for you] ${mail.subject}`, messageId: `<${randomUUID()}@marks>` }); }
  catch (e) { throw new Problem(readError(e).text); }
}
