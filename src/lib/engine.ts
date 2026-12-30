// The marks engine. Pure functions with no database, page or mail code in them, so every
// figure the platform shows, exports or mails comes from this one tested place.

/** A number, 'AB' for absent, or 'EX' for excused. No entry at all is null. */
export type Mark = number | 'AB' | 'EX';

export interface Section { id: string; name: string }
export interface Student { id: string; sectionId: string; roll: string; name: string; email: string }
export interface Exam { id: string; name: string; max: number; weight: number; groupId: string | null }
/** Only the best `best` exams of a group count, each at the exam's own weightage. */
export interface Group { id: string; name: string; best: number }
export interface Course {
  id: string; name: string; batch: string; academicYear: string; term: string; rev: number; closed: boolean; professors?: string[]; practiceOnly?: boolean;
  sections: Section[]; students: Student[]; exams: Exam[]; groups: Group[];
  marks: Record<string, Record<string, Mark>>;
}

const EPS = 1e-6;
export const isNum = (v: unknown): v is number => typeof v === 'number';
export const round = (x: number, places = 2) => {
  const f = 10 ** places;
  return Math.round((x + Math.sign(x) * 1e-9) * f) / f;
};
/** A worked-out figure: two decimals at most. */
export const fmt = (x: number) => String(round(x, 2));
/** A mark exactly as it was entered. */
export const fmtMark = (m: Mark | null | undefined) =>
  m == null ? '' : m === 'AB' ? 'Absent' : m === 'EX' ? 'Excused' : String(round(m, 4));
/** The short form used in the grid, in spreadsheets and in the change history. */
export const codeOf = (m: Mark | null | undefined) => (m == null ? '' : isNum(m) ? String(round(m, 4)) : m);
/** What a mail about this mark says, in one string. A changed maximum makes it a different mail. */
export const mailCode = (m: Mark, exam: { max: number }) => (isNum(m) ? `${codeOf(m)}/${codeOf(exam.max)}` : m);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Reads one cell. Anything that is not plainly a mark is refused: nothing is guessed. */
export function parseMark(raw: unknown, max?: number | null): { mark: Mark | null; error?: string } {
  const s = String(raw ?? '').trim();
  if (!s) return { mark: null };
  if (/^(ab|abs|absent)\.?$/i.test(s)) return { mark: 'AB' };
  if (/^(ex|exc|excused|exempt|exempted)\.?$/i.test(s)) return { mark: 'EX' };
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return { mark: null, error: `"${s}" is not a mark` };
  const n = round(Number(s), 4);
  if (n < 0) return { mark: null, error: `${s} is below zero` };
  if (max != null && n > max) return { mark: null, error: `${s} is above the maximum of ${max}` };
  return { mark: n };
}

export interface Stats { n: number; mean: number; median: number; sd: number; min: number; max: number }

/** Null when nobody has a mark. Absent and excused students are not part of any figure. */
export function stats(values: Iterable<Mark | null | undefined>): Stats | null {
  const a = [...values].filter(isNum).sort((x, y) => x - y), n = a.length;
  if (!n) return null;
  const mean = a.reduce((s, x) => s + x, 0) / n;
  const median = n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
  // The class is the whole group, not a sample of it: STDEV.P in Excel.
  const sd = Math.sqrt(a.reduce((s, x) => s + (x - mean) ** 2, 0) / n);
  return { n, mean, median, sd, min: a[0], max: a[n - 1] };
}

export interface Bins { from: number; step: number; counts: number[]; at: (v: number) => number }

/** Equal bars up to the maximum. A full mark falls in the last bar. With `close`, empty bars at the low end are left out, so a high-scoring class still fills the picture. */
export function bins(values: Iterable<Mark | null | undefined>, max: number, most = 12, close = false): Bins {
  const all = [...values].filter(isNum), low = close && all.length ? Math.min(...all) : 0;
  const start = (s: number) => Math.max(0, Math.floor(low / s + 1e-9) - 1) * s;
  const step = [0.1, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100].find(s => (max - start(s)) / s <= most + 1e-9) ?? max / 10, from = round(start(step), 6);
  const size = Math.max(1, Math.ceil((max - from) / step - 1e-9));
  const at = (v: number) => Math.min(size - 1, Math.max(0, Math.floor((v - from) / step + 1e-9)));
  const counts: number[] = Array(size).fill(0);
  for (const v of all) counts[at(v)]++;
  return { from, step, counts, at };
}

export interface Ranked { id: string; value: number; rank: number }

/** Best first. Equal marks share a rank. */
export function ranked(entries: { id: string; value: Mark | null | undefined }[]): Ranked[] {
  const a = entries.filter((e): e is { id: string; value: number } => isNum(e.value)).sort((x, y) => y.value - x.value);
  const out: Ranked[] = [];
  a.forEach((e, i) => out.push({ id: e.id, value: e.value, rank: i && Math.abs(a[i - 1].value - e.value) < EPS ? out[i - 1].rank : i + 1 }));
  return out;
}

