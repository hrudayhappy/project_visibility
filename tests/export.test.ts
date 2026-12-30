// The exported sheet has to be the institute's own, line for line, and has to come back in without a question.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as X from '@e965/xlsx';
import type { Course, Mark } from '@/lib/engine';
import { excelBlob, pdfBlob, resultSheet } from '@/lib/export';
import { readFile } from '@/lib/readfile';
import { checkMarks, firstChoices, noFixes, readSheet, type Sheet } from '@/lib/sheet';

const load = async (path: string) => { const b = fs.readFileSync(`public${path}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const course = (sections: string[], professors = ['Prof. A Test'], exams: [string, number, number][] = [['CP', 5, 5], ['Quiz', 25, 25], ['Mid Term', 30, 30], ['End Term', 40, 40]]): Course => {
  const students = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, sectionId: sections[Math.floor(i / 8 * sections.length)], roll: `PGP/90/00${i + 1}`, name: `Student ${'ABCDEFGH'[i]}`, email: '' }));
  return { id: 'c', name: 'Marketing Management-I', batch: 'PGP90', academicYear: '2090-91', term: 'Term I', rev: 1, closed: false, professors, sections: sections.map(s => ({ id: s, name: s })), students, groups: [],
    exams: exams.map(([name, max, weight], i) => ({ id: `e${i}`, name, max, weight, groupId: null })), marks: Object.fromEntries(exams.map(([, max], k) => [`e${k}`, Object.fromEntries(students.map((s, i) => [s.id, (k === 1 && i === 2 ? 'AB' : max * .5 + i * max / 40) as Mark]))])) };
};
const rows = (c: Course, sectionId: string | null) => resultSheet(c, sectionId).lines.map(l => (l.across ? [l.across.v] : l.cells.map(x => x.v ?? '')));

describe('the results sheet', () => {
  it('has the lines of the original, in the same order', () => {
    const r = rows(course(['E']), 'E');
    expect(r.slice(0, 5).map(x => x[0])).toEqual(['INDIAN INSTITUTE OF MANAGEMENT LUCKNOW', 'Faculty Results Template', 'Batch(s) : PGP90', 'Academic Year : 2090-91', 'Term : Term I']);
    expect(r.slice(6, 10).map(x => x.slice(0, 2))).toEqual([['Course', 'MARKETING MANAGEMENT-I'], ['Section(s)', 'E'], ['Professor', 'Prof. A Test'], ['Term', 'Term I']]);
    expect(r[5].join('') + r.slice(10, 17).flat().join('')).toBe(''); expect(r[17]).toEqual(['S.No.', 'Roll No', 'Student Name', 'CP (5)', 'Quiz (25)', 'Mid Term (30)', 'End Term (40)', 'Total Marks']);
    expect(r[18]).toEqual([1, 'PGP/90/001', 'STUDENT A', 2.5, 12.5, 15, 20, 50]); expect(r[20][4]).toBe('AB'); expect(r).toHaveLength(26);
  });
  it('gives a joint sheet a Section column and yellow headings', () => {
    const s = resultSheet(course(['D', 'E'], ['Prof. A Longer Name', 'Prof. Another Long Name']), null); expect(s.lines[17].cells[3]).toMatchObject({ v: 'Section', fill: '#FFFF00', thick: 'box' }); expect(s.lines[7].cells[1].v).toBe('D and E'); expect(s.lines[8].cells[1]).toMatchObject({ v: 'Prof. A Longer Name and Prof. Another Long Name', wrap: false });
  });
  it('shows marks scaled to their weightage, on their own or beside the marks as entered', () => {
    const c = course(['E'], undefined, [['Quiz', 20, 10], ['End Term', 90, 90]]), head = (show: 'raw' | 'scaled' | 'both') => resultSheet(c, 'E', show).lines[17].cells.slice(3).map(x => x.v);
    expect(head('raw')).toEqual(['Quiz (20)', 'End Term (90)', 'Total Marks']); expect(head('scaled')).toEqual(['Quiz (10)', 'End Term (90)', 'Total Marks']); expect(head('both')).toEqual(['Quiz (20)', 'Quiz scaled (10)', 'End Term (90)', 'Total Marks']);
    expect(resultSheet(c, 'E', 'both').lines[18].cells.slice(3).map(x => x.v)).toEqual([10, 5, 45, 50]);
  });
  it('is a real Excel file with the logo, and comes back in without a question', async () => {
    for (const show of ['raw', 'both'] as const) {
      const c = course(['D', 'E'], undefined, [['Quiz', 20, 10], ['End Term', 90, 90]]), data = await (await excelBlob(c, null, show, load)).arrayBuffer();
      const book = X.read(data, { bookFiles: true }) as X.WorkBook & { keys: string[] }; expect(book.keys.some(k => /media\/.*\.png/.test(k))).toBe(true); expect(book.SheetNames[0]).toBe('Marks'); expect(book.Sheets.Marks['!merges']).toHaveLength(5);
      const s = readSheet('Marks', (await readFile(data))[0].rows) as Sheet; expect(s.info).toMatchObject({ course: 'MARKETING MANAGEMENT-I', sections: 'D and E', year: '2090-91', batch: 'PGP90' });
      const again = checkMarks(s, firstChoices(s, c.exams), c, c.students, noFixes()); expect(again.issues).toEqual([]); expect(again.values).toHaveLength(16);
    }
  });
  it('makes a PDF too', async () => { const b = await (await pdfBlob(course(['D', 'E']), null, 'raw', load)).arrayBuffer(); expect(new TextDecoder().decode(b.slice(0, 5))).toBe('%PDF-'); });
});
