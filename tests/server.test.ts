// Runs against a real Postgres and a real (local) mail server. Set TEST_DATABASE_URL to an empty database.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import postgres from 'postgres';
import { SMTPServer } from 'smtp-server';
import { simpleParser, type ParsedMail } from 'mailparser';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cumulative } from '@/lib/engine';
import { firstChoices, noFixes, readSheet, type Sheet } from '@/lib/sheet';

const url = process.env.TEST_DATABASE_URL ?? 'postgres://marks:marks@localhost/marks_test';
const PORT = 2599;
Object.assign(process.env, { DATABASE_URL: url, MAIL_HOST: 'localhost', MAIL_PORT: String(PORT), MAIL_USER: 'marks@platform.test', MAIL_PASSWORD: 'x', MAIL_LIVE: 'yes', EMAIL_DOMAIN: 'students.test' });

type S = typeof import('@/server/sends'); type C = typeof import('@/server/courses'); type M = typeof import('@/server/marks');
let sends: S, courses: C, marks: M, sql: ReturnType<typeof import('@/server/db')['db']>, smtp: SMTPServer;
let inbox: ParsedMail[] = [], behave: (to: string) => Error | null = () => null;
const user = { id: '', name: 'Prof. Test', email: 'prof@platform.test', role: 'professor' as const }, other = { ...user, id: '', email: 'other@platform.test' }, ta = { id: '', name: 'TA', email: 'ta@platform.test', role: 'ta' as const };
let id = '';

beforeAll(async () => {
  if (!/test/.test(new URL(url).pathname)) throw new Error('Refusing to wipe a database that is not named as a test database.');
  sql = (await import('@/server/db')).db();
  await sql.unsafe('drop schema if exists app cascade');
  const { migrate } = await import('../scripts/migrate.mjs'); await migrate(url);
  [sends, courses, marks] = await Promise.all([import('@/server/sends'), import('@/server/courses'), import('@/server/marks')]);
  smtp = new SMTPServer({ authOptional: true, disabledCommands: ['STARTTLS'], allowInsecureAuth: true, onAuth: (_a, _s, cb) => cb(null, { user: 'x' }),
    onRcptTo: (a, _s, cb) => cb(behave(a.address)), onData: (stream, _s, cb) => { simpleParser(stream).then(m => { inbox.push(m); cb(); }); } });
  await new Promise<void>(r => smtp.listen(PORT, 'localhost', () => r()));
});
afterAll(async () => { (globalThis as { marksMail?: { close(): void } }).marksMail?.close(); await sql?.end(); await new Promise<void>(r => smtp.close(() => r())); });

const roster = Array.from({ length: 8 }, (_, i) => ({ roll: `PGP/90/00${i + 1}`, name: `Student ${'ABCDEFGH'[i]}`, section: i < 4 ? 'D' : 'E', email: '' }));
beforeEach(async () => {
  inbox = []; behave = () => null; process.env.MAIL_LIVE = 'yes'; process.env.MAIL_DAILY_LIMIT = '450';
  await sql.unsafe('truncate app.users, app.courses, app.login_attempts cascade');
  for (const u of [user, other, ta]) u.id = (await sql`insert into app.users ${sql({ name: u.name, email: u.email, role: u.role })} returning id`)[0].id;
  id = await marks.createCourse(user, { name: 'QAM', batch: '', academicYear: '', term: '', sections: [], students: roster });
});
const load = async () => (await courses.loadCourse(sql, id))!;
const sheetOf = (rows: (string | number | null)[][]) => readSheet('S', [['Roll No', 'Student Name', 'Section', 'Quiz 1'], ...rows]) as Sheet;
const full = (f: (i: number) => string | number | null = i => 10 + i) => roster.map((s, i) => [s.roll, s.name, s.section, f(i)]);
const input = (rows = full()) => { const sheet = sheetOf(rows), choices = firstChoices(sheet, []); choices[3] = { ...choices[3], examId: null, name: 'Quiz 1', max: 20, weight: 10 }; return { sectionId: null, fileName: 'quiz.xlsx', sheet, choices, fix: noFixes() }; };
const send = async (over: Record<string, unknown> = {}, who = user as typeof user | typeof ta) => {
  const c = await load(), what = { kind: 'exam' as const, examId: c.exams[0].id, sectionId: null, everyone: false, ...over } as { kind: 'exam' | 'standing'; examId: string; sectionId: null; everyone: boolean };
  const made = (await sends.planFor(sql, c, what))!, requestId = randomUUID();
  await sends.startSend(who, id, { ...what, requestId, fingerprint: made.fingerprint, leaveOut: true }); return requestId;
};
const go = (sendId: string) => sends.work(sendId, Date.now() + 20_000);

