// The mails students receive. Tables and inline styles only: no scripts, web fonts or
// pictures to download, so they look the same in Gmail and Outlook with images blocked.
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

const ink = '#141414', soft = '#5c5c5c', line = '#e4e4e4', pale = '#d9d9d9', orange = '#ff6b1a', wash = '#fff1e8';
const font = 'font-family:Figtree,Helvetica,Arial,sans-serif';
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Class lists are often in capitals. Nobody wants to be greeted that way. */
export const gentle = (name: string) => (name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, a, b) => a + b.toUpperCase()) : name);
const list = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const p = (html: string, style = '') => `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:${ink};${style}">${html}</p>`;

function picture(values: number[], me: number | null, max: number, mean: number) {
  const b = bins(values, max), top = Math.max(1, ...b.counts), mine = me == null ? -1 : b.at(me), avg = b.at(mean), w = (100 / b.counts.length).toFixed(3);
  const cells = (f: (n: number, i: number) => string, style: string) => `<tr>${b.counts.map((n, i) => `<td width="${w}%" style="padding:0 2px;text-align:center;${style}">${f(n, i)}</td>`).join('')}</tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;border-collapse:collapse;${font}">
${cells((n, i) => `${i === mine ? `<div style="margin:0 -6px 6px;background:${ink};color:#ffffff;font-size:13px;line-height:24px;font-weight:700;border-radius:12px">You</div>` : ''}<div style="font-size:12px;line-height:18px;color:${i === mine ? ink : soft};${i === mine ? 'font-weight:700' : ''}">${n || '&nbsp;'}</div><div style="height:${n ? Math.max(6, Math.round(n / top * 120)) : 2}px;background:${i === mine ? orange : n ? pale : line};border-radius:${n ? '8px 8px 0 0' : '0'};font-size:0;line-height:0">&nbsp;</div>`, 'vertical-align:bottom')}
${cells((_, i) => fmt(i * b.step), `border-top:1px solid ${soft};font-size:12px;line-height:22px;color:${soft}`)}
${cells((_, i) => (i === avg ? '<div style="margin:0 -14px">&#9650;<br>mean</div>' : '&nbsp;'), `font-size:12px;line-height:14px;color:${ink};height:30px;vertical-align:top`)}
</table>
<p style="margin:6px 0 24px;font-size:13px;line-height:1.5;color:${soft}">How many students scored in each range. Each bar covers ${plural(b.step, 'mark')}, starting from the number under it.</p>`;
}

const figures = (s: Stats) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;border-collapse:collapse;border-top:1px solid ${line};border-bottom:1px solid ${line};margin:0 0 24px"><tr>${
  ([['Mean', s.mean], ['Median', s.median], ['Std. dev.', s.sd], ['Highest', s.max], ['Lowest', s.min]] as const).map(([k, v]) => `<td style="padding:12px 2px;text-align:center;font-size:13px;line-height:1.5;color:${soft}">${k}<br><b style="font-size:18px;color:${ink}">${fmt(v)}</b></td>`).join('')}</tr></table>`;

/** The sentences that say where the student stands. They must be right without the picture. */
export function placeText(values: number[], me: number, who: string): string {
  const s = stats(values)!, below = values.filter(v => v < me - 1e-6).length, level = values.filter(v => Math.abs(v - me) <= 1e-6).length - 1, gap = round(me - s.mean);
  // The lowest in the class is not told so in words. The figures below the picture say it plainly enough.
  const first = s.n < 2 || !below ? '' : `You scored higher than ${below} of the ${s.n - 1} other${s.n === 2 ? '' : 's'} in ${who}${level > 0 ? `, and ${plural(level, 'other has', 'others have')} the same score` : ''}. `;
  return `${first}${gap === 0 ? 'You are exactly at the mean' : `You are ${fmt(Math.abs(gap))} ${gap > 0 ? 'above' : 'below'} the mean`}.`;
}

const shell = (snap: Snapshot, title: string, sub: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title></head><body style="margin:0;padding:0;background:#f3f3f3">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f3f3"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:20px;${font};color:${ink}">
<tr><td style="background:${ink};border-radius:20px 20px 0 0;padding:24px;color:#ffffff"><div style="font-size:14px;line-height:1.5;color:#d6d6d6">${esc(snap.course)}</div><div style="font-size:26px;line-height:1.25;font-weight:600">${esc(title)}</div><div style="font-size:14px;line-height:1.6;color:#d6d6d6">${esc(sub)}</div></td></tr>
<tr><td style="padding:24px 24px 28px">${body}
<p style="margin:0;padding-top:16px;border-top:1px solid ${line};font-size:13px;line-height:1.55;color:${soft}">This mail shows your marks only, and nobody else in the class can see them. If something looks wrong, reply to this mail and it will reach ${esc(list(snap.professors) || 'your professor')}.</p></td></tr></table></td></tr></table></body></html>`;

