// The mails students receive. Tables and inline styles only: no scripts, web fonts or pictures to
// download. The institute's logo travels inside the mail, and everything reads the same without it.
import { type Mark, type Standing, type Stats, bins, fmt, fmtMark, isNum, plural, round, stats } from './engine';

export interface ExamSnapshot {
  kind: 'exam'; course: string; professors: string[]; exam: { name: string; max: number };
  /** Marks of each section, sorted, so that nothing in here says whose mark is whose. */
  sections: Record<string, { name: string; values: number[] }>;
}
export interface StandingSnapshot {
  kind: 'standing'; course: string; professors: string[]; sections: string[]; covered: number; left: string[];
  included: string[]; best: { id: string; name: string; best: number; of: number }[]; values: number[];
}
export type Snapshot = ExamSnapshot | StandingSnapshot;
export interface ExamPayload { name: string; roll: string; sectionId: string; mark: Mark; /** What the last mail said, in words. */ was?: string }
export interface StandingPayload { name: string; roll: string; standing: Standing }
export interface Mail { subject: string; html: string; text: string }

const ink = '#141414', soft = '#5c5c5c', line = '#e4e4e4', pale = '#dcdcdc', well = '#f5f5f5', orange = '#ff6b1a', wash = '#fff1e8';
const font = "font-family:Figtree,'Segoe UI',Helvetica,Arial,sans-serif";
/** The logo's name inside a mail. On a page the same picture comes from the site. */
export const LOGO_CID = 'iim-lucknow', logoHere = (html: string) => html.replaceAll(`cid:${LOGO_CID}`, '/iim-lucknow-small.png');
/** The strip every mail of the platform starts with. */
export const letterhead = (sub: string) => `<table role="presentation" cellpadding="0" cellspacing="0" style="${font}"><tr><td style="padding-right:14px"><img src="cid:${LOGO_CID}" width="54" height="48" alt="IIM Lucknow" style="display:block;border:0"></td><td style="font-size:15px;line-height:1.4;color:${ink}"><b>Indian Institute of Management Lucknow</b><br><span style="font-size:14px;color:${soft}">${sub}</span></td></tr></table>`;
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Class lists are often in capitals. Nobody wants to be greeted that way. */
export const gentle = (name: string) => (name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, a, b) => a + b.toUpperCase()) : name);
const list = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const p = (html: string, style = '') => `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:${ink};${style}">${html}</p>`;

function picture(values: number[], me: number | null, max: number, mean: number) {
  const b = bins(values, max, 12, true), top = Math.max(1, ...b.counts), mine = me == null ? -1 : b.at(me), avg = b.at(mean), w = (100 / b.counts.length).toFixed(3);
  const row = (f: (n: number, i: number) => string, style: string) => `<tr>${b.counts.map((n, i) => `<td width="${w}%" style="padding:0 3px;text-align:center;${style}">${f(n, i)}</td>`).join('')}</tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;border-collapse:collapse;${font}">
${row((n, i) => `${i === mine ? `<div style="margin:0 -8px 6px;background:${ink};color:#ffffff;font-size:13px;line-height:26px;font-weight:700;border-radius:13px">You</div>` : ''}<div style="font-size:13px;line-height:20px;color:${i === mine ? ink : soft};${i === mine ? 'font-weight:700' : ''}">${n || '&nbsp;'}</div><div style="height:${n ? Math.max(8, Math.round(n / top * 130)) : 2}px;background:${i === mine ? orange : n ? pale : line};border-radius:${n ? '8px 8px 0 0' : '0'};font-size:0;line-height:0">&nbsp;</div>`, 'vertical-align:bottom')}
${row((_, i) => fmt(b.from + i * b.step), `border-top:1px solid ${soft};font-size:13px;line-height:24px;color:${soft}`)}
${row((_, i) => (i === avg ? '<div style="margin:0 -14px">&#9650;<br>mean</div>' : '&nbsp;'), `font-size:12px;line-height:14px;color:${ink};height:32px;vertical-align:top`)}
</table>
<p style="margin:6px 0 22px;font-size:13px;line-height:1.5;color:${soft}">How many students scored in each range. Each bar covers ${plural(b.step, 'mark')}, starting from the number under it.</p>`;
}

const figures = (s: Stats) => `<div style="margin:0 -6px 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;border-collapse:separate;border-spacing:6px 0"><tr>${
  ([['Mean', fmt(s.mean)], ['Median', fmt(s.median)], ['Std. dev.', fmt(s.sd)], ['Highest', fmt(s.max)], ['Lowest', fmt(s.min)]] as const).map(([k, v]) => `<td style="background:${well};border-radius:12px;padding:12px 2px;text-align:center;font-size:12px;line-height:1.5;color:${soft}">${k}<br><b style="font-size:16px;letter-spacing:-.2px;color:${ink}">${v}</b></td>`).join('')}</tr></table></div>`;

