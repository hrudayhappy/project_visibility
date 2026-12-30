'use server';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { Sheet } from '@/lib/sheet';
import { change, openCourse } from '@/server/courses';
import { addStudents, createCourse, importMarks, saveCells } from '@/server/marks';
import { Problem } from '@/server/problem';
import { run } from '@/server/run';
import { sampleCourse } from '@/server/sample';
import { sendCopy, startSend, stopSend, resumeSend } from '@/server/sends';
import { isEmail, rollKey } from '@/lib/engine';

const id = z.uuid(), label = (what: string, max = 80) => z.string().trim().min(1, `Enter ${what}.`).max(max, `Keep ${what} under ${max} characters.`);
const listed = z.object({ roll: z.string().trim().min(1).max(30), name: z.string().trim().min(1).max(120), section: z.string().trim().max(20), email: z.string().trim().max(254) });
const maximum = z.number('Enter the maximum marks.').positive('The maximum must be more than 0.').max(10000).multipleOf(0.0001), weight = z.number('Enter the weightage.').min(0, 'The weightage cannot be below 0.').max(100, 'The weightage cannot be above 100.').multipleOf(0.0001);

export async function addSample() {
  return run(z.undefined(), undefined, async (_, user) => sampleCourse(user));
}

export async function saveMarks(input: unknown) {
  return run(z.object({ courseId: id, source: z.enum(['typed', 'pasted', 'undone']), changes: z.array(z.object({ examId: id, studentId: id, from: z.string().max(20), to: z.string().max(40) })).min(1).max(5000) }), input, (d, user) => saveCells(user, d.courseId, d.changes, d.source));
}

const cell = z.string().max(300), column = z.object({ i: z.number().int(), name: z.string().max(300), kind: z.string().max(10), hint: z.number().nullable() });
const sheetShape = z.object({
  tab: z.string().max(100), hasTotal: z.boolean(), info: z.record(z.string(), z.string().max(500)), columns: z.array(column).max(250), markColumns: z.array(column).max(100),
  rows: z.array(z.object({ line: z.number().int(), at: cell.optional(), roll: cell, name: cell, section: cell, email: cell, total: cell, cells: z.record(z.string(), cell) })).max(5000),
});
const uploaded = {
  fileName: z.string().max(260), sheet: sheetShape,
  choices: z.record(z.string(), z.object({ on: z.boolean(), examId: id.nullable(), name: z.string().trim().max(80), max: maximum.nullable(), weight: weight.nullable() })),
  fix: z.object({ value: z.record(z.string(), z.string().max(40)), assign: z.record(z.string(), z.string().max(40)), pick: z.record(z.string(), z.number()), ok: z.record(z.string(), z.literal(true)), missing: z.record(z.string(), z.enum(['AB', 'leave'])) }),
};
export async function uploadMarks(input: unknown) {
  return run(z.object({ courseId: id, sectionId: id.nullable(), ...uploaded }), input, async (d, user) => { const out = await importMarks(user, d.courseId, { ...d, sheet: d.sheet as unknown as Sheet }); refresh(); return out; });
}
/** One sheet makes the course, its sections, its class list and the marks that are already in it. Either all of it is saved, or none. */
export async function addCourse(input: unknown) {
  return run(z.object({ name: label('the course name', 120), batch: z.string().trim().max(80), academicYear: z.string().trim().max(20), term: z.string().trim().max(30), sections: z.array(z.string().trim().max(20)).max(30), students: z.array(listed).max(2000), upload: z.object(uploaded).nullish() }), input,
    async (d, user) => createCourse(user, { ...d, upload: d.upload && { ...d.upload, sheet: d.upload.sheet as unknown as Sheet } }));
}