const big = (a: string, b: string) => `<div style="margin:0 0 12px;color:${ink}"><span style="font-size:52px;line-height:1;font-weight:600;letter-spacing:-1px">${a}</span>${b ? ` <span style="font-size:18px;color:${soft}">${b}</span>` : ''}</div>`;
const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const footText = (snap: Snapshot) => `This mail shows your marks only. If something looks wrong, reply to this mail and it will reach ${list(snap.professors) || 'your professor'}.`;
const figuresText = (s: Stats) => `Mean ${fmt(s.mean)}, median ${fmt(s.median)}, standard deviation ${fmt(s.sd)}, highest ${fmt(s.max)}, lowest ${fmt(s.min)}.`;

export function examMail(snap: ExamSnapshot, me: ExamPayload): Mail {
  const section = snap.sections[me.sectionId], s = stats(section.values), who = `Section ${section.name}`, { exam } = snap;
  const parts = [p(`Dear ${esc(gentle(me.name))},`)], words = [`Dear ${gentle(me.name)},`];
  if (me.was != null) {
    const note = `<b>This is a corrected mark.</b> An earlier mail said ${esc(me.was)}. Please use this one.`;
    parts.push(`<div style="background:${wash};border-radius:12px;padding:12px 16px;margin:0 0 20px;font-size:15px;line-height:1.5">${note}</div>`); words.push(plain(note));
  }
  if (isNum(me.mark)) {
    const place = placeText(section.values, me.mark, who);
    parts.push(big(fmtMark(me.mark), `out of ${fmtMark(exam.max)}`), p(place)); words.push(`Your ${exam.name} mark is ${fmtMark(me.mark)} out of ${fmtMark(exam.max)}.`, place);
  } else {
    const note = me.mark === 'AB' ? 'You are recorded as absent for this exam. An absence is not part of the class figures below.' : 'You are excused from this exam, so it does not count for or against you.';
    parts.push(big(fmtMark(me.mark), ''), p(note)); words.push(note);
  }
  if (s) {
    parts.push(picture(section.values, isNum(me.mark) ? me.mark : null, exam.max, s.mean), p(`<b>${esc(who)}, ${plural(s.n, 'student')} marked</b>`, 'margin-bottom:10px'), figures(s));
    words.push(`${who}, ${plural(s.n, 'student')} marked. ${figuresText(s)}`);
  }
  words.push(footText(snap));
  return { subject: `${me.was != null ? 'Corrected: ' : ''}${snap.course}: your ${exam.name} mark`, html: shell(snap, exam.name, `${who} · ${me.roll}`, parts.join('\n')), text: words.join('\n\n') };
}

export function standingMail(snap: StandingSnapshot, me: StandingPayload): Mail {
  const { standing: st } = me, s = stats(snap.values), who = snap.sections.length > 1 ? `Sections ${list(snap.sections)}` : `Section ${snap.sections[0]}`;
  const parts = [p(`Dear ${esc(gentle(me.name))},`)], words = [`Dear ${gentle(me.name)},`];
  if (st.score == null || !s) {
    const note = 'You are excused from every exam held so far, so there is no score to show yet.';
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
  const td = (t: string, right: boolean, color = ink) => `<td${right ? ' align="right"' : ''} style="padding:10px 0 10px ${right ? 10 : 0}px;border-top:1px solid ${line};font-size:15px;color:${color}">${t}</td>`;
  const row = (q: Standing['parts'][number]) => `<tr>${td(esc(q.name), false)}${td(isNum(q.mark) ? `${fmtMark(q.mark)} / ${fmtMark(q.max)}` : fmtMark(q.mark), true)}${td(q.points == null ? 'Not counted' : `${fmt(q.points)} of ${fmt(q.outOf)}`, true, q.points == null ? soft : ink)}</tr>`;
  const headCell = (t: string, right: boolean) => `<td${right ? ' align="right"' : ''} style="padding:0 0 8px;font-size:13px;color:${soft}">${t}</td>`;
  parts.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 18px"><tr>${headCell('Exam', false)}${headCell('Your mark', true)}${headCell('Counts as', true)}</tr>${st.parts.map(row).join('')}</table>`);
  words.push(st.parts.map(q => `${q.name}: ${isNum(q.mark) ? `${fmtMark(q.mark)} / ${fmtMark(q.max)}` : fmtMark(q.mark)}, ${q.points == null ? 'not counted' : `counts as ${fmt(q.points)} of ${fmt(q.outOf)}`}`).join('\n'));
  const best = snap.best.map(g => `${g.name}: the best ${g.best} of ${g.of} count.`).join(' ');
  if (best) { parts.push(p(esc(best))); words.push(best); }
  if (snap.covered < 100) {
    const note = `<b>This is not your final score.</b> ${snap.left.length ? `Still to come: ${esc(list(snap.left))}.` : `The other ${fmt(100 - snap.covered)} of the 100 marks are still to come.`}`;
    parts.push(p(note)); words.push(plain(note));
  }
  words.push(footText(snap));
  return { subject: `${snap.course}: where you stand so far`, html: shell(snap, 'Where you stand so far', `${who} · ${me.roll}`, parts.join('\n')), text: words.join('\n\n') };
}

export const renderMail = (snap: Snapshot, payload: ExamPayload | StandingPayload): Mail =>
  snap.kind === 'exam' ? examMail(snap, payload as ExamPayload) : standingMail(snap, payload as StandingPayload);