/** The sentences that say where the student stands. They must be right without the picture. */
export function placeText(values: number[], me: number, who: string): string {
  const s = stats(values)!, below = values.filter(v => v < me - 1e-6).length, level = values.filter(v => Math.abs(v - me) <= 1e-6).length - 1, gap = round(me - s.mean);
  // The lowest in the class is not told so in words. The figures below the picture say it plainly enough.
  const first = s.n < 2 || !below ? '' : `You scored higher than ${below} of the ${s.n - 1} other${s.n === 2 ? '' : 's'} in ${who}${level > 0 ? `, and ${plural(level, 'other has', 'others have')} the same score` : ''}. `;
  return `${first}${gap === 0 ? 'You are exactly at the mean' : `You are ${fmt(Math.abs(gap))} ${gap > 0 ? 'above' : 'below'} the mean`}.`;
}

const CLOSE = 'This email shows your marks only. Nobody else in the class can see them.';
const shell = (snap: Snapshot, title: string, sub: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title></head><body style="margin:0;padding:0;background:#ececec">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ececec"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:20px;${font};color:${ink}">
<tr><td style="padding:18px 26px 16px">${letterhead([snap.course, list(snap.professors)].filter(Boolean).map(esc).join(' &middot; '))}</td></tr>
<tr><td style="background:${ink};padding:22px 26px;color:#ffffff"><div style="font-size:28px;line-height:1.25;font-weight:600">${esc(title)}</div><div style="font-size:14px;line-height:1.6;color:#d6d6d6">${esc(sub)}</div></td></tr>
<tr><td style="padding:24px 26px 26px">${body}
<p style="margin:0;padding-top:16px;border-top:1px solid ${line};font-size:13px;line-height:1.55;color:${soft}">${CLOSE}</p></td></tr></table></td></tr></table></body></html>`;

const big = (a: string, b: string) => `<div style="margin:0 0 12px;color:${ink}"><span style="font-size:56px;line-height:1;font-weight:600;letter-spacing:-1.5px">${a}</span>${b ? ` <span style="font-size:18px;color:${soft}">${b}</span>` : ''}</div>`;
const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const figuresText = (s: Stats) => `Mean ${fmt(s.mean)}, median ${fmt(s.median)}, standard deviation ${fmt(s.sd)}, highest ${fmt(s.max)}, lowest ${fmt(s.min)}.`;

export function examMail(snap: ExamSnapshot, me: ExamPayload): Mail {
  const section = snap.sections[me.sectionId], s = stats(section.values), who = `Section ${section.name}`, { exam } = snap;
  const parts = [p(`Dear ${esc(gentle(me.name))},`)], words = [`Dear ${gentle(me.name)},`];
  if (me.was != null) {
    const note = `<b>This is a corrected mark.</b> An earlier email said ${esc(me.was)}. Please use this one.`;
    parts.push(`<div style="background:${wash};border-radius:12px;padding:12px 16px;margin:0 0 20px;font-size:15px;line-height:1.5">${note}</div>`); words.push(plain(note));
  }
  if (isNum(me.mark)) {
    const place = placeText(section.values, me.mark, who);
    parts.push(big(fmtMark(me.mark), `out of ${fmtMark(exam.max)}`), p(place)); words.push(`Your ${exam.name} mark is ${fmtMark(me.mark)} out of ${fmtMark(exam.max)}.`, place);
  } else {
    const note = me.mark === 'AB' ? 'You are recorded as absent, so this earns no marks in your total. An absence is not part of the class figures below.' : 'You are excused from this, so it does not count for or against you.';
    parts.push(big(fmtMark(me.mark), ''), p(note)); words.push(note);
  }
  if (s) {
    parts.push(picture(section.values, isNum(me.mark) ? me.mark : null, exam.max, s.mean), p(`<b>${esc(who)}, ${plural(s.n, 'student')} marked</b>`, 'margin-bottom:10px'), figures(s));
    words.push(`${who}, ${plural(s.n, 'student')} marked. ${figuresText(s)}`);
  }
  words.push(CLOSE);
  return { subject: `${me.was != null ? 'Corrected: ' : ''}${snap.course}: your ${exam.name} mark`, html: shell(snap, `Your ${exam.name} mark`, `${who} · ${me.roll}`, parts.join('\n')), text: words.join('\n\n') };
}

export function standingMail(snap: StandingSnapshot, me: StandingPayload): Mail {
  const { standing: st } = me, s = stats(snap.values), who = snap.sections.length > 1 ? `Sections ${list(snap.sections)}` : `Section ${snap.sections[0]}`;
  const parts = [p(`Dear ${esc(gentle(me.name))},`)], words = [`Dear ${gentle(me.name)},`];
  if (st.score == null || !s) {
    const note = 'You are excused from everything held so far, so there is no score to show yet.';
    parts.push(p(note)); words.push(note);
  } else {
    parts.push(big(fmt(st.earned), `out of the ${fmt(st.outOf)} marks assessed so far`));
    words.push(`Your cumulative score is ${fmt(st.earned)} out of the ${fmt(st.outOf)} marks assessed so far.`);
    const notes: string[] = [];
    if (st.excused.length) notes.push(`You were excused from ${list(st.excused)}, so it is left out.${Math.abs(st.outOf - snap.covered) > 1e-6 ? ` Your result is the same as ${fmt(st.score)} out of ${fmt(snap.covered)}, which is what you are compared on below.` : ''}`);
    if (st.absent.length) notes.push(`You were absent for ${list(st.absent)}, which has earned no marks.`);
    if (notes.length) { parts.push(p(esc(notes.join(' ')))); words.push(notes.join(' ')); }
    const place = placeText(snap.values, st.score, who);
    parts.push(p(place), picture(snap.values, st.score, snap.covered, s.mean), p(`<b>${esc(who)}${snap.sections.length > 1 ? ' together' : ''}, ${plural(s.n, 'student')}, out of ${fmt(snap.covered)}</b>`, 'margin-bottom:10px'), figures(s));
    words.push(place, `${who}, ${plural(s.n, 'student')}, out of ${fmt(snap.covered)}. ${figuresText(s)}`);
  }
  // Where only the best few count, the ones picked for this student stand out and the others step back.
  const picking = st.parts.some(q => q.points == null && q.group), td = (t: string, right: boolean, color = ink, back = '') => `<td${right ? ' align="right"' : ''}${back ? ` bgcolor="${back}"` : ''} style="padding:10px ${right && picking ? 10 : 0}px 10px ${right || picking ? 10 : 0}px;border-top:1px solid ${line};font-size:15px;color:${color}${back ? `;background:${back}` : ''}">${t}</td>`;
  const row = (q: Standing['parts'][number]) => { const out = q.points == null, back = picking && q.group && !out ? wash : '', color = out ? soft : ink, bold = (t: string) => (back ? `<b>${t}</b>` : t);
    return `<tr>${td(bold(esc(q.name)), false, color, back)}${td(isNum(q.mark) ? `${fmtMark(q.mark)} / ${fmtMark(q.max)}` : fmtMark(q.mark), true, color, back)}${td(out ? 'Not counted' : bold(`${fmt(q.points!)} of ${fmt(q.outOf)}`), true, color, back)}</tr>`; };
  const headCell = (t: string, right: boolean) => `<td${right ? ' align="right"' : ''} style="padding:0 ${right && picking ? 10 : 0}px 8px ${picking ? 10 : 0}px;font-size:13px;color:${soft}">${t}</td>`;
  parts.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 18px"><tr>${headCell('Component', false)}${headCell('Your mark', true)}${headCell('Counts as', true)}</tr>${st.parts.map(row).join('')}</table>`);
  words.push(st.parts.map(q => `${q.name}: ${isNum(q.mark) ? `${fmtMark(q.mark)} / ${fmtMark(q.max)}` : fmtMark(q.mark)}, ${q.points == null ? 'not counted' : `counts as ${fmt(q.points)} of ${fmt(q.outOf)}`}`).join('\n'));
  const best = snap.best.map(g => `${g.name}: your best ${g.best} of ${g.of} count.`).join(' ');
  if (best) { parts.push(p(esc(best) + (picking ? ' The ones picked for you are highlighted.' : ''))); words.push(best); }
  if (snap.covered < 100) {
    const note = `<b>This is not your final score.</b> ${snap.left.length ? `Still to come: ${esc(list(snap.left))}.` : `The other ${fmt(100 - snap.covered)} of the 100 marks are still to come.`}`;
    parts.push(p(note)); words.push(plain(note));
  }
  words.push(CLOSE);
  return { subject: `${snap.course}: where you stand so far`, html: shell(snap, 'Where you stand so far', `${who} · ${me.roll}`, parts.join('\n')), text: words.join('\n\n') };
}

export const renderMail = (snap: Snapshot, payload: ExamPayload | StandingPayload): Mail =>
  snap.kind === 'exam' ? examMail(snap, payload as ExamPayload) : standingMail(snap, payload as StandingPayload);