const examShape = z.object({ courseId: id, name: label('the component name'), max: maximum, weight });
export async function addExam(input: unknown) {
  return run(examShape, input, async (d, user) => {
    await change(user, d.courseId, 'marks', async (tx, c) => {
      if (c.exams.some(e => e.name.toLowerCase() === d.name.toLowerCase())) throw new Problem(`There is already a component called ${d.name}.`);
      await tx`insert into app.exams ${tx({ course_id: d.courseId, name: d.name, max: d.max, weight: d.weight, position: c.exams.length })}`;
    }, { log: `Added ${d.name}, out of ${d.max}, weightage ${d.weight}` });
    refresh();
  });
}
export async function editExam(input: unknown) {
  return run(examShape.extend({ examId: id }), input, async (d, user) => {
    await change(user, d.courseId, 'own', async (tx, c) => {
      const exam = c.exams.find(e => e.id === d.examId);
      if (!exam) throw new Problem('That component no longer exists.');
      if (c.exams.some(e => e.id !== d.examId && e.name.toLowerCase() === d.name.toLowerCase())) throw new Problem(`There is already a component called ${d.name}.`);
      await tx`update app.exams set name = ${d.name}, max = ${d.max}, weight = ${d.weight} where id = ${d.examId}`;
      // Exams that compete for the same slots have to be worth the same.
      if (exam.groupId) await tx`update app.exams set weight = ${d.weight} where group_id = ${exam.groupId}`;
    }, { log: `Changed ${d.name}: out of ${d.max}, weightage ${d.weight}` });
    refresh();
  });
}
export async function deleteExam(input: unknown) {
  return run(z.object({ courseId: id, examId: id }), input, async (d, user) => {
    await change(user, d.courseId, 'own', async (tx, c) => {
      const exam = c.exams.find(e => e.id === d.examId);
      if (!exam) return;
      await tx`delete from app.marks where exam_id = ${d.examId}`;
      await tx`delete from app.exams where id = ${d.examId} and course_id = ${d.courseId}`;
      const group = c.groups.find(g => g.id === exam.groupId);
      if (group && c.exams.filter(e => e.groupId === group.id).length - 1 <= group.best) {
        await tx`update app.exams set group_id = null where group_id = ${group.id}`; await tx`delete from app.groups where id = ${group.id}`;
      }
      await tx`insert into app.audit (course_id, user_id, action) values (${d.courseId}, ${user.id}, ${`Deleted ${exam.name} and its marks`})`;
    });
    refresh();
  });
}
export async function saveGroup(input: unknown) {
  return run(z.object({ courseId: id, groupId: id.nullable(), name: label('a name'), best: z.number().int().min(1), examIds: z.array(id).min(2, 'Tick at least two exams.') }), input, async (d, user) => {
    await change(user, d.courseId, 'own', async (tx, c) => {
      const exams = c.exams.filter(e => d.examIds.includes(e.id));
      if (exams.length !== new Set(d.examIds).size) throw new Problem('One of those exams no longer exists.');
      if (exams.some(e => e.groupId && e.groupId !== d.groupId)) throw new Problem('A component can only be in one "best of" rule.');
      if (d.best >= exams.length) throw new Problem(`Choose fewer than ${exams.length}, or all of them count anyway.`);
      if (new Set(exams.map(e => e.weight)).size > 1) throw new Problem('These exams have different weightages. Give them the same weightage first.');
      const gid = d.groupId ?? (await tx`insert into app.groups ${tx({ course_id: d.courseId, name: d.name, best: d.best })} returning id`)[0].id;
      if (d.groupId) await tx`update app.groups set name = ${d.name}, best = ${d.best} where id = ${gid} and course_id = ${d.courseId}`;
      await tx`update app.exams set group_id = null where group_id = ${gid}`;
      await tx`update app.exams set group_id = ${gid} where id in ${tx(d.examIds)} and course_id = ${d.courseId}`;
    }, { log: `Set "${d.name}": the best ${d.best} of ${d.examIds.length} count` });
    refresh();
  });
}
export async function removeGroup(input: unknown) {
  return run(z.object({ courseId: id, groupId: id }), input, async (d, user) => {
    await change(user, d.courseId, 'own', async tx => {
      await tx`update app.exams set group_id = null where group_id = ${d.groupId} and course_id = ${d.courseId}`;
      await tx`delete from app.groups where id = ${d.groupId} and course_id = ${d.courseId}`;
    }, { log: 'Removed a "best of" rule' });
    refresh();
  });
}

/* ---------- students ---------- */