describe('access', () => {
  it('keeps everyone else out of a course, and TAs out of the professor parts', async () => {
    await expect(courses.change(other, id, 'marks', async () => 1)).rejects.toThrow('do not have access');
    await sql`insert into app.course_members ${sql({ course_id: id, user_id: ta.id, role: 'ta' })}`;
    await expect(courses.change(ta, id, 'own', async () => 1)).rejects.toThrow('Only a professor');
    await marks.importMarks(ta, id, input()); await send({}, ta);
    await expect(send({ kind: 'standing' }, ta)).rejects.toThrow('Only a professor');
  });
  it('refuses changes to a closed course', async () => {
    await sql`update app.courses set closed_at = now()`; await expect(marks.importMarks(user, id, input())).rejects.toThrow('closed');
  });
  it('is not readable without the owner role', async () => {
    const open = await sql`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relkind = 'r' and not relrowsecurity`; expect(open).toHaveLength(0);
  });
});

describe('marks', () => {
  it('makes a course with its class and marks from one sheet, or nothing at all', async () => {
    const make = (rows = full(), over = {}) => { const { sectionId: _, ...upload } = input(rows); return marks.createCourse(user, { name: 'MM', batch: 'PGP90', academicYear: '2090-91', term: 'Term I', sections: [], students: roster.map(r => ({ ...r })), upload: { ...upload, ...over } }); };
    const c = (await courses.loadCourse(sql, await make()))!; expect(c.sections.map(s => s.name)).toEqual(['D', 'E']); expect(c.exams[0]).toMatchObject({ name: 'Quiz 1', max: 20, weight: 10 }); expect(c.students.map(s => c.marks[c.exams[0].id][s.id])).toEqual([10, 11, 12, 13, 14, 15, 16, 17]);
    const [h] = await sql`select source, changed_by from app.mark_history where course_id = ${c.id} limit 1`; expect(h).toMatchObject({ source: 'upload of quiz.xlsx', changed_by: user.id });
    await expect(make(full(i => (i ? 10 : 99)))).rejects.toThrow('needs your answer'); expect((await sql`select 1 from app.courses`).length).toBe(2);
  });
  it('stores an upload exactly, with a history of who and how', async () => {
    await marks.importMarks(user, id, input(full(i => (i === 2 ? 'AB' : 10.125 + i))));
    const c = await load(), e = c.exams[0].id; expect(c.students.map(s => c.marks[e][s.id])).toEqual([10.125, 11.125, 'AB', 13.125, 14.125, 15.125, 16.125, 17.125]);
    const h = await sql`select * from app.mark_history`; expect(h).toHaveLength(8); expect(h[0]).toMatchObject({ changed_by: user.id, source: 'upload of quiz.xlsx', exam_name: 'Quiz 1' });
  });
  it('saves nothing at all when one point is still open', async () => {
    for (const bad of [full(i => (i === 7 ? 21 : 10)), full().slice(1), [...full(), ['PGP/90/001', 'Student A', 'D', 3]], full(i => (i ? 10 : null))])
      await expect(marks.importMarks(user, id, input(bad))).rejects.toThrow(/Nothing was saved/);
    expect((await load()).exams).toHaveLength(0);
  });
  it('does not overwrite a mark somebody else has just changed', async () => {
    await marks.importMarks(user, id, input()); const c = await load(), examId = c.exams[0].id, studentId = c.students[0].id;
    expect(await marks.saveCells(user, id, [{ examId, studentId, from: '10', to: '12' }])).toMatchObject({ saved: 1 });
    const late = await marks.saveCells(user, id, [{ examId, studentId, from: '10', to: '15' }, { examId, studentId: c.students[1].id, from: '11', to: '99' }]);
    expect(late.saved).toBe(0); expect(late.refused.map(r => r.now)).toEqual(['12', '11']);
    await marks.saveCells(user, id, [{ examId, studentId, from: '12', to: '' }]); expect((await load()).marks[examId][studentId]).toBeUndefined();
  });
  it('has the database itself refuse a mark above the maximum, and a mark across courses', async () => {
    await marks.importMarks(user, id, input()); const c = await load();
    await expect(sql`update app.marks set value = 20.5`).rejects.toThrow('above the maximum'); await expect(sql`update app.exams set max = 5`).rejects.toThrow('already exist');
    const two = await marks.createCourse(user, { name: 'Two', batch: '', academicYear: '', term: '', sections: [], students: roster }), s2 = (await sql`select id from app.students where course_id = ${two} limit 1`)[0].id;
    await expect(sql`insert into app.marks ${sql({ exam_id: c.exams[0].id, student_id: s2, course_id: id, status: 'mark', value: 1 })}`).rejects.toThrow('foreign key');
  });
  it('never lets two students share an address', async () => {
    await expect(marks.createCourse(user, { name: 'X', batch: '', academicYear: '', term: '', sections: [], students: [...roster, { roll: 'PGP/90/001R', name: 'Repeater', section: 'D', email: '' }] })).rejects.toThrow('share the address');
    expect(await sql`select 1 from app.courses`).toHaveLength(1);
  });
});

