import 'server-only';
import { esc } from '@/lib/mail';

/** A short mail about an account: one line of text and one button. */
export function note(title: string, body: string, button: string, link: string) {
  return {
    subject: title, text: `${body}\n\n${button}: ${link}`,
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#f3f3f3;padding:24px 8px;font-family:Figtree,Helvetica,Arial,sans-serif;color:#141414"><table role="presentation" align="center" width="100%" style="max-width:520px;background:#ffffff;border-radius:20px"><tr><td style="padding:32px"><div style="font-size:24px;font-weight:600;margin:0 0 12px">${esc(title)}</div><p style="font-size:16px;line-height:1.55;margin:0 0 24px">${esc(body)}</p><a href="${esc(link)}" style="display:inline-block;background:#141414;color:#ffffff;text-decoration:none;font-size:16px;font-weight:600;padding:14px 24px;border-radius:26px">${esc(button)}</a></td></tr></table></body></html>`,
  };
}
