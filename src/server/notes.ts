import 'server-only';
import { LOGO_PNG } from '@/lib/logo-data';
import { LOGO_CID, esc, letterhead } from '@/lib/mail';

/** Goes with every mail that shows the institute's logo. */
export const logo = { filename: 'iim-lucknow.png', content: Buffer.from(LOGO_PNG, 'base64'), cid: LOGO_CID, contentDisposition: 'inline' as const };

/** A short mail about an account: a line of text, and if needed some details, a button and a last line. */
export function note(title: string, body: string, button?: { label: string; link: string }, more: { rows?: [string, string][]; foot?: string } = {}) {
  const { rows = [], foot } = more, line = 'font-size:16px;line-height:1.55;margin:0 0 24px';
  return {
    subject: title, attachments: [logo], text: [body, rows.map(([k, v]) => `${k}: ${v}`).join('\n'), button && `${button.label}: ${button.link}`, foot].filter(Boolean).join('\n\n'),
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#f3f3f3;padding:24px 8px;font-family:Figtree,Helvetica,Arial,sans-serif;color:#141414"><table role="presentation" align="center" width="100%" style="max-width:520px;background:#ffffff;border-radius:20px"><tr><td style="padding:28px 32px 32px">${letterhead('Marks platform')}<div style="font-size:24px;font-weight:600;margin:26px 0 12px">${esc(title)}</div><p style="${line}">${esc(body)}</p>${rows.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;background:#f3f3f3;border-radius:14px">${rows.map(([k, v], i) => `<tr><td style="padding:${i ? 0 : 18}px 20px 18px"><div style="font-size:14px;color:#5c5c5c;margin-bottom:3px">${esc(k)}</div><div style="font-size:19px;font-weight:600;word-break:break-all">${esc(v)}</div></td></tr>`).join('')}</table>` : ''}${button ? `<a href="${esc(button.link)}" style="display:inline-block;background:#141414;color:#ffffff;text-decoration:none;font-size:16px;font-weight:600;padding:14px 24px;border-radius:26px">${esc(button.label)}</a>` : ''}${foot ? `<p style="font-size:14px;line-height:1.55;color:#5c5c5c;margin:24px 0 0">${esc(foot)}</p>` : ''}</td></tr></table></body></html>`,
  };
}
