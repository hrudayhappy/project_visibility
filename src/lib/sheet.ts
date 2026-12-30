// Reading a professor's spreadsheet, and the checks it must pass before a mark is stored.
// The browser runs these to show the result at once; the server runs the same checks again
// against its own class list before saving, and saves nothing while one is open.
import { type Course, type Exam, type Mark, type Student, fmt, fmtMark, isNum, looksLikeRoll, markOf, oddMarks, parseMark, plural, rollKey, round } from './engine';

export type Cell = string | number | null;
export type Rows = Cell[][];

export const text = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
const ROLL_HEAD = /\b(roll|reg(istration|n)?|enrol\w*|student\s*id|pgp\s*id)\b/i;

export interface Column {
  i: number; name: string; kind: 'roll' | 'serial' | 'name' | 'section' | 'email' | 'total' | 'mark' | 'later' | 'other';
  /** A maximum the sheet itself mentions, as in "Quiz 1 (15)". Only ever a hint. */
  hint: number | null;
}
export interface SheetRow { line: number; /** Where to find the row, when several files were read together. */ at?: string; roll: string; name: string; section: string; email: string; cells: Record<number, string>; total: string }
export interface SheetInfo { course?: string; sections?: string; term?: string; year?: string; batch?: string }
export interface Sheet { tab: string; columns: Column[]; markColumns: Column[]; rows: SheetRow[]; hasTotal: boolean; info: SheetInfo }

function readInfo(rows: Rows): SheetInfo {
  const info: SheetInfo = {};
  const labels: [keyof SheetInfo, RegExp][] = [
    ['course', /^(course|subject)(\s*(name|title))?$/i], ['sections', /^sections?(\s*\(s\))?$/i], ['term', /^term$/i],
    ['year', /^academic\s*year$/i], ['batch', /^batch(\s*\(s\)|es)?$/i],
  ];
  for (const row of rows) {
    const cells = row.map(text).filter(Boolean);
    cells.forEach((cell, i) => {
      const [, label, rest] = cell.match(/^([^:]+?)\s*:\s*(.*)$/) ?? [null, cell, ''];
      const key = labels.find(([, re]) => re.test(label))?.[0];
      const value = rest || (cells[i + 1] ?? '').replace(/^:\s*/, '');
      if (key && value && !info[key]) info[key] = value;
    });
  }
  return info;
}

