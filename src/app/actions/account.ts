'use server';
import { timingSafeEqual } from 'node:crypto';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { z } from 'zod';
import { checkPassword, endSession, hashPassword, limitLogins, limitResets, makeLink, passwordProblem, signIn, startSession, useLinkToSetPassword } from '@/server/auth';
import { db } from '@/server/db';
import { env } from '@/server/env';
import { giveLogin, tellOwner } from '@/server/logins';
import { sendMail } from '@/server/mailer';
import { note } from '@/server/notes';
import { Problem } from '@/server/problem';
import { run } from '@/server/run';

const email = z.email('Enter a valid email address.').max(254).transform(s => s.trim().toLowerCase());
const name = z.string().trim().min(2, 'Enter a name.').max(100);
const password = z.string().max(200);

export async function signInAction(input: unknown) {
  return run(z.object({ email, password }), input, async d => { await signIn(d.email, d.password); }, 'nobody');
}
export async function signOutAction() { await endSession(); redirect('/login'); }

export async function choosePassword(input: unknown) {
  return run(z.object({ token: z.string().max(100), password }), input, async d => { await useLinkToSetPassword(d.token, d.password); }, 'nobody');
}

/** Always answers the same, so nobody can use it to find out who has an account. */
export async function forgotPassword(input: unknown) {
  return run(z.object({ email }), input, async d => {
    if (!env.mail.ready) throw new Problem('Reset emails are not switched on yet. Ask the person who runs the platform for a new link.');
    await limitResets(d.email);
    after(async () => {
      const [u] = await db()`select id, name from app.users where lower(email) = ${d.email} and active`;
      if (!u) return;
      const link = await makeLink(db(), u.id, '1 hour');
      await sendMail({ to: d.email, ...note('Choose a new password', `Dear ${u.name}, use the button below to choose a new password. It works once, for one hour. If you did not ask for this, ignore this email.`, { label: 'Choose a new password', link }) });
    });
  }, 'nobody');
}

/** The answer is the same whether or not the address has an account. What differs is the email, and only its owner reads that. */
export async function askForLogin(input: unknown) {
  return run(z.object({ email }), input, async d => {
    if (!env.mail.ready) throw new Problem('Logins by email are not switched on yet. Ask the person who runs the platform for one.');
    await limitLogins(d.email);
    if (await giveLogin(d.email)) after(() => tellOwner(d.email));
  }, 'nobody');
}

export async function changeName(input: unknown) {
  return run(z.object({ name }), input, async (d, user) => { await db()`update app.users set name = ${d.name} where id = ${user.id}`; });
}
export async function changePassword(input: unknown) {
  return run(z.object({ old: password, next: password }), input, async (d, user) => {
    const [u] = await db()`select password_hash from app.users where id = ${user.id}`;
    if (!(await checkPassword(d.old, u.password_hash))) throw new Problem('Your current password is not right.');
    const bad = passwordProblem(d.next);
    if (bad) throw new Problem(bad);
    await db()`update app.users set password_hash = ${await hashPassword(d.next)} where id = ${user.id}`;
    await db()`delete from app.sessions where user_id = ${user.id}`;
    await startSession(user.id);
  });
}

/** Only works while the platform has no accounts at all, and only with the code set on the host. */
export async function firstAccount(input: unknown) {
  return run(z.object({ code: z.string().max(200), name, email, password }), input, async d => {
    const code = env.setupCode, pad = (s: string) => Buffer.from(s.padEnd(200).slice(0, 200));
    if (!code || code.length < 8 || !timingSafeEqual(pad(code), pad(d.code.trim()))) { await new Promise(r => setTimeout(r, 800)); throw new Problem('That setup code is not right.'); }
    const bad = passwordProblem(d.password);
    if (bad) throw new Problem(bad);
    const hash = await hashPassword(d.password);
    const id = await db().begin(async tx => {
      await tx`lock table app.users in exclusive mode`;
      if ((await tx`select 1 from app.users limit 1`).length) throw new Problem('The platform is already set up. Sign in instead.');
      return (await tx`insert into app.users ${tx({ name: d.name, email: d.email, role: 'admin', password_hash: hash })} returning id`)[0].id as string;
    });
    await startSession(id);
  }, 'nobody');
}