describe('mails', () => {
  beforeEach(async () => { await marks.importMarks(user, id, input()); });

  it('gives every student their own mark and nobody else\'s', async () => {
    await go(await send()); expect(inbox).toHaveLength(8);
    const c = await load();
    for (const s of c.students) {
      const mine = inbox.filter(m => (m.to as { text: string }).text === s.email); expect(mine).toHaveLength(1);
      const mark = c.marks[c.exams[0].id][s.id]; expect(mine[0].text).toContain(`Your Quiz 1 mark is ${mark} out of 20.`);
      for (const o of c.students) if (o !== s) { expect(mine[0].html).not.toContain(o.name); expect(mine[0].html).not.toContain(o.roll); expect(mine[0].html).not.toContain(o.email); }
      expect(mine[0].text).toContain(s.sectionId === c.sections[0].id ? 'Mean 11.5, median 11.5, standard deviation 1.12, highest 13, lowest 10' : 'Mean 15.5');
      expect(mine[0].replyTo?.text).toContain(user.email); expect(mine[0].from?.text).toContain('marks@platform.test');
    }
  });
  it('never sends one twice, however many times it is pressed or resumed', async () => {
    const s = await send(); await Promise.all([go(s), go(s), go(s)]); await go(s); expect(inbox).toHaveLength(8);
    await expect(send()).rejects.toThrow('already has this email');
  });
  it('sends nothing if a mark changed after the page was opened', async () => {
    const c = await load(), what = { kind: 'exam' as const, examId: c.exams[0].id, sectionId: null }, made = (await sends.planFor(sql, c, what))!;
    await marks.saveCells(user, id, [{ examId: what.examId, studentId: c.students[0].id, from: '10', to: '11' }]);
    await expect(sends.startSend(user, id, { ...what, requestId: randomUUID(), fingerprint: made.fingerprint, leaveOut: true })).rejects.toThrow('Something changed'); expect(inbox).toHaveLength(0);
  });
  it('holds back a mail whose mark changed while it waited, and later sends the right one', async () => {
    const s = await send(), c = await load(), st = c.students[0];
    await marks.saveCells(user, id, [{ examId: c.exams[0].id, studentId: st.id, from: '10', to: '18' }]); await go(s);
    expect(inbox).toHaveLength(7); expect(inbox.some(m => m.text!.includes(st.name))).toBe(false);
    await go(await send()); expect(inbox).toHaveLength(8); expect(inbox[7].text).toContain('18 out of 20');
  });
  it('sends a correction to that student only', async () => {
    await go(await send()); const c = await load(), st = c.students[3]; inbox = [];
    await marks.saveCells(user, id, [{ examId: c.exams[0].id, studentId: st.id, from: '13', to: '16.5' }]); await go(await send());
    expect(inbox).toHaveLength(1); expect(inbox[0].subject).toBe('Corrected: QAM: your Quiz 1 mark'); expect(inbox[0].text).toContain('An earlier email said 13 out of 20');
  });
  it('mails again when the maximum or the address turns out to be wrong', async () => {
    await go(await send()); inbox = []; await sql`update app.exams set max = 25`; await sql`update app.students set email = 'right@students.test' where roll = 'PGP/90/001'`; await go(await send());
    expect(inbox).toHaveLength(8); expect(inbox.filter(m => m.text!.includes('out of 25') && m.text!.includes('out of 20.'))).toHaveLength(7); expect(inbox.find(m => (m.to as { text: string }).text === 'right@students.test')!.subject).toBe('QAM: your Quiz 1 mark');
  });
  it('carries on past a refused address, and reports it', async () => {
    behave = to => (to.includes('90003') ? Object.assign(new Error('5.1.1 No such user'), { responseCode: 550 }) : null);
    const s = await send(); await go(s); const [row] = await courses.sendsOf(sql, id); expect(row).toMatchObject({ status: 'done', counts: { sent: 7, failed: 1 } }); expect(row.id).toBe(s);
    behave = () => null; await go(await send()); expect(inbox).toHaveLength(8);
  });
  it('pauses at the daily limit and finishes later', async () => {
    process.env.MAIL_DAILY_LIMIT = '5'; const s = await send(); await go(s); expect(inbox).toHaveLength(5);
    expect((await courses.sendsOf(sql, id))[0]).toMatchObject({ status: 'paused', counts: { sent: 5, queued: 3 } });
    process.env.MAIL_DAILY_LIMIT = '450'; await sends.resumeSend(user, id, s); await go(s); expect(new Set(inbox.map(m => (m.to as { text: string }).text)).size).toBe(8); expect(inbox).toHaveLength(8);
  });
  it('sends to nobody but the professor until sending is switched on', async () => {
    process.env.MAIL_LIVE = ''; await go(await send()); expect(inbox.length).toBeGreaterThan(2); expect(inbox.length).toBeLessThan(7);
    expect(new Set(inbox.map(m => (m.to as { text: string }).text))).toEqual(new Set([user.email])); expect(inbox[0].subject).toMatch(/^\[Practice, for pgp9000/);
    process.env.MAIL_LIVE = 'yes'; inbox = []; await go(await send()); expect(inbox).toHaveLength(8);
  });
  it('sends the cumulative standing across sections, to the figures on screen', async () => {
    await go(await send({ kind: 'standing', examId: null })); expect(inbox).toHaveLength(8); const c = await load(), cum = cumulative(c);
    const m = inbox.find(x => (x.to as { text: string }).text === c.students[5].email)!; expect(m.text).toContain(`Your cumulative score is ${cum.by.get(c.students[5].id)!.earned} out of the 10 marks assessed so far.`);
    expect(m.text).toContain('Sections D and E, 8 students'); expect(m.text).toContain('You scored higher than 5 of the 7 others');
  });
});

it('reads bounce reports', async () => {
  const { failedAddresses } = await import('@/server/bounces');
  expect(failedAddresses('From: Mail Delivery Subsystem\r\nX-Failed-Recipients: pgp90001@students.test\r\n\r\nFinal-Recipient: rfc822; PGP90001@students.test\r\nAction: failed\r\n')).toEqual(['pgp90001@students.test']);
  expect(failedAddresses('Final-Recipient: rfc822; a@b.c\r\nAction: delayed\r\n')).toEqual([]);
});

it('restores a nightly backup into an empty database, row for row', async () => {
  await marks.importMarks(user, id, input()); await go(await send());
  const { makeBackup, TABLES } = await import('@/server/backup'), { data } = await makeBackup('correct horse');
  expect(data.includes('Student A')).toBe(false);
  const file = path.join(os.tmpdir(), `marks-${process.pid}.backup`), copy = new URL(url); copy.pathname = `${copy.pathname}_restore`; fs.writeFileSync(file, data);
  const name = copy.pathname.slice(1); await sql.unsafe(`drop database if exists ${name}`); await sql.unsafe(`create database ${name}`);
  const restore = (key: string) => execFileSync('node', ['scripts/restore.mjs', file], { env: { ...process.env, DATABASE_URL: copy.href, BACKUP_KEY: key }, stdio: 'pipe' });
  expect(() => restore('wrong key')).toThrow(); restore('correct horse');
  const there = postgres(copy.href, { prepare: false });
  try { for (const t of TABLES) { const q = `select to_jsonb(x)::text as r from app.${t} x order by 1`; expect(await there.unsafe(q), t).toEqual(await sql.unsafe(q)); } }
  finally { await there.end(); await sql.unsafe(`drop database ${name}`); fs.unlinkSync(file); }
});

describe('getting a login on the sign-in page', () => {
  const load3 = () => Promise.all([import('@/server/logins'), import('@/server/auth')]);
  const passwordIn = (m: ParsedMail) => m.text!.match(/Password: (\S+)/)![1], hashOf = async (email: string) => (await sql`select password_hash from app.users where email = ${email}`)[0].password_hash as string;
  it('emails working details to that person, and tells the owner without the password', async () => {
    const [{ giveLogin, tellOwner }, { checkPassword }] = await load3(), email = 'anita.rao@campus.test';
    expect(await giveLogin(email)).toBe(true); expect(inbox).toHaveLength(1); expect(inbox[0]).toMatchObject({ subject: 'Your login is ready' }); expect(inbox[0].text).toContain(`Email: ${email}`);
    const password = passwordIn(inbox[0]); expect(password).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/); expect(await checkPassword(password, await hashOf(email))).toBe(true);
    expect((await sql`select name, role, password_hash from app.users where email = ${email}`)[0]).toMatchObject({ name: 'Anita Rao', role: 'professor' }); expect(await hashOf(email)).not.toContain(password);
    process.env.OWNER_EMAIL = 'owner@campus.test'; await tellOwner(email); delete process.env.OWNER_EMAIL;
    expect(inbox[1]).toMatchObject({ subject: `New login: ${email}` }); expect([inbox[1].to].flat()[0]!.text).toBe('owner@campus.test'); expect(`${inbox[1].text}${inbox[1].html}`).not.toContain(password);
    await sql`insert into app.users ${sql({ name: 'Admin', email: 'admin@campus.test', role: 'admin' })}`; await tellOwner(email); expect([inbox[2].to].flat()[0]!.text).toBe('admin@campus.test');
  });
  it('gives a new password only until the first sign-in, and never touches an account in use', async () => {
    const [{ giveLogin }, { checkPassword }] = await load3(), email = 'new@campus.test';
    await giveLogin(email); await giveLogin(email); expect(await checkPassword(passwordIn(inbox[0]), await hashOf(email))).toBe(false); expect(await checkPassword(passwordIn(inbox[1]), await hashOf(email))).toBe(true);
    await sql`update app.users set last_login_at = now() where email = ${email}`; const before = await hashOf(email);
    expect(await giveLogin(email)).toBe(false); expect(await hashOf(email)).toBe(before); expect(inbox[2].subject).toBe('You already have a login'); expect(inbox[2].text).toMatch(/\/welcome\/\S+/); expect(inbox[2].text).not.toContain('Password:');
    await sql`update app.users set active = false where email = ${email}`; expect(await giveLogin(email)).toBe(false); expect(inbox[3].subject).toBe('Your login is switched off'); expect(inbox[3].text).not.toContain('/welcome/');
  });
  it('leaves nothing behind when the address refuses the email', async () => {
    const [{ giveLogin }] = await load3(); behave = () => Object.assign(new Error('no such user'), { responseCode: 550 });
    await expect(giveLogin('typo@campus.test')).rejects.toThrow('did not accept'); expect(await sql`select 1 from app.users where email = 'typo@campus.test'`).toHaveLength(0);
  });
  it('keeps such a professor practising until the administrator allows emails to students', async () => {
    await marks.importMarks(user, id, input()); await sql`update app.users set practice_since = now() where id = ${user.id}`;
    const c = await load(), what = { kind: 'exam' as const, examId: c.exams[0].id, sectionId: null, everyone: false }, seen = (await sends.planFor(sql, c, what))!; expect(seen.practice).toBe(true);
    await go(await send()); expect(inbox.length).toBeGreaterThan(0); expect(inbox.every(m => [m.to].flat()[0]!.text === user.email)).toBe(true);
    // Allowed in between: a page that still says "practice" must not reach a student.
    await sql`update app.users set practice_since = null where id = ${user.id}`;
    await expect(sends.startSend(user, id, { ...what, requestId: randomUUID(), fingerprint: seen.fingerprint, leaveOut: true })).rejects.toThrow('Something changed'); expect((await sends.planFor(sql, await load(), what))!.practice).toBe(false);
  });
});