/** Finds the class list on a sheet, wherever it starts and whatever sits above it. */
export function readSheet(tab: string, rows: Rows): Sheet | { error: string } {
  const width = Math.max(0, ...rows.map(r => r.length));
  const head = rows.findIndex(r => r.some(c => ROLL_HEAD.test(text(c)) && text(c).length < 40));
  // The roll number column is the one that holds roll numbers, or failing that the one headed so.
  const hits = Array.from({ length: width }, (_, i) => rows.filter(r => looksLikeRoll(r[i])).length);
  const most = Math.max(0, ...hits);
  if (most > 1 && hits.filter(h => h > most / 2).length > 1) return { error: 'This sheet has two lists of roll numbers side by side. Put them one below the other, or on separate sheets.' };
  const rollAt = most ? hits.indexOf(most) : head < 0 ? -1 : rows[head].findIndex(c => ROLL_HEAD.test(text(c)));
  if (rollAt < 0) return { error: 'No roll numbers were found on this sheet. It needs a column headed "Roll No".' };
  const first = rows.findIndex((r, i) => (head < 0 || i > head) && (most ? looksLikeRoll(r[rollAt]) : /\d/.test(text(r[rollAt]))));
  if (first < 0) return { error: 'The "Roll No" column on this sheet is empty.' };
  const top = head >= 0 ? head : Math.max(0, first - 1);

  const columns: Column[] = [];
  for (let i = 0; i < width; i++) {
    const above = rows.slice(top, first).map(r => r[i]);
    const name = above.filter(c => !isNum(c) && !/^\d+(\.\d+)?$/.test(text(c))).map(text).filter(Boolean).join(' ');
    const under = above.map(c => (text(c) === '' ? NaN : Number(text(c)))).filter(n => n > 0);
    const inName = [...name.matchAll(/\(\s*(?:out of|max\.?|\/)?\s*(\d+(?:\.\d+)?)\s*(?:marks?)?\s*\)|\/\s*(\d+(?:\.\d+)?)\s*$/gi)].map(m => Number(m[1] ?? m[2]));
    const body = rows.slice(first).map(r => r[i]).filter(c => text(c));
    let kind: Column['kind'] = 'other';
    if (i === rollAt) kind = 'roll';
    else if (/^(s(l|r|erial)?\.?\s*(no|num\w*|#)?\.?|#)$/i.test(name)) kind = 'serial';
    else if (/e-?mail/i.test(name)) kind = 'email';
    else if (/^sec(tion)?\b/i.test(name)) kind = 'section';
    else if (/name/i.test(name) && !body.some(isNum)) kind = 'name';
    else if (/\b(grade|rank|remarks?|batch|programme?|phone|mobile|percentile)\b/i.test(name)) kind = 'other';
    else if (/\b(scaled|weighted)\b/i.test(name)) kind = 'other'; // Our own export can carry these beside the marks.
    else if (/\b(total|grand|overall|aggregate|cumulative)\b/i.test(name)) kind = 'total';
    else if (body.length && body.filter(c => parseMark(c).mark != null).length >= body.length / 2) kind = 'mark';
    else if (!body.length && name) kind = 'later'; // Named, but nobody has marks in it yet.
    columns.push({ i, name, kind, hint: under[0] ?? (inName.length ? inName[inName.length - 1] : null) });
  }
  const at = (k: Column['kind']) => columns.find(c => c.kind === k)?.i ?? -1;
  const markColumns = columns.filter(c => c.kind === 'mark');
  const out: SheetRow[] = [];
  rows.slice(first).forEach((row, k) => {
    const cells = Object.fromEntries(markColumns.map(c => [c.i, text(row[c.i])]));
    const roll = text(row[rollAt]), name = text(row[at('name')]);
    const labelled = row.some(c => /^(mean|average|avg|median|max(imum)?|min(imum)?|highest|lowest|std(ev)?|sd|s\.d|standard dev\w*|total|count)\b/i.test(text(c)));
    if (!roll && (labelled || !name)) {
      // Averages under the list are not students. A row with marks and nobody's name is kept, so that it is asked about.
      if (labelled || !markColumns.some(c => cells[c.i])) return;
    }
    out.push({ line: first + k + 1, roll, name, section: text(row[at('section')]).toUpperCase().replace(/^SEC(TION)?\W*/, ''), email: text(row[at('email')]).toLowerCase(), cells, total: text(row[at('total')]) });
  });
  return { tab, columns, markColumns, rows: out, hasTotal: at('total') >= 0, info: readInfo(rows.slice(0, first)) };
}

export const rowName = (r: { line: number; at?: string }) => r.at ?? `Row ${r.line}`;
/** "Quiz 1 (15)" is Quiz 1. */
export const plainName = (s: string) => s.replace(/\s*(\(\s*\d+(\.\d+)?\s*\)|\/\s*\d+(\.\d+)?)\s*$/, '').trim();
const sameColumn = (s: string) => s.toLowerCase().replace(/\([^)]*\)|\/\s*\d+\s*$/g, '').replace(/[^a-z0-9]/g, '');

/** Reads several files as one sheet, one below the other. Columns of the same name become one column. */
export function mergeSheets(files: { name: string; sheet: Sheet; section: string }[]): Sheet {
  if (files.length === 1) { const { sheet, section } = files[0]; return { ...sheet, rows: sheet.rows.map(r => ({ ...r, section: r.section || section })) }; }
  const columns: Column[] = [], rows: SheetRow[] = [], info: SheetInfo = {}; let hasTotal = files.length > 0;
  files.forEach(({ name, sheet, section }, k) => {
    const to = new Map<number, number>();
    for (const c of sheet.columns) {
      let twin = columns.find(x => (x.kind === c.kind || (/mark|later/.test(x.kind) && /mark|later/.test(c.kind))) && (c.kind === 'mark' || c.kind === 'later' || c.kind === 'other' ? sameColumn(x.name) === sameColumn(c.name) : true));
      if (!twin) columns.push(twin = { ...c, i: columns.length });
      else { if (c.kind === 'mark') twin.kind = 'mark'; twin.hint ??= c.hint; }
      to.set(c.i, twin.i);
    }
    for (const r of sheet.rows) rows.push({ ...r, line: k * 10000 + r.line, at: `Row ${r.line} of ${name}`, section: r.section || section, cells: Object.fromEntries(Object.entries(r.cells).map(([i, v]) => [to.get(Number(i))!, v])) });
    for (const [key, v] of Object.entries(sheet.info)) info[key as keyof SheetInfo] ??= v;
    hasTotal &&= sheet.hasTotal;
  });
  const markColumns = columns.filter(c => c.kind === 'mark');
  for (const r of rows) for (const c of markColumns) r.cells[c.i] ??= '';
  return { tab: files[0]?.sheet.tab ?? '', columns, markColumns, rows, hasTotal, info };
}

const words = (s: string) => new Set(text(s).toLowerCase().replace(/[^a-z ]/g, ' ').split(' ').filter(Boolean));
export function sameName(a: string, b: string) {
  const x = words(a), y = words(b), [small, large] = x.size <= y.size ? [x, y] : [y, x];
  return !small.size || [...small].every(w => large.has(w));
}

/* ---------- a class list ---------- */

export interface ListedStudent { roll: string; name: string; section: string; email: string }
export interface ClassList { students: ListedStudent[]; problems: string[] }

/** Turns sheets into one class list. `sectionFor` names the section of a sheet that has no section column. */
export function classList(sheets: Sheet[], emailOf: (roll: string) => string, sectionFor: (s: Sheet) => string): ClassList {
  const students: ListedStudent[] = [], problems: string[] = [], seen = new Map<string, ListedStudent>(), mails = new Map<string, ListedStudent>();
  for (const sheet of sheets) for (const r of sheet.rows) {
    const where = r.at ?? `Row ${r.line}${sheets.length > 1 ? ` of ${sheet.tab}` : ''}`;
    if (!r.roll) { problems.push(`${where}${r.name ? ` (${r.name})` : ''} has no roll number.`); continue; }
    if (!r.name) { problems.push(`${where} (${r.roll}) has no name.`); continue; }
    const st = { roll: r.roll.toUpperCase(), name: r.name, section: r.section || sectionFor(sheet), email: r.email || emailOf(r.roll) };
    if (!st.section) problems.push(`${where} (${st.name}) has no section.`);
    const twin = seen.get(rollKey(r.roll));
    if (twin) { problems.push(`${st.roll} is listed twice: ${twin.name} and ${st.name}.`); continue; }
    const mail = mails.get(st.email);
    if (mail) problems.push(`${st.name} (${st.roll}) and ${mail.name} (${mail.roll}) would share the address ${st.email}. Add an Email column with the right one.`);
    seen.set(rollKey(r.roll), st); mails.set(st.email, st); students.push(st);
  }
  return { students, problems };
}

/** The course these students will make, before it is saved. Its ids are the roll numbers, so the server arrives at the same ones. */
export function draftCourse(students: ListedStudent[]): Course {
  const sections = [...new Set(students.map(s => s.section.trim().toUpperCase()))].sort();
  return { id: '', name: '', batch: '', academicYear: '', term: '', rev: 0, closed: false, exams: [], groups: [], marks: {}, sections: sections.map(s => ({ id: s, name: s })),
    students: students.map(s => ({ id: rollKey(s.roll), sectionId: s.section.trim().toUpperCase(), roll: s.roll, name: s.name, email: s.email })) };
}

/* ---------- marks ---------- */

export interface ColumnChoice { on: boolean; examId: string | null; name: string; max: number | null; weight: number | null }
/** What the professor has settled so far. Keys come from the issues themselves. */
export interface Fixes {
  value: Record<string, string>;
  assign: Record<string, string>;
  pick: Record<string, number>;
  ok: Record<string, true>;
  missing: Record<string, 'AB' | 'leave'>;
}
export const noFixes = (): Fixes => ({ value: {}, assign: {}, pick: {}, ok: {}, missing: {} });

export type Issue = { key: string; done: boolean; text: string } & (
  | { kind: 'row'; line: number; assign?: string }
  | { kind: 'twice'; studentId: string; rows: { line: number; at: string; name: string; marks: string }[]; pick?: number }
  | { kind: 'confirm'; yes: string }
  | { kind: 'value'; cell: string; blank: boolean; now: string; again?: string }
  | { kind: 'total' | 'odd'; yes: string; cells: { cell: string; name: string; now: string }[] }
  | { kind: 'missing'; students: { id: string; label: string }[] }
  | { kind: 'replace'; yes: string; changes: { label: string; exam: string; from: string; to: string }[] });

export interface Checked {
  issues: Issue[]; open: number;
  values: { studentId: string; column: number; mark: Mark }[];
  matched: number; elsewhere: number; totalNote: string | null;
}

/** The choices that are still not usable, in words. Empty when every ticked column is ready. */
export function columnProblems(sheet: Sheet, choices: Record<number, ColumnChoice>, course: Pick<Course, 'exams'>): string[] {
  const out: string[] = [], names = new Set<string>(), used = new Set<string>();
  const on = sheet.markColumns.filter(c => choices[c.i]?.on);
  if (!on.length) out.push('Tick at least one column to bring in.');
  for (const c of on) {
    const x = choices[c.i], name = text(x.name);
    if (x.examId) {
      if (!course.exams.some(e => e.id === x.examId)) out.push('One of the exams no longer exists.');
      if (used.has(x.examId)) out.push(`Two columns are set to fill ${name}.`);
      used.add(x.examId); continue;
    }
    if (!name) out.push(`Name the component in column "${c.name || c.i + 1}".`);
    else if (names.has(name.toLowerCase()) || course.exams.some(e => e.name.toLowerCase() === name.toLowerCase())) out.push(`There is already a component called ${name}.`);
    names.add(name.toLowerCase());
    if (!x.max || !(x.max > 0)) out.push(`Enter the maximum marks for ${name || 'the component'}.`);
    if (x.weight == null || !(x.weight >= 0 && x.weight <= 100)) out.push(`Enter the weightage for ${name || 'the component'}.`);
  }
  return out;
}

export function checkMarks(sheet: Sheet, choices: Record<number, ColumnChoice>, course: Course, scope: Student[], fix: Fixes): Checked {
  const byKey = new Map(course.students.map(s => [rollKey(s.roll), s])), byId = new Map(course.students.map(s => [s.id, s]));
  const inScope = new Set(scope.map(s => s.id)), on = sheet.markColumns.filter(c => choices[c.i]?.on);
  const maxOf = (c: Column) => course.exams.find(e => e.id === choices[c.i].examId)?.max ?? choices[c.i].max;
  const issues: Issue[] = [], taken = new Map<string, SheetRow[]>(), live: [Student, SheetRow][] = [];
  const now = (r: SheetRow, i: number) => fix.value[`${r.line}:${i}`] ?? r.cells[i];
  const label = (s: Student) => `${s.name} (${s.roll})`;
  let elsewhere = 0;

  for (const c of on) {
    const max = maxOf(c), key = `hint:${c.i}:${max}`;
    if (c.hint != null && max != null && c.hint !== max && c.hint !== choices[c.i].weight)
      issues.push({ kind: 'confirm', key, done: !!fix.ok[key], yes: `${max} is right`, text: `The sheet's heading for ${choices[c.i].name} mentions ${c.hint}, but the maximum is set to ${max}.` });
  }

  for (const r of sheet.rows) {
    let s = byKey.get(rollKey(r.roll));
    if (s && !inScope.has(s.id)) { elsewhere++; continue; }
    if (!s || !r.roll) {
      const assign = fix.assign[r.line], ok = assign === 'skip' || (!!assign && inScope.has(assign));
      issues.push({ kind: 'row', key: `row:${r.line}`, line: r.line, assign, done: ok,
        text: r.roll ? `${rowName(r)}: ${r.roll}${r.name ? ` (${r.name})` : ''} is not on the class list.` : `${rowName(r)}${r.name ? ` (${r.name})` : ''} has no roll number.` });
      if (!ok || assign === 'skip') continue;
      s = byId.get(assign)!;
    }
    taken.set(s.id, [...(taken.get(s.id) ?? []), r]);
  }

  for (const [id, rows] of taken) {
    const s = byId.get(id)!;
    let r: SheetRow | undefined = rows[0];
    if (rows.length > 1) {
      r = rows.find(x => x.line === fix.pick[id]);
      issues.push({ kind: 'twice', key: `twice:${id}`, studentId: id, pick: r?.line, done: !!r, text: `${label(s)} appears ${rows.length} times. Which row is right?`,
        rows: rows.map(x => ({ line: x.line, at: rowName(x), name: x.name, marks: on.map(c => x.cells[c.i] || 'empty').join(', ') })) });
      if (!r) continue;
    }
    live.push([s, r]);
    const nameKey = `name:${r.line}`, sectionKey = `section:${r.line}`, section = course.sections.find(x => x.id === s.sectionId)?.name ?? '';
    if (r.name && !sameName(r.name, s.name)) issues.push({ kind: 'confirm', key: nameKey, done: !!fix.ok[nameKey], yes: 'Same student', text: `${rowName(r)} says "${r.name}", but ${s.roll} is ${s.name} on the class list.` });
    if (r.section && r.section !== section.toUpperCase()) issues.push({ kind: 'confirm', key: sectionKey, done: !!fix.ok[sectionKey], yes: `Keep in section ${section}`, text: `${rowName(r)} puts ${s.name} in section ${r.section}, but the class list says ${section}.` });
  }

  const values: Checked['values'] = [], zeros = new Map<number, Student[]>();
  for (const [s, r] of live) for (const c of on) {
    const cell = `${r.line}:${c.i}`, max = maxOf(c), was = parseMark(r.cells[c.i], max), typed = fix.value[cell], is = parseMark(typed ?? r.cells[c.i], max);
    const left = typed === '' && !r.cells[c.i];
    if (was.error || was.mark == null)
      issues.push({ kind: 'value', key: `value:${cell}`, cell, blank: !was.error, now: typed ?? '', done: left || (typed != null && !is.error && is.mark != null), again: typed ? is.error : undefined,
        text: was.error ? `${choices[c.i].name}, ${label(s)}: ${was.error}.` : `${choices[c.i].name}, ${label(s)}: no mark in the sheet.` });
    if (is.error || is.mark == null) continue;
    values.push({ studentId: s.id, column: c.i, mark: is.mark });
    if (is.mark === 0) zeros.set(c.i, [...(zeros.get(c.i) ?? []), s]);
  }
  for (const [i, who] of zeros) {
    const key = `zero:${i}:${who.length}`;
    issues.push({ kind: 'confirm', key, done: !!fix.ok[key], yes: who.length > 1 ? 'They really scored 0' : 'The score really is 0',
      text: `${choices[i].name}: ${who.length > 3 ? `${who.slice(0, 3).map(s => s.name).join(', ')} and ${who.length - 3} more have` : `${who.map(s => s.name).join(', ')} ${who.length > 1 ? 'have' : 'has'}`} a 0. If anyone was absent, write AB in the sheet and upload it again.` });
  }

  // Is any mark so far from the rest that a digit may have slipped? A 0 has been asked about already.
  const row = new Map(live.map(([s, r]) => [s.id, r])), ids = new Map(on.map(c => [c.i, choices[c.i].examId ?? `new:${c.i}`]));
  const asRead: Record<string, Record<string, Mark>> = Object.fromEntries(course.exams.map(e => [e.id, course.marks[e.id] ?? {}]));
  for (const c of on) asRead[ids.get(c.i)!] = { ...(choices[c.i].examId ? course.marks[choices[c.i].examId!] : {}), ...Object.fromEntries(values.filter(v => v.column === c.i).map(v => [v.studentId, v.mark])) };
  const odd = oddMarks({ exams: [...course.exams, ...on.filter(c => !choices[c.i].examId).map(c => ({ id: ids.get(c.i)!, name: '', max: choices[c.i].max ?? 1, weight: 0, groupId: null }))], marks: asRead });
  for (const c of on) {
    const here = odd.filter(o => o.examId === ids.get(c.i) && o.mark !== 0 && row.has(o.studentId)), name = choices[c.i].name;
    if (here.length > 5) { const key = `odd:${c.i}:${here.length}`; issues.push({ kind: 'confirm', key, done: !!fix.ok[key], yes: 'They are right', text: `${name}: ${here.length} marks are far from the rest, such as ${here.slice(0, 3).map(o => `${byId.get(o.studentId)!.name} with ${fmt(o.mark)}`).join(', ')}.` }); }
    else for (const o of here) { const key = `odd:${c.i}:${o.studentId}:${o.mark}`; issues.push({ kind: 'odd', key, done: !!fix.ok[key], yes: `${fmt(o.mark)} is right`, text: `${label(byId.get(o.studentId)!)} has ${fmt(o.mark)} in ${name}. ${o.why} Is it typed correctly?`, cells: [{ cell: `${row.get(o.studentId)!.line}:${c.i}`, name: 'Mark', now: now(row.get(o.studentId)!, c.i) }] }); }
  }

  // Does each row add up to the sheet's own total? Used only when the total is clearly a plain or a weighted sum.
  let totalNote: string | null = null;
  if (sheet.hasTotal && live.length) {
    const sum = (r: SheetRow, weighted: boolean, asSent = false) => {
      let t = 0;
      for (const c of sheet.markColumns) {
        const m = parseMark(asSent ? r.cells[c.i] ?? '' : now(r, c.i)), x = choices[c.i], max = x?.on ? maxOf(c) : null, weight = course.exams.find(e => e.id === x?.examId)?.weight ?? x?.weight;
        if (m.error || (weighted && (!max || weight == null))) return null;
        if (isNum(m.mark)) t += weighted ? m.mark / max! * weight! : m.mark;
      }
      return t;
    };
    const plans = [false, true].map(weighted => {
      const rows = live.flatMap(([s, r]) => {
        const says = parseMark(r.total).mark, adds = sum(r, weighted);
        return isNum(says) && adds != null ? [{ s, r, says, adds }] : [];
      });
      // A total that fitted until a mark in its row was put right here belongs to the old mark, so it is not asked about.
      const old = (x: { r: SheetRow; says: number }) => sheet.markColumns.some(c => fix.value[`${x.r.line}:${c.i}`] !== undefined) && Math.abs(x.says - (sum(x.r, weighted, true) ?? Infinity)) <= 0.051;
      return { n: rows.length, bad: rows.filter(x => Math.abs(x.says - x.adds) > 0.051 && !old(x)) };
    }).filter(p => p.n && p.bad.length <= p.n / 3).sort((a, b) => a.bad.length - b.bad.length);
    if (!plans.length) totalNote = "The sheet's total column is not a simple sum of these columns, so it could not be used as a check.";
    else {
      totalNote = `Each row was added up and compared with the sheet's own total (${plural(plans[0].n, 'row')}).`;
      for (const { s, r, says, adds } of plans[0].bad) {
        const key = `total:${r.line}:${round(adds)}`;
        issues.push({ kind: 'total', key, done: !!fix.ok[key], yes: 'The marks are right', text: `${label(s)}: the marks add up to ${fmt(adds)}, but the sheet's total says ${fmt(says)}.`,
          cells: on.map(c => ({ cell: `${r.line}:${c.i}`, name: choices[c.i].name, now: now(r, c.i) })) });
      }
    }
  }

  const missing = scope.filter(s => !taken.has(s.id));
  if (missing.length) {
    issues.push({ kind: 'missing', key: 'missing', done: missing.every(s => fix.missing[s.id]), students: missing.map(s => ({ id: s.id, label: label(s) })),
      text: `${plural(missing.length, 'student')} on the class list ${missing.length > 1 ? 'are' : 'is'} not in this sheet.` });
    for (const s of missing) if (fix.missing[s.id] === 'AB') for (const c of on) values.push({ studentId: s.id, column: c.i, mark: 'AB' });
  }

  const changes = values.flatMap(v => {
    const id = choices[v.column].examId, old = id ? markOf(course, id, v.studentId) : null;
    return old != null && old !== v.mark ? [{ label: label(byId.get(v.studentId)!), exam: choices[v.column].name, from: fmtMark(old), to: fmtMark(v.mark) }] : [];
  });
  if (changes.length) {
    const key = `replace:${changes.map(c => `${c.label}${c.exam}${c.from}>${c.to}`).join('|')}`;
    issues.push({ kind: 'replace', key, done: !!fix.ok[key], yes: changes.length > 1 ? 'Replace them' : 'Replace it', changes, text: `${plural(changes.length, 'mark')} already on the platform will change.` });
  }
  return { issues, open: issues.filter(i => !i.done).length, values, matched: live.length, elsewhere, totalNote };
}

/**
 * A first guess for each column: fill the component of the same name, or make a new one. A maximum
 * is taken from the heading, "Quiz 1 (15)". When those numbers come to 100 over the whole sheet,
 * they are the weightages as well. The professor sees both and has the last word.
 */
export function firstChoices(sheet: Sheet, exams: Exam[]): Record<number, ColumnChoice> {
  const all = sheet.columns.filter(c => c.kind === 'mark' || c.kind === 'later'), whole = Math.abs(all.reduce((t, c) => t + (c.hint ?? NaN), 0) - 100) < 1e-6;
  return Object.fromEntries(sheet.markColumns.map(c => {
    const exam = exams.find(e => sameColumn(e.name) === sameColumn(c.name));
    return [c.i, { on: true, examId: exam?.id ?? null, name: exam?.name ?? plainName(c.name), max: exam?.max ?? c.hint, weight: exam?.weight ?? (whole ? c.hint : null) }];
  }));
}
