import Link from 'next/link';
import { SendDesk } from '@/components/send-desk';
import { type Exam, examState, mailCode, markOf } from '@/lib/engine';
import { renderMail } from '@/lib/mail';
import { planStats, spotCheck } from '@/lib/plan';
import { openCourse, sendsOf } from '@/server/courses';
import { db } from '@/server/db';
import { env } from '@/server/env';
import { planFor, sentToday } from '@/server/sends';
import { mailed } from '@/server/status';

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ section?: string; exam?: string; everyone?: string; student?: string }> }) {
  const { course, role } = await openCourse((await params).id), q = await searchParams;
  const held = course.exams.filter(e => examState(course, e) !== 'empty');
  if (!held.length) return <div className="card empty"><h2>There are no marks to send yet</h2><p>Enter or upload the marks of an exam first. Then you can check every mail here before it goes out.</p><Link className="btn" href={`/courses/${course.id}`}>Enter marks</Link></div>;

  const [sent, sends, today] = await Promise.all([mailed(course.id), sendsOf(db(), course.id), sentToday(db())]);
  const due = (e: Exam) => course.students.some(s => { const m = markOf(course, e.id, s.id); return m != null && sent[e.id]?.[s.id] !== mailCode(m, e); });
  // Start on the newest exam that still has something to send.
  const standing = q.exam === 'standing' && role === 'professor', exam = held.find(e => e.id === q.exam) ?? held.findLast(due) ?? held[held.length - 1];
  const section = course.sections.find(s => s.id === q.section) ?? null, input = { kind: standing ? 'standing' as const : 'exam' as const, examId: standing ? null : exam.id, sectionId: standing ? null : section?.id ?? null, everyone: q.everyone === '1' };
  const made = (await planFor(db(), course, input))!, { plan } = made, unfinished = sends.find(s => s.kind === input.kind && s.examId === input.examId && (s.status === 'sending' || s.status === 'paused'));
  const show = plan.recipients.find(r => r.studentId === q.student) ?? plan.recipients[0], preview = show ? renderMail(plan.snapshot, show.payload) : null;
  return <SendDesk key={made.fingerprint + (show?.studentId ?? '')} courseId={course.id} input={input} fingerprint={made.fingerprint} practice={made.practice} mailReady={env.mail.ready} canStand={role === 'professor'}
    exams={held.map(e => ({ id: e.id, name: e.name, due: due(e) }))} sections={course.sections} blocked={plan.blocked} missing={plan.missing.map(s => `${s.name} (${s.roll})`)} upToDate={plan.upToDate}
    people={plan.recipients.map(r => ({ id: r.studentId, name: r.payload.name, email: r.email }))} corrections={plan.recipients.filter(r => 'was' in r.payload).length} spot={spotCheck(course, plan)} stats={planStats(plan)} covered={plan.snapshot.kind === 'standing' ? { of: plan.snapshot.covered, included: plan.snapshot.included, left: plan.snapshot.left } : null}
    room={Math.max(0, env.mail.dailyLimit - today)} unfinished={unfinished?.id ?? null} shown={show?.studentId ?? null} preview={preview && { subject: preview.subject, html: preview.html }} />;
}
