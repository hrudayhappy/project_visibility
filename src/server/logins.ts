import 'server-only';
import { randomInt } from 'node:crypto';
import { hashPassword, makeLink } from './auth';
import { db } from './db';
import { env } from './env';
import { readError, sendMail } from './mailer';
import { note } from './notes';
import { Problem } from './problem';

/** Easy to read out and to type: no letters or digits that look alike. */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
export const newPassword = () => Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join('-');
/** A first guess, which its owner can change under Account: anita.rao@… becomes Anita Rao. */
export function nameFrom(email: string) {
  const own = email.split('@')[0].split('+')[0], words = own.split(/[._-]+/).map(w => w.replace(/\d+/g, '')).filter(Boolean);
  return (words.length ? words : [own]).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
}

/**
 * Emails a login to whoever asked for one on the sign-in page. Only that inbox ever gets the password.
 * An address that is already in use keeps its password, so nobody can lock someone else out.
 * Says whether a login was given.
 */
export async function giveLogin(email: string): Promise<boolean> {
  const sql = db(), password = newPassword(), hash = await hashPassword(password);
  if (!(await sql`select 1 from app.users limit 1`).length) throw new Problem('The platform is not set up yet.');
  // Asking again before the first sign-in gives a new password, in case the first email got lost.
  const [given] = await sql`insert into app.users ${sql({ name: nameFrom(email), email, role: 'professor', password_hash: hash, practice_since: new Date() })}
    on conflict (lower(email)) do update set password_hash = excluded.password_hash where app.users.last_login_at is null and app.users.active returning id, name, xmax = 0 as fresh`;
  const [old] = given ? [] : await sql`select id, active from app.users where lower(email) = ${email}`;
  const mail = given ? note('Your login is ready', 'Welcome to the marks platform. Sign in with these details and add your first course.', { label: 'Sign in', link: `${env.appUrl}/login` },
      { rows: [['Email', email], ['Password', password]], foot: `Students see your name as ${given.name}. You can change it, and choose your own password, under Account. If you did not ask for this login, ignore this email.` })
    : old?.active ? note('You already have a login', 'This address already has an account, so nothing has changed. Sign in with the password you have. If you no longer know it, use the button below to choose a new one. It works once, for one hour.', { label: 'Choose a new password', link: await makeLink(sql, old.id, '1 hour') })
    : note('Your login is switched off', 'This address has an account, but it has been switched off. Ask the person who runs the platform to switch it on again.');
  try { await sendMail({ to: email, ...mail }); }
  catch (e) {
    const why = readError(e); console.error(e);
    if (given?.fresh && !why.unsure) await sql`delete from app.users where id = ${given.id} and last_login_at is null`;
    throw new Problem(why.unsure ? 'The connection dropped while the email was going out. Look in your inbox, and ask again if nothing is there.' : why.mailbox ? 'The email could not be sent just now. Try again in a few minutes.' : 'That address did not accept our email. Check it for a typing mistake.');
  }
  return !!given;
}

/** Tells whoever runs the platform who got a login. The password is not in this email. */
export async function tellOwner(email: string) {
  const to = env.ownerEmail ?? (await db()`select email from app.users where role = 'admin' and active`).map(u => u.email).join(', ');
  if (!to) return;
  await sendMail({ to, ...note(`New login: ${email}`, `${email} asked for a login on the sign-in page and has received one. The password went only to them. They see only the courses they add themselves, and someone new can only send practice emails until you allow emails to students. If you do not know them, switch the account off under People.`, { label: 'Open People', link: `${env.appUrl}/people` }) });
}
