import 'server-only';
import nodemailer, { type Transporter } from 'nodemailer';
import { env } from './env';

export interface Outgoing { to: string; subject: string; html: string; text: string; replyTo?: string[]; messageId?: string; attachments?: { filename: string; content: Buffer; cid?: string; contentDisposition?: 'inline' | 'attachment' }[] }

const keep = globalThis as unknown as { marksMail?: Transporter };
function transport() {
  if (!env.mail.ready) throw new Error('The sending mailbox is not set up yet.');
  return (keep.marksMail ??= nodemailer.createTransport({
    host: env.mail.host, port: env.mail.port, secure: env.mail.port === 465,
    // Marks must never travel unencrypted. The one exception is a test server on this same machine.
    requireTLS: env.mail.port !== 465 && env.mail.host !== 'localhost', ignoreTLS: env.mail.host === 'localhost',
    auth: { user: env.mail.user, pass: env.mail.password },
    pool: true, maxConnections: 3, maxMessages: 100, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  }));
}
export async function sendMail(m: Outgoing) {
  await transport().sendMail({ from: { name: env.mail.fromName, address: env.mail.from! }, ...m });
}

/** What went wrong, and whether it is the mailbox (stop everything) or this one address (carry on). */
export function readError(e: unknown): { mailbox: boolean; unsure: boolean; text: string } {
  const x = e as { code?: string; responseCode?: number; response?: string; command?: string; message?: string };
  const said = `${x.response ?? ''} ${x.message ?? ''}`;
  if (/application-specific password/i.test(said)) return { mailbox: true, unsure: false, text: 'Gmail wants an app password, not the normal one. Create one at myaccount.google.com/apppasswords and put it in MAIL_PASSWORD.' };
  if (x.code === 'EAUTH' || x.responseCode === 535 || x.responseCode === 534) return { mailbox: true, unsure: false, text: 'The sending mailbox refused its password. Check MAIL_USER and MAIL_PASSWORD.' };
  if (/5\.4\.5|4\.2\.1|daily.*limit|sending limit|quota|rate limit/i.test(said)) return { mailbox: true, unsure: false, text: "The sending mailbox has reached Google's daily limit. The rest can go out tomorrow." };
  if (/not set up/.test(said)) return { mailbox: true, unsure: false, text: 'The sending mailbox is not set up yet.' };
  if (x.responseCode && x.responseCode >= 500) return { mailbox: false, unsure: false, text: `Refused: ${(x.response ?? '').slice(0, 160)}` };
  // The connection dropped after the message was handed over: it may or may not have gone.
  if (x.command === 'DATA' || (x.code === 'ETIMEDOUT' && x.command !== 'CONN')) return { mailbox: false, unsure: true, text: 'The connection dropped while this email was going out. It may have arrived.' };
  return { mailbox: true, unsure: false, text: 'The email server could not be reached.' };
}