export async function saveStudent(input: unknown) {
  return run(listed.extend({ courseId: id, studentId: id.nullable() }), input, async (d, user) => {
    await change(user, d.courseId, 'own', async (tx, c) => {
      if (!d.studentId) {
        const r = await addStudents(tx, d.courseId, c, [d]);
        if (!r.added) throw new Problem(`${d.roll} is already in this course. If they were removed, bring them back from the list below.`);
        return;
      }
      if (!isEmail(d.email)) throw new Problem('Enter a valid email address.');
      const twin = c.students.find(s => s.id !== d.studentId && (s.email.toLowerCase() === d.email.toLowerCase() || rollKey(s.roll) === rollKey(d.roll)));
      if (twin) throw new Problem(`${twin.name} (${twin.roll}) already has that roll number or address.`);
      const section = c.sections.find(s => s.name.toUpperCase() === d.section.toUpperCase());
      if (!section) throw new Problem('Choose a section.');
      await tx`update app.students set roll = ${d.roll.toUpperCase()}, roll_key = ${rollKey(d.roll)}, name = ${d.name}, email = ${d.email.toLowerCase()}, section_id = ${section.id} where id = ${d.studentId} and course_id = ${d.courseId}`;
    }, { log: `${d.studentId ? 'Changed' : 'Added'} ${d.name} (${d.roll})` });
    refresh();
  });
}
export async function setStudentActive(input: unknown) {
  return run(z.object({ courseId: id, studentId: id, active: z.boolean() }), input, async (d, user) => {
    await change(user, d.courseId, 'own', async tx => {
      const [s] = await tx`update app.students set active = ${d.active} where id = ${d.studentId} and course_id = ${d.courseId} returning name, roll`;
      if (s) await tx`insert into app.audit (course_id, user_id, action) values (${d.courseId}, ${user.id}, ${`${d.active ? 'Brought back' : 'Removed'} ${s.name} (${s.roll})`})`;
    });
    refresh();
  });
}
export async function uploadStudents(input: unknown) {
  return run(z.object({ courseId: id, students: z.array(listed).min(1).max(2000) }), input, async (d, user) => {
    const out = await change(user, d.courseId, 'own', (tx, c) => addStudents(tx, d.courseId, c, d.students), { log: 'Uploaded a class list' });
    refresh(); return out;
  });
}

/* ---------- the course itself ---------- */

export async function saveDetails(input: unknown) {
  return run(z.object({ courseId: id, name: label('the course name', 120), batch: z.string().trim().max(80), academicYear: z.string().trim().max(20), term: z.string().trim().max(30) }), input, async (d, user) => {
    await change(user, d.courseId, 'own', tx => tx`update app.courses set name = ${d.name}, batch = ${d.batch}, academic_year = ${d.academicYear}, term = ${d.term} where id = ${d.courseId}`, { log: 'Changed the course details' });
    refresh();
  });
}
export async function setClosed(input: unknown) {
  return run(z.object({ courseId: id, closed: z.boolean() }), input, async (d, user) => {
    await change(user, d.courseId, 'own', async tx => {
      if (d.closed && (await tx`select 1 from app.sends where course_id = ${d.courseId} and status in ('sending', 'paused')`).length) throw new Problem('Mails are still going out for this course. Finish or stop them first.');
      await tx`update app.courses set closed_at = ${d.closed ? new Date() : null} where id = ${d.courseId}`;
    }, { evenClosed: true, log: d.closed ? 'Closed the course' : 'Reopened the course' });
    refresh();
  });
}
export async function deleteCourse(input: unknown) {
  return run(z.object({ courseId: id, name: z.string() }), input, async (d, user) => {
    await change(user, d.courseId, 'own', async (tx, c) => {
      if (d.name.trim() !== c.name) throw new Problem('The name does not match, so nothing was deleted.');
      await tx`delete from app.courses where id = ${d.courseId}`;
    }, { evenClosed: true, sameRev: true });
    redirect('/');
  });
}

/* ---------- mails ---------- */

const plan = z.object({ courseId: id, kind: z.enum(['exam', 'standing']), examId: id.nullable(), sectionId: id.nullable(), everyone: z.boolean() });
export async function confirmSend(input: unknown) {
  return run(plan.extend({ requestId: id, fingerprint: z.string().length(64), leaveOut: z.boolean() }), input, (d, user) => startSend(user, d.courseId, d));
}
export async function mailMeCopy(input: unknown) {
  return run(plan.extend({ studentId: id }), input, async (d, user) => {
    const { course, role } = await openCourse(d.courseId);
    if (d.kind === 'standing' && role !== 'professor') throw new Problem('Only a professor can open the cumulative standing.');
    await sendCopy(user, course, d, d.studentId); return user.email;
  });
}
const one = z.object({ courseId: id, sendId: id });
export async function continueSend(input: unknown) { return run(one, input, (d, user) => resumeSend(user, d.courseId, d.sendId)); }
export async function haltSend(input: unknown) { return run(one, input, async (d, user) => { await stopSend(user, d.courseId, d.sendId); refresh(); }); }
