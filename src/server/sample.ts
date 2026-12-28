import 'server-only';
import type { Mark } from '@/lib/engine';
import type { User } from './auth';
import { change } from './courses';
import { createCourse, saveCells } from './marks';

const FIRST = 'Aarav Aditi Akash Ananya Arjun Bhavna Chetan Deepa Devika Dhruv Esha Farhan Gauri Harsh Ishita Jatin Kavya Kiran Lakshay Maya Meera Mohit Nandini Neel Nikita Omkar Pooja Pranav Radhika Rohan Sahil Sneha Tanvi Varun'.split(' ');
const LAST = 'Bansal Chandra Dutta Fernandes Ghosh Iyer Joshi Kulkarni Mathur Nair Pillai Qureshi Reddy Saxena Thomas Verma Wadhwa'.split(' ');

/** The same made-up class every time, with addresses that cannot receive mail. */
function random(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }

export async function sampleCourse(user: User): Promise<string> {
  const rnd = random(7), normal = () => (rnd() + rnd() + rnd() + rnd() + rnd() + rnd() - 3) / 0.7071;
  const students = Array.from({ length: 128 }, (_, i) => {
    const no = String(i + 101);
    return { roll: `PGP/90/${no}`, name: `${FIRST[(i * 7 + Math.floor(i / 34)) % FIRST.length]} ${LAST[(i * 5 + 3) % LAST.length]}`, section: i < 65 ? 'D' : 'E', email: `pgp90${no}@example.edu` };
  });
  const id = await createCourse(user, { name: 'Sample: Marketing Management', batch: 'Made-up class', academicYear: '2026-27', term: 'Term I', sections: ['D', 'E'], students });
  const setup: [string, number, number][] = [['Quiz 1', 15, 10], ['Quiz 2', 15, 10], ['Quiz 3', 15, 10], ['Mid Term', 40, 30], ['End Term', 60, 50]];
  const made = await change(user, id, 'own', async (tx, c) => {
    const [g] = await tx`insert into app.groups ${tx({ course_id: id, name: 'Quizzes', best: 2 })} returning id`;
    const exams = await tx`insert into app.exams ${tx(setup.map(([name, max, weight], position) => ({ course_id: id, name, max, weight, position, group_id: position < 3 ? g.id : null })))} returning id, position`;
    return { students: c.students, exams: exams.sort((a, b) => a.position - b.position).map(e => e.id as string) };
  });
  const cells = made.students.flatMap((s, i) => {
    const level = 0.62 + normal() * 0.13 + (i < 65 ? 0.02 : -0.02);
    return made.exams.slice(0, 4).map((examId, k) => {
      const max = setup[k][1], share = level + normal() * 0.08 + (k === 3 ? -0.06 : 0.08);
      let mark: Mark = Math.round(Math.min(1, Math.max(0.12, share)) * max * 2) / 2;
      if ((i === 11 && k === 1) || (i === 70 && k === 3)) mark = 'AB';
      if (i === 40 && k === 2) mark = 'EX';
      return { examId, studentId: s.id, from: '', to: String(mark) };
    });
  });
  await saveCells(user, id, cells, 'sample');
  return id;
}