/** The lowest `percent` of those with a mark. Anyone level with the last one in is included. */
export function bottom(entries: { id: string; value: Mark | null | undefined }[], percent: number): Set<string> {
  const a = ranked(entries).reverse();
  if (!a.length || percent <= 0) return new Set();
  const cut = a[Math.min(a.length, Math.max(1, Math.ceil(percent / 100 * a.length - 1e-9))) - 1].value;
  return new Set(a.filter(e => e.value <= cut + EPS).map(e => e.id));
}

/** The value that a share `q` of a sorted list is at or below, in Excel's way (PERCENTILE.INC). */
export const quantile = (sorted: number[], q: number) => { const i = (sorted.length - 1) * q, lo = Math.floor(i); return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo); };

export const markOf = (c: Pick<Course, 'marks'>, examId: string, studentId: string): Mark | null => c.marks[examId]?.[studentId] ?? null;
export const studentsIn = (c: Course, sectionId?: string | null) => (sectionId ? c.students.filter(s => s.sectionId === sectionId) : c.students);

/** Students in the section who have no entry at all for this exam: not even absent. */
export const withoutEntry = (c: Course, examId: string, sectionId?: string | null) =>
  studentsIn(c, sectionId).filter(s => markOf(c, examId, s.id) == null);

export const examState = (c: Course, exam: Exam): 'empty' | 'partial' | 'complete' => {
  const missing = withoutEntry(c, exam.id).length;
  return missing === c.students.length ? 'empty' : missing ? 'partial' : 'complete';
};

interface Unit { name: string; exams: Exam[]; best: number; weight: number; group: Group | null }

/** What the 100 marks are made of: each group once, and each exam that is in no group. */
export function units(c: Pick<Course, 'exams' | 'groups'>): Unit[] {
  const out: Unit[] = [];
  for (const e of c.exams) {
    const group = c.groups.find(g => g.id === e.groupId) ?? null;
    if (!group) { out.push({ name: e.name, exams: [e], best: 1, weight: e.weight, group }); continue; }
    const seen = out.find(u => u.group?.id === group.id);
    if (seen) seen.exams.push(e);
    else out.push({ name: group.name, exams: [e], best: group.best, weight: 0, group });
  }
  for (const u of out) if (u.group) u.weight = round(u.exams[0].weight * Math.min(u.best, u.exams.length), 4);
  return out;
}
export const totalWeight = (c: Pick<Course, 'exams' | 'groups'>) => round(units(c).reduce((s, u) => s + u.weight, 0), 4);

export interface Part {
  examId: string; name: string; mark: Mark; max: number;
  /** Marks earned towards the 100, or null when this exam is not one of those counted. */
  points: number | null; outOf: number; group: string | null;
}
export interface Standing {
  /** Marks earned so far, out of `outOf`. The two differ from `score` only for an excused student. */
  earned: number; outOf: number;
  /** The same result out of the full `covered` marks. This is what students are compared on. */
  score: number | null;
  parts: Part[]; absent: string[]; excused: string[];
}
export interface Cumulative {
  /** Exams every student has an entry for. Only these count, so nobody is compared on half an exam. */
  included: Exam[];
  /** Exams under way: some students still have no entry. */
  waiting: { exam: Exam; missing: number }[];
  /** Marks out of 100 the included exams stand for. */
  covered: number;
  /** Parts of the course still to come. */
  left: string[];
  by: Map<string, Standing>;
}

