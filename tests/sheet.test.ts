import { describe, expect, it } from 'vitest';
import * as X from '@e965/xlsx';
import { emailFor, type Course } from '@/lib/engine';
import { readFile } from '@/lib/readfile';
import { checkMarks, classList, columnProblems, firstChoices, noFixes, readSheet, type Rows, type Sheet } from '@/lib/sheet';

const NAMES = ['ASHA RAO', 'BILAL KHAN', 'CHITRA S', 'DEV PATEL'];
const students = NAMES.map((name, i) => ({ id: `s${i}`, sectionId: i < 2 ? 'D' : 'E', roll: `PGP/90/00${i + 1}`, name, email: `pgp9000${i + 1}@example.edu` }));
const base = (over: Partial<Course> = {}): Course => ({ id: 'x', name: 'QAM', batch: '', academicYear: '', term: '', rev: 1, closed: false, sections: [{ id: 'D', name: 'D' }, { id: 'E', name: 'E' }], students, exams: [], groups: [], marks: {}, ...over });

const TOP: Rows = [
  ['INDIAN INSTITUTE OF MANAGEMENT LUCKNOW'], ['Faculty Results Template'], ['Batch(s) : PGP90,PhD75'], ['Academic Year : 2090-91'], ['Term : Term I'], [],
  ['Course', 'QUANTITATIVE METHODS'], ['Section(s)', 'D and E'], ['Professor', 'Prof. Test'], [],
  ['S.No.', 'Roll No', 'Student Name', 'Section', 'Quiz 1 (15)', 'Mid Term', 'Total Marks'],
];
const ROWS: Rows = [[1, 'PGP/90/001', 'ASHA RAO', 'D', 13, 20, 33], [2, 'PGP/90/002', 'BILAL KHAN', 'D', 11.5, 25, 36.5], [3, 'PGP/90/003', 'CHITRA S', 'E', 15, 28, 43], [4, 'PGP/90/004', 'DEV PATEL', 'E', 9, 30, 39]];
const sheet = (rows: Rows = ROWS) => { const s = readSheet('Sheet1', [...TOP, ...rows]); if ('error' in s) throw new Error(s.error); return s as Sheet; };
const chosen = (s: Sheet) => { const c = firstChoices(s, []); s.markColumns.forEach((m, i) => { c[m.i].max = [15, 40][i]; c[m.i].weight = [20, 30][i]; }); return c; };
const edit = (r: number, c: number, v: string | number | null) => ROWS.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row));

describe('finding the list', () => {
  it('reads the course details, columns and rows under any heading', () => {
    const s = sheet();
    expect(s.info).toEqual({ course: 'QUANTITATIVE METHODS', sections: 'D and E', term: 'Term I', year: '2090-91', batch: 'PGP90,PhD75' });
    expect(s.columns.map(c => c.kind)).toEqual(['serial', 'roll', 'name', 'section', 'mark', 'mark', 'total']);
    expect(s.markColumns[0].hint).toBe(15); expect(s.rows).toHaveLength(4); expect(s.rows[0].line).toBe(12);
  });
  it('reads a maximum from a row of its own, and headings over two rows', () => {
    const s = readSheet('S', [['Roll No', 'Name', 'Quiz', 'Mid'], [null, null, 'One', 'Term'], [null, null, 15, 40], ['PGP/90/001', 'ASHA RAO', 13, 20], ['PGP/90/002', 'BILAL KHAN', 12, 20]]) as Sheet;
    expect(s.markColumns.map(c => [c.name, c.hint])).toEqual([['Quiz One', 15], ['Mid Term', 40]]);
  });
  it('ignores averages under the list, but asks about marks with no roll number', () => {
    const s = sheet([...ROWS, [null, null, 'Mean', null, 12.1, 25, 37], [5, null, null, null, 10, 10, 20]]);
    expect(s.rows).toHaveLength(5); expect(s.rows[4].roll).toBe('');
  });
  it('refuses two lists side by side, and sheets with none', () => {
    expect(readSheet('S', [['Roll', 'M', 'Roll', 'M'], ['PGP/90/001', 1, 'PGP/90/003', 1], ['PGP/90/002', 1, 'PGP/90/004', 1]])).toHaveProperty('error');
    expect(readSheet('S', [['hello'], [1]])).toHaveProperty('error'); expect(readSheet('S', [])).toHaveProperty('error');
  });
});

describe('class list', () => {
  const email = (r: string) => emailFor(r, 'example.edu');
  it('builds students with sections and addresses from a blank sheet', () => {
    const blank = sheet(ROWS.map(r => [...r.slice(0, 4), null, null, null]));
    const l = classList([blank], email, () => ''); expect(l.problems).toEqual([]); expect(l.students[2]).toEqual({ roll: 'PGP/90/003', name: 'CHITRA S', section: 'E', email: 'pgp90003@example.edu' });
  });
  it('catches a repeated roll number, and a repeater who would share an address', () => {
    expect(classList([sheet([...ROWS, [5, 'pgp-90-001', 'ASHA RAO', 'D']])], email, () => '').problems[0]).toMatch(/listed twice/);
    expect(classList([sheet([...ROWS, [5, 'PGP/90/001R', 'EKTA M', 'D']])], email, () => '').problems[0]).toMatch(/share the address/);
  });
});

