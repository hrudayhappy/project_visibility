import 'server-only';
import type { Mark } from '@/lib/engine';
import type { User } from './auth';
import { change } from './courses';
import { createCourse, saveCells } from './marks';
import { normal, random, sampleClass } from '@/lib/sample-class';

export async function sampleCourse(user: User): Promise<string> {
  const rnd = random(7), students = sampleClass(128, i => (i < 65 ? 'D' : 'E')).map(x => ({ ...x, email: `${x.roll.toLowerCase().replace(/\W/g, '')}@example.edu` }));
  const id = await createCourse(user, { name: 'Sample: Marketing Management', batch: 'PGP90', academicYear: '2026-27', term: 'Term I', sections: ['D', 'E'], students });
  const setup: [string, number, number][] = [['Quiz 1', 15, 10], ['Quiz 2', 15, 10], ['Quiz 3', 15, 10], ['Mid Term', 40, 30], ['End Term', 60, 50]];
  const made = await change(user, id, 'own', async (tx, c) => {
    const [g] = await tx`insert into app.groups ${tx({ course_id: id, name: 'Quizzes', best: 2 })} returning id`;
    const exams = await tx`insert into app.exams ${tx(setup.map(([name, max, weight], position) => ({ course_id: id, name, max, weight, position, group_id: position < 3 ? g.id : null })))} returning id, position`;
    return { students: c.students, exams: exams.sort((a, b) => a.position - b.position).map(e => e.id as string) };
  });
  const cells = made.students.flatMap((s, i) => {
    const level = 0.62 + normal(rnd) * 0.13 + (i < 65 ? 0.02 : -0.02);
    return made.exams.slice(0, 4).map((examId, k) => {
      const max = setup[k][1], share = level + normal(rnd) * 0.08 + (k === 3 ? -0.06 : 0.08);
      let mark: Mark = Math.round(Math.min(1, Math.max(0.12, share)) * max * 2) / 2;
      if ((i === 11 && k === 1) || (i === 70 && k === 3)) mark = 'AB';
      if (i === 40 && k === 2) mark = 'EX';
      return { examId, studentId: s.id, from: '', to: String(mark) };
    });
  });
  await saveCells(user, id, cells, 'sample');
  return id;
}