export function cumulative(c: Course): Cumulative {
  const included: Exam[] = [], waiting: Cumulative['waiting'] = [];
  for (const exam of c.exams) {
    const state = c.students.length ? examState(c, exam) : 'empty';
    if (state === 'complete') included.push(exam);
    else if (state === 'partial') waiting.push({ exam, missing: withoutEntry(c, exam.id).length });
  }
  const held = units(c).map(u => ({ ...u, exams: u.exams.filter(e => included.includes(e)) }));
  const each = (u: Unit) => u.exams[0].weight;
  const covered = round(held.reduce((s, u) => s + (u.exams.length ? each(u) * Math.min(u.best, u.exams.length) : 0), 0), 4);
  const left = units(c).filter((u, i) => {
    const h = held[i];
    return (h.exams.length ? each(h) * Math.min(h.best, h.exams.length) : 0) < u.weight - EPS;
  }).map(u => u.name);

  const by = new Map<string, Standing>();
  for (const st of c.students) {
    let earned = 0, outOf = 0;
    const parts: Part[] = [], absent: string[] = [], excused: string[] = [];
    for (const u of held) {
      if (!u.exams.length) continue;
      const w = each(u);
      const got = u.exams.map(exam => ({ exam, mark: markOf(c, exam.id, st.id)! }));
      const sat = got.filter(g => g.mark !== 'EX');
      const share = (g: { exam: Exam; mark: Mark }) => (isNum(g.mark) ? g.mark / g.exam.max : 0);
      // An absence earns nothing, so it only counts when there are not enough other exams to choose from.
      const used = [...sat].sort((a, b) => share(b) - share(a) || Number(b.mark !== 'AB') - Number(a.mark !== 'AB')).slice(0, u.best);
      outOf += w * used.length;
      for (const g of got) {
        const counts = used.includes(g);
        if (counts) earned += share(g) * w;
        if (g.mark === 'EX') excused.push(g.exam.name);
        if (counts && g.mark === 'AB') absent.push(g.exam.name);
        parts.push({ examId: g.exam.id, name: g.exam.name, mark: g.mark, max: g.exam.max, points: counts ? share(g) * w : null, outOf: w, group: u.group?.id ?? null });
      }
    }
    parts.sort((a, b) => c.exams.findIndex(e => e.id === a.examId) - c.exams.findIndex(e => e.id === b.examId));
    by.set(st.id, { earned: round(earned, 6), outOf: round(outOf, 4), score: outOf > 0 ? round(earned / outOf * covered, 6) : null, parts, absent, excused });
  }
  return { included, waiting, covered, left, by };
}

/** How many exams each student finished in the bottom group of, among the students in view. */
export function repeatedLows(c: Course, sectionId: string | null, percent: number): Map<string, string[]> {
  const out = new Map<string, string[]>(), group = studentsIn(c, sectionId);
  for (const exam of c.exams) {
    const entries = group.map(s => ({ id: s.id, value: markOf(c, exam.id, s.id) }));
    if (!entries.some(e => e.value != null)) continue;
    const low = bottom(entries, percent);
    for (const e of entries) if (low.has(e.id) || e.value === 'AB') out.set(e.id, [...(out.get(e.id) ?? []), exam.name]);
  }
  return out;
}

export interface Odd { examId: string; studentId: string; mark: number; why: string }
/**
 * Marks that look like a slip of the finger: far from everyone else's, or nothing like the same
 * student's other marks. Each mark is held against the class without it, so that one very wrong
 * entry cannot hide itself. Only ever a question, never a correction.
 */
export function oddMarks(c: Pick<Course, 'exams' | 'marks'>): Odd[] {
  const out: Odd[] = [], z = new Map<string, Map<string, number>>(), means = new Map<string, number>();
  for (const e of c.exams) {
    const all = Object.entries(c.marks[e.id] ?? {}).filter((x): x is [string, number] => isNum(x[1])), n = all.length;
    if (n < 12) continue;
    const sum = all.reduce((t, [, v]) => t + v, 0), squares = all.reduce((t, [, v]) => t + v * v, 0);
    means.set(e.id, sum / n);
    z.set(e.id, new Map(all.map(([id, v]) => {
      const mean = (sum - v) / (n - 1), sd = Math.sqrt(Math.max(0, (squares - v * v) / (n - 1) - mean * mean));
      return [id, (v - mean) / Math.max(sd, e.max * .04)];
    })));
  }
  for (const [examId, scores] of z) for (const [studentId, me] of scores) {
    const others = [...z].flatMap(([id, m]) => (id !== examId && m.has(studentId) ? [m.get(studentId)!] : [])), usual = others.length > 1 ? others.reduce((a, b) => a + b, 0) / others.length : null;
    const mark = c.marks[examId][studentId] as number;
    if (Math.abs(me) >= 3.6) out.push({ examId, studentId, mark, why: `The rest of the class averages ${fmt(means.get(examId)!)}.` });
    else if (usual != null && Math.abs(me) >= 1.8 && Math.abs(me - usual) >= 3.4) out.push({ examId, studentId, mark, why: `That is far ${me < usual ? 'below' : 'above'} this student’s other marks.` });
  }
  return out;
}

/* ---------- roll numbers and addresses ---------- */

/** PGP/92/276, pgp-92-276 and PGP92276 are the same student. */
export const rollKey = (roll: unknown) => String(roll ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const looksLikeRoll = (v: unknown) => /^[A-Z]{2,5}\d{5}R?$/.test(rollKey(v)) && /[a-z]/i.test(String(v)) && String(v).length < 20;

/** PGP/92/276 is pgp92276@..., and a repeater's R is dropped: PGP/91/129R is pgp91129@... */
export const emailFor = (roll: string, domain: string) => `${rollKey(roll).toLowerCase().replace(/(\d)r$/, '$1')}@${domain}`;
export const isEmail = (s: string) => /^[^\s@<>(),;:"]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(s) && s.length <= 254;
