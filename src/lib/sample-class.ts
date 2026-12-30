// A made-up class, the same every time. It fills the sample course, and the sample sheet a professor can try the upload with.
import type { Course, Mark } from './engine';
import { type ResultSheet, resultSheet } from './export';

const FIRST = 'Aarav Aditi Akash Ananya Arjun Bhavna Chetan Deepa Devika Dhruv Esha Farhan Gauri Harsh Ishita Jatin Kavya Kiran Lakshay Maya Meera Mohit Nandini Neel Nikita Omkar Pooja Pranav Radhika Rohan Sahil Sneha Tanvi Varun'.split(' ');
const LAST = 'Bansal Chandra Dutta Fernandes Ghosh Iyer Joshi Kulkarni Mathur Nair Pillai Qureshi Reddy Saxena Thomas Verma Wadhwa'.split(' ');

export function random(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }
export const normal = (rnd: () => number) => (rnd() + rnd() + rnd() + rnd() + rnd() + rnd() - 3) / 0.7071;
export const sampleClass = (n: number, section: (i: number) => string) => Array.from({ length: n }, (_, i) => ({ roll: `PGP/90/${i + 101}`, name: `${FIRST[(i * 7 + Math.floor(i / 34)) % FIRST.length]} ${LAST[(i * 5 + 3) % LAST.length]}`, section: section(i) }));

/**
 * The institute's sheet, half filled in: three components have marks and two are still to come.
 * One mark is above its maximum and one cell is empty, so that the checks have something to find.
 */
export function sampleSheet(): ResultSheet {
  const rnd = random(11), students = sampleClass(64, () => 'E').map(s => ({ id: s.roll, sectionId: 'E', email: '', ...s })), comps: [string, number][] = [['CP', 5], ['Project', 25], ['Quiz', 15], ['Mid Term', 25], ['End Term', 30]];
  const exams = comps.map(([name, max]) => ({ id: name, name, max, weight: max, groupId: null })), marks: Course['marks'] = {};
  const level = students.map(() => 0.7 + normal(rnd) * 0.1);
  for (const [k, e] of exams.slice(0, 3).entries()) marks[e.id] = Object.fromEntries(students.map((s, i): [string, Mark] => [s.id, Math.round(Math.min(1, Math.max(0.35, level[i] + normal(rnd) * 0.06)) * e.max * [2, 1, 8][k]) / [2, 1, 8][k]]));
  marks.Quiz[students[22].id] = 115; delete marks.Quiz[students[40].id]; marks.Quiz[students[9].id] = 'AB';
  const sheet = resultSheet({ id: '', name: 'Sample Marketing Management-I', batch: 'PGP90', academicYear: '2026-27', term: 'Term I', rev: 0, closed: false, professors: ['Prof. A Sample'], sections: [{ id: 'E', name: 'E' }], students, exams, groups: [], marks }, 'E');
  // A sheet kept by hand adds up whatever is there.
  for (const line of sheet.lines.slice(sheet.head + 1)) line.cells[line.cells.length - 1].v = Math.round(line.cells.slice(3, -1).reduce((t, c) => t + (typeof c.v === 'number' ? c.v : 0), 0) * 1000) / 1000;
  return { ...sheet, notes: [], file: 'Sample marks sheet' };
}