describe('checking marks', () => {
  const run = (s: Sheet, c = base(), fix = noFixes(), scope = c.students) => checkMarks(s, chosen(s), c, scope, fix);
  it('passes a clean sheet and keeps every mark with its student', () => {
    const r = run(sheet()); expect(r.open).toBe(0); expect(r.values).toHaveLength(8); expect(r.totalNote).toMatch(/4 rows/);
    expect(r.values).toContainEqual({ studentId: 's1', column: 4, mark: 11.5 });
  });
  it('matches by roll number, never by position', () => {
    const r = run(sheet([ROWS[3], ROWS[1], ROWS[0], ROWS[2]])); expect(r.open).toBe(0);
    expect(r.values.find(v => v.studentId === 's0' && v.column === 4)!.mark).toBe(13);
  });
  it.each([[16, 'above the maximum'], ['1O', 'not a mark'], ['85%', 'not a mark'], [null, 'no mark'], [-2, 'below zero']])('stops at %s', (v, why) => {
    const r = run(sheet(edit(0, 4, v))); const i = r.issues.find(x => x.kind === 'value')!;
    expect(r.open).toBeGreaterThan(0); expect(i.text).toContain(why); expect(r.values.some(x => x.studentId === 's0' && x.column === 4)).toBe(false);
  });
  it('takes a typed correction only when it is itself valid', () => {
    const s = sheet(edit(0, 4, 'x')), fix = noFixes(), key = `${s.rows[0].line}:4`;
    fix.value[key] = '99'; expect(run(s, base(), fix).open).toBeGreaterThan(0);
    fix.value[key] = '13'; expect(run(s, base(), fix).open).toBe(0);
    const blank = sheet(edit(0, 4, null)), leave = noFixes(); leave.value[key] = ''; leave.ok = {};
    expect(run(blank, base(), leave).issues.filter(i => i.kind === 'value').every(i => i.done)).toBe(true);
  });
  it('asks about an unknown roll number, a repeat, a different name and a different section', () => {
    expect(run(sheet(edit(0, 1, 'PGP/90/999'))).issues.map(i => i.kind)).toEqual(expect.arrayContaining(['row', 'missing']));
    expect(run(sheet([...ROWS, [5, 'PGP/90/001', 'ASHA RAO', 'D', 1, 2, 3]])).issues.map(i => i.kind)).toContain('twice');
    expect(run(sheet(edit(0, 2, 'SOMEONE ELSE'))).open).toBe(1); expect(run(sheet(edit(0, 3, 'E'))).open).toBe(1);
  });
  it("notices when a row does not add up to the sheet's own total, even at a weighted total", () => {
    expect(run(sheet(edit(1, 5, 26))).issues[0]).toMatchObject({ kind: 'total', done: false });
    const weighted = ROWS.map(r => [...r.slice(0, 6), Number(r[4]) / 15 * 20 + Number(r[5]) / 40 * 30]);
    expect(run(sheet(weighted)).open).toBe(0);
    weighted[2] = [...weighted[2].slice(0, 6), 1]; expect(run(sheet(weighted)).open).toBe(1);
  });
  it('asks before a zero, a maximum that differs from the heading, or replacing a mark', () => {
    expect(run(sheet([[1, 'PGP/90/001', 'ASHA RAO', 'D', 0, 20, 20], ...ROWS.slice(1)])).issues[0].text).toMatch(/has a 0/);
    const s = sheet(), c = chosen(s); c[4].max = 20;
    expect(checkMarks(s, c, base(), students, noFixes()).issues[0].text).toMatch(/mentions 15/);
    const has = base({ exams: [{ id: 'q', name: 'Quiz 1', max: 15, weight: 20, groupId: null }], marks: { q: { s0: 12, s1: 11.5 } } });
    const again = firstChoices(s, has.exams); expect(again[4].examId).toBe('q'); again[5] = { ...again[5], max: 40, weight: 30 };
    const r = checkMarks(s, again, has, students, noFixes()); expect(r.issues).toHaveLength(1); expect(r.issues[0]).toMatchObject({ kind: 'replace', changes: [{ from: '12', to: '13' }] });
  });
  it('brings in one section only, from a sheet that holds both', () => {
    const r = run(sheet(), base(), noFixes(), students.slice(0, 2)); expect(r.open).toBe(0); expect(r.elsewhere).toBe(2); expect(r.values).toHaveLength(4);
  });
  it('will not go on without a maximum and a weightage', () => {
    const s = sheet(); expect(columnProblems(s, firstChoices(s, []), base())).toHaveLength(4); expect(columnProblems(s, chosen(s), base())).toEqual([]);
  });
});

it('reads a real Excel file, percentages and dates included', async () => {
  const ws = X.utils.aoa_to_sheet([...TOP, ...ROWS]);
  ws.E12 = { t: 'n', v: 0.85, z: '0%' }; ws.E13 = { t: 'n', v: 46000, z: 'd/m/yy' }; ws.E14 = { t: 'n', v: 0.1 + 0.2 };
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'D and E');
  const [{ tab, rows }] = await readFile(X.write(wb, { type: 'array', bookType: 'xlsx' }));
  expect(tab).toBe('D and E'); expect(rows[11][4]).toBe('85%'); expect(typeof rows[12][4]).toBe('string'); expect(rows[13][4]).toBe(0.3); expect(rows[14][4]).toBe(9);
});