/* ---------- people, for the administrator ---------- */

const adminOnly = (role: string) => { if (role !== 'admin') throw new Problem('Only the administrator can do that.'); };

async function invite(id: string, to: string, who: string, by: string) {
  const link = await makeLink(db(), id, '7 days');
  let mailed = false;
  if (env.mail.ready) {
    try { await sendMail({ to, ...note('Your account is ready', `Dear ${who}, ${by} has set up an account for you on the marks platform. Choose a password to get started. The button works once, for seven days.`, { label: 'Choose a password', link }) }); mailed = true; }
    catch (e) { console.error(e); }
  }
  return { link, mailed };
}

export async function addProfessor(input: unknown) {
  return run(z.object({ name, email }), input, async (d, user) => {
    adminOnly(user.role);
    if ((await db()`select 1 from app.users where lower(email) = ${d.email}`).length) throw new Problem('Someone with that email already has an account.');
    const [u] = await db()`insert into app.users ${db()({ name: d.name, email: d.email, role: 'professor' })} returning id`;
    return invite(u.id, d.email, d.name, user.name);
  });
}
export async function newLink(input: unknown) {
  return run(z.object({ id: z.uuid() }), input, async (d, user) => {
    adminOnly(user.role);
    const [u] = await db()`select id, name, email from app.users where id = ${d.id} and active`;
    if (!u) throw new Problem('That account is switched off.');
    return invite(u.id, u.email, u.name, user.name);
  });
}
export async function setActive(input: unknown) {
  return run(z.object({ id: z.uuid(), active: z.boolean() }), input, async (d, user) => {
    adminOnly(user.role);
    if (d.id === user.id) throw new Problem('You cannot switch off your own account.');
    await db()`update app.users set active = ${d.active} where id = ${d.id}`;
    if (!d.active) { await db()`delete from app.sessions where user_id = ${d.id}`; await db()`delete from app.links where user_id = ${d.id}`; }
  });
}

/** Lets someone who got their login by themselves email students for real. */
export async function allowEmails(input: unknown) {
  return run(z.object({ id: z.uuid() }), input, async (d, user) => { adminOnly(user.role); await db()`update app.users set practice_since = null where id = ${d.id}`; });
}

/* ---------- people on a course ---------- */

export async function addCoProfessor(input: unknown) {
  return run(z.object({ courseId: z.uuid(), email }), input, async (d, user) => {
    const { change } = await import('@/server/courses');
    await change(user, d.courseId, 'own', async tx => {
      const [u] = await tx`select id from app.users where lower(email) = ${d.email} and role = 'professor' and active`;
      if (!u) throw new Problem('No professor has an account with that email yet. Ask the person who runs the platform to add them.');
      await tx`insert into app.course_members ${tx({ course_id: d.courseId, user_id: u.id, role: 'professor' })} on conflict do nothing`;
    }, { sameRev: true, log: `Added ${d.email} as a professor` });
  });
}
export async function removeMember(input: unknown) {
  return run(z.object({ courseId: z.uuid(), userId: z.uuid() }), input, async (d, user) => {
    const { change } = await import('@/server/courses');
    await change(user, d.courseId, 'own', async tx => {
      await tx`delete from app.course_members where course_id = ${d.courseId} and user_id = ${d.userId}`;
      if (!(await tx`select 1 from app.course_members where course_id = ${d.courseId} and role = 'professor'`).length) throw new Problem('A course needs at least one professor.');
    }, { sameRev: true, log: 'Removed someone from the course' });
  });
}
