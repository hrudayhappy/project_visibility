import Link from 'next/link';
import { type PickColumn, SendDesk } from '@/components/send-desk';
import { type Exam, codeOf, cumulative, examState, fmt, mailCode, markOf, plural, studentsIn, withoutEntry } from '@/lib/engine';
import { logoHere, renderMail } from '@/lib/mail';
import { planStats, spotCheck } from '@/lib/plan';
import { openCourse, sendsOf } from '@/server/courses';
import { db } from '@/server/db';
import { env } from '@/server/env';
import { planFor, sentToday } from '@/server/sends';
import { mailed } from '@/server/status';

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ section?: string; exam?: string; everyone?: string; student?: string }> }) {
  const { course, role } = await openCourse((await params).id), q = await searchParams;
  const held = course.exams.filter(e => examState(course, e) !== 'empty');
  if (!held.length) return <div className="card empty"><h2>There are no marks to send yet</h2><p>Enter or upload the marks of a component first. Then you can check every email here before it goes out.</p><Link className="btn" href={`/courses/${course.id}`}>Enter marks</Link></div>;

  const [sent, sends, today] = await Promise.all([mailed(course.id), sendsOf(db(), course.id), sentToday(db())]);
  const due = (e: Exam) => course.students.some(s => { const m = markOf(course, e.id, s.id); return m != null && sent[e.id]?.[s.id] !== mailCode(m, e); });
  // Start on the newest exam that still has something to send.
  const standing = q.exam === 'standing' && role === 'professor', exam = held.find(e => e.id === q.exam) ?? held.findLast(due) ?? held[held.length - 1];
  const section = course.sections.find(s => s.id === q.section) ?? null, input = { kind: standing ? 'standing' as const : 'exam' as const, examId: standing ? null : exam.id, sectionId: standing ? null : section?.id ?? null, everyone: q.everyone === '1' };
  const made = (await planFor(db(), course, input))!, { plan } = made, unfinished = sends.find(s => s.kind === input.kind && s.examId === input.examId && (s.status === 'sending' || s.status === 'paused'));
  const show = plan.recipients.find(r => r.studentId === q.student) ?? plan.recipients[0], preview = show ? renderMail(plan.snapshot, show.payload) : null;
  const cum = cumulative(course), columns: PickColumn[] = held.map(e => {
    const state = examState(course, e), left = withoutEntry(course, e.id).length, wait = due(e);
    return { id: e.id, name: e.name, of: `out of ${fmt(e.max)}`, state: wait ? (state === 'partial' ? 'partial' : 'due') : 'sent', note: state === 'partial' ? `${plural(left, 'student has', 'students have')} no entry for ${e.name} yet.` : wait ? `${e.name} is ready to send.` : `${e.name} has been sent to everyone.` };
  });
  if (role === 'professor') columns.push({ id: 'standing', name: 'Total so far', of: `out of ${fmt(cum.covered)}`, state: cum.included.length ? 'due' : 'empty', note: cum.included.length ? 'Tells each student where they stand over everything so far.' : 'No component has an entry for every student yet.' });
  const group = studentsIn(course, input.sectionId), few = group.slice(0, 5).map(s => ({ id: s.id, name: s.name, values: columns.map(c => (c.id === 'standing' ? (cum.included.length ? fmt(cum.by.get(s.id)!.earned) : '') : codeOf(markOf(course, c.id, s.id)))) }));
  return <SendDesk key={made.fingerprint} courseId={course.id} input={input} fingerprint={made.fingerprint} practice={made.practice} mailReady={env.mail.ready}
    columns={columns} waiting={course.exams.filter(e => !held.includes(e)).map(e => e.name)} few={few} classSize={group.length} sentBefore={sends.length} sections={course.sections} blocked={plan.blocked} missing={plan.missing.map(s => `${s.name} (${s.roll})`)} upToDate={plan.upToDate}
    people={plan.recipients.map(r => ({ id: r.studentId, name: r.payload.name, email: r.email }))} corrections={plan.recipients.filter(r => 'was' in r.payload).length} spot={spotCheck(course, plan)} stats={planStats(plan)} covered={plan.snapshot.kind === 'standing' ? { of: plan.snapshot.covered, included: plan.snapshot.included, left: plan.snapshot.left } : null}
    room={Math.max(0, env.mail.dailyLimit - today)} unfinished={unfinished?.id ?? null} shown={show?.studentId ?? null} preview={preview && { subject: preview.subject, html: logoHere(preview.html) }} />;
}
