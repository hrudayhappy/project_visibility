import 'server-only';
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { db, type Sql } from './db';
import { env } from './env';
import { Problem } from './problem';

const scrypt = promisify(scryptCb) as (p: string, s: Buffer, n: number, o: object) => Promise<Buffer>;
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const COOKIE = 'marks_session', DAYS = 7;

export type Role = 'admin' | 'professor' | 'ta';
export interface User { id: string; name: string; email: string; role: Role }

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt:${salt.toString('base64')}:${(await scrypt(password.normalize('NFKC'), salt, 64, COST)).toString('base64')}`;
}
export async function checkPassword(password: string, stored: string | null) {
  const [, salt, hash] = (stored ?? `scrypt:${Buffer.alloc(16).toString('base64')}:${Buffer.alloc(64).toString('base64')}`).split(':');
  const made = await scrypt(password.normalize('NFKC'), Buffer.from(salt, 'base64'), 64, COST);
  return timingSafeEqual(made, Buffer.from(hash, 'base64')) && !!stored;
}
export function passwordProblem(p: string) {
  if (p.length < 10) return 'Use at least 10 characters. A short sentence works well.';
  if (p.length > 200) return 'Use fewer than 200 characters.';
  if (/^(.)\1+$|^(password|1234567890|qwertyuiop)/i.test(p)) return 'That password is too easy to guess.';
  return null;
}

async function tooMany(keys: [string, number][], within = '15 minutes', say = 'Too many attempts. Wait 15 minutes and try again.') {
  const sql = db();
  for (const [key, limit] of keys) {
    const [{ n }] = await sql`select count(*)::int as n from app.login_attempts where key = ${key} and at > now() - ${within}::interval`;
    if (n >= limit) throw new Problem(say);
  }
}
const note = (keys: [string, number][]) => db()`insert into app.login_attempts ${db()(keys.map(([key]) => ({ key })))}`;
async function attemptKeys(what: string, email: string): Promise<[string, number][]> {
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0].trim() || 'local', id = hashToken(email.toLowerCase());
  // The campus shares a few addresses, so the limit per address alone is generous.
  return [[`${what}:${id}:${ip}`, 8], [`${what}:${id}`, 30], [`${what}:${ip}`, 100]];
}

export async function startSession(userId: string) {
  const token = randomBytes(32).toString('base64url');
  await db()`insert into app.sessions (token_hash, user_id, expires_at) values (${hashToken(token)}, ${userId}, now() + ${`${DAYS} days`}::interval)`;
  await db()`update app.users set last_login_at = now() where id = ${userId}`;
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: DAYS * 86400 });
}
export async function endSession() {
  const jar = await cookies(), token = jar.get(COOKIE)?.value;
  if (token) await db()`delete from app.sessions where token_hash = ${hashToken(token)}`;
  jar.delete(COOKIE);
}

export async function signIn(email: string, password: string) {
  const keys = await attemptKeys('in', email);
  await tooMany(keys);
  const [u] = await db()`select id, password_hash, active from app.users where lower(email) = ${email.toLowerCase()}`;
  // A password copied out of an email often brings a space along.
  const stored = u?.password_hash ?? null, right = await checkPassword(password, stored) || (password !== password.trim() && await checkPassword(password.trim(), stored));
  if (!right || !u.active) { await note(keys); throw new Problem('That email and password do not match an account.'); }
  await startSession(u.id);
}

/** Who is signed in, or null. Read once per request. */
export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [u] = await db()<User[]>`select u.id, u.name, u.email, u.role from app.sessions s join app.users u on u.id = s.user_id
    where s.token_hash = ${hashToken(token)} and s.expires_at > now() and u.active`;
  return u ? { ...u } : null;
});
export async function requireUser(): Promise<User> { return (await currentUser()) ?? redirect('/login'); }

/** A one-time link with which someone sets their password. Any earlier link stops working. */
export async function makeLink(sql: Sql, userId: string, valid: '7 days' | '1 hour') {
  const token = randomBytes(32).toString('base64url');
  await sql`delete from app.links where user_id = ${userId}`;
  await sql`insert into app.links (token_hash, user_id, expires_at) values (${hashToken(token)}, ${userId}, now() + ${valid}::interval)`;
  return `${env.appUrl}/welcome/${token}`;
}
export async function readLink(token: string) {
  const [u] = await db()<{ id: string; name: string; email: string }[]>`select u.id, u.name, u.email from app.links l join app.users u on u.id = l.user_id
    where l.token_hash = ${hashToken(token)} and l.used_at is null and l.expires_at > now() and u.active`;
  return u ?? null;
}
export async function useLinkToSetPassword(token: string, password: string) {
  const bad = passwordProblem(password);
  if (bad) throw new Problem(bad);
  const hash = await hashPassword(password);
  const userId = await db().begin(async tx => {
    const [l] = await tx`update app.links set used_at = now() where token_hash = ${hashToken(token)} and used_at is null and expires_at > now() returning user_id`;
    if (!l) throw new Problem('This link has expired or was already used. Ask for a new one.');
    await tx`update app.users set password_hash = ${hash} where id = ${l.user_id}`;
    await tx`delete from app.sessions where user_id = ${l.user_id}`;
    return l.user_id as string;
  });
  await startSession(userId);
}
/** Three reset mails per person and place in 15 minutes is plenty. */
export async function limitResets(email: string) {
  const [[both], [person], [place]] = await attemptKeys('reset', email), keys: [string, number][] = [[both, 3], [person, 6], [place, 60]];
  await tooMany(keys); await note(keys);
}
/** Anyone can ask for a login, so the whole site gives out 80 a day at most. That also keeps the mailbox free for marks. */
export async function limitLogins(email: string) {
  const [[both], [person], [place]] = await attemptKeys('login', email), keys: [string, number][] = [[both, 3], [person, 4], [place, 40]], all: [string, number][] = [['login:all', 80]];
  await tooMany(keys); await tooMany(all, '1 day', 'Many people asked for a login today. Try again tomorrow, or ask the person who runs the platform.');
  await note([...keys, ...all]);
}
