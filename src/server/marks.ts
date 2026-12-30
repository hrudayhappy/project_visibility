import 'server-only';
import { type Course, type Mark, codeOf, emailFor, isEmail, isNum, markOf, parseMark, plural, rollKey, studentsIn } from '@/lib/engine';
import { type ColumnChoice, type Fixes, type ListedStudent, type Sheet, checkMarks, columnProblems, draftCourse } from '@/lib/sheet';
import type { User } from './auth';
import { change } from './courses';
import { db, type Tx } from './db';
import { env } from './env';
import { Problem } from './problem';

export interface CellChange { examId: string; studentId: string; from: string; to: string }

/** Writes marks, then reads them back inside the same transaction. Any difference undoes everything. */
async function store(tx: Tx, courseId: string, userId: string, marks: { examId: string; studentId: string; mark: Mark | null }[]) {
  const set = marks.filter(m => m.mark != null), clear = marks.filter(m => m.mark == null);
  for (const m of clear) await tx`delete from app.marks where exam_id = ${m.examId} and student_id = ${m.studentId} and course_id = ${courseId}`;
  if (set.length) {
    const rows = set.map(m => ({ exam_id: m.examId, student_id: m.studentId, course_id: courseId, status: m.mark === 'AB' ? 'absent' : m.mark === 'EX' ? 'excused' : 'mark', value: isNum(m.mark) ? m.mark : null, updated_by: userId }));
    await tx`insert into app.marks ${tx(rows)} on conflict (exam_id, student_id) do update set status = excluded.status, value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`;
  }
  const exams = [...new Set(marks.map(m => m.examId))];
  const back = new Map((await tx`select exam_id, student_id, status, value from app.marks where course_id = ${courseId} and exam_id in ${tx(exams)}`)
    .map(r => [`${r.exam_id}:${r.student_id}`, r.status === 'mark' ? String(r.value) : r.status === 'absent' ? 'AB' : 'EX']));
  for (const m of marks) if ((back.get(`${m.examId}:${m.studentId}`) ?? '') !== codeOf(m.mark)) throw new Error(`Read-back differed for ${m.examId}:${m.studentId}`);
}

/** Saves typed cells. A cell someone else has changed in the meantime is left alone and reported. */
export async function saveCells(user: User, courseId: string, changes: CellChange[], source = 'typed') {
  return change(user, courseId, 'marks', async (tx, c) => {
    const good: { examId: string; studentId: string; mark: Mark | null }[] = [], refused: { examId: string; studentId: string; now: string; why: string }[] = [];
    const known = new Set(c.students.map(s => s.id)), seen = new Set<string>();
    for (const x of changes) {
      const exam = c.exams.find(e => e.id === x.examId), key = `${x.examId}:${x.studentId}`;
      if (!exam || !known.has(x.studentId) || seen.has(key)) throw new Problem('This page is out of date. Reload it and try again.');
      seen.add(key);
      const now = codeOf(markOf(c, x.examId, x.studentId)), m = parseMark(x.to, exam.max);
      if (m.error) refused.push({ ...x, now, why: m.error });
      else if (now !== x.from && now !== codeOf(m.mark)) refused.push({ ...x, now, why: 'Someone else changed this mark while you were typing' });
      else good.push({ examId: x.examId, studentId: x.studentId, mark: m.mark });
    }
    if (good.length) await store(tx, courseId, user.id, good);
    return { saved: good.length, refused };
  }, { source });
}

export interface ImportInput { sectionId: string | null; fileName: string; sheet: Sheet; choices: Record<number, ColumnChoice>; fix: Fixes }

/** Runs every check of the upload again, against the class list `c`. Saves the whole sheet, or nothing. `idOf` turns a student of `c` into the stored one. */
async function bringIn(tx: Tx, user: User, courseId: string, c: Course, input: ImportInput, idOf = (id: string) => id) {
  const { sheet, choices } = input, scope = studentsIn(c, input.sectionId);
  if (!scope.length) throw new Problem('There are no students in this section yet.');
  const problems = columnProblems(sheet, choices, c);
  if (problems.length) throw new Problem(problems[0]);
  const checked = checkMarks(sheet, choices, c, scope, input.fix);
  if (checked.open) throw new Problem(`${plural(checked.open, 'point')} in this sheet still ${checked.open > 1 ? 'need' : 'needs'} your answer. Nothing was saved.`);
  if (!checked.values.length) throw new Problem('There are no marks to bring in from this sheet.');
  const ids: Record<number, string> = {};
  let position = c.exams.length;
  for (const col of sheet.markColumns) {
    const x = choices[col.i];
    if (!x?.on) continue;
    ids[col.i] = x.examId ?? (await tx`insert into app.exams ${tx({ course_id: courseId, name: x.name.trim(), max: x.max!, weight: x.weight!, position: position++ })} returning id`)[0].id;
  }
  await store(tx, courseId, user.id, checked.values.map(v => ({ examId: ids[v.column], studentId: idOf(v.studentId), mark: v.mark })));
  return { saved: checked.values.length, students: checked.matched, exams: Object.keys(ids).length };
}
export async function importMarks(user: User, courseId: string, input: ImportInput) {
  return change(user, courseId, 'marks', (tx, c) => bringIn(tx, user, courseId, c, input), { source: `upload of ${input.fileName.slice(0, 120)}`, log: `Uploaded marks from ${input.fileName.slice(0, 120)}` });
}

/** Adds students, and any section they name that does not exist yet. Existing students are left alone. */
export async function addStudents(tx: Tx, courseId: string, existing: Course | null, list: ListedStudent[]) {
  const sections = new Map((existing?.sections ?? []).map(s => [s.name.toUpperCase(), s.id]));
  for (const name of [...new Set(list.map(s => s.section.trim().toUpperCase()))]) {
    if (!name) throw new Problem('Every student needs a section.');
    if (!sections.has(name)) sections.set(name, (await tx`insert into app.sections ${tx({ course_id: courseId, name })} returning id`)[0].id);
  }
  const have = new Set((await tx`select roll_key from app.students where course_id = ${courseId}`).map(r => r.roll_key)), mails = new Set((existing?.students ?? []).map(s => s.email.toLowerCase()));
  const rows = list.filter(s => !have.has(rollKey(s.roll))).map((s, i) => {
    const email = (s.email || emailFor(s.roll, env.emailDomain)).trim().toLowerCase();
    if (!rollKey(s.roll) || !s.name.trim()) throw new Problem('Every student needs a name and a roll number.');
    if (!isEmail(email)) throw new Problem(`${s.name} does not have a valid email address (${email}).`);
    if (mails.has(email)) throw new Problem(`${s.name} (${s.roll}) would share the address ${email} with another student. Give one of them the right address.`);
    mails.add(email);
    return { course_id: courseId, section_id: sections.get(s.section.trim().toUpperCase())!, roll: s.roll.trim().toUpperCase(), roll_key: rollKey(s.roll), name: s.name.trim(), email, position: i };
  });
  if (rows.length) await tx`insert into app.students ${tx(rows)}`;
  return { added: rows.length, already: list.length - rows.length };
}

export interface NewCourse { name: string; batch: string; academicYear: string; term: string; students: ListedStudent[]; sections: string[]; /** The marks that came in the same sheet as the class list. */ upload?: Omit<ImportInput, 'sectionId'> | null }
export async function createCourse(user: User, input: NewCourse): Promise<string> {
  if (user.role !== 'professor') throw new Problem('Only professors can add a course.');
  return await db().begin(async tx => {
    const [{ id }] = await tx`insert into app.courses ${tx({ name: input.name, batch: input.batch, academic_year: input.academicYear, term: input.term, created_by: user.id })} returning id`;
    await tx`insert into app.course_members ${tx({ course_id: id, user_id: user.id, role: 'professor' })}`;
    for (const name of new Set(input.sections.map(s => s.trim().toUpperCase()).filter(Boolean))) await tx`insert into app.sections ${tx({ course_id: id, name })}`;
    const c = (await tx`select id, name from app.sections where course_id = ${id}`).map(s => ({ id: s.id, name: s.name }));
    await addStudents(tx, id, { sections: c, students: [] } as unknown as Course, input.students);
    await tx`insert into app.audit (course_id, user_id, action) values (${id}, ${user.id}, 'Added the course')`;
    if (input.upload) {
      const file = input.upload.fileName.slice(0, 120), stored = new Map((await tx`select id, roll_key from app.students where course_id = ${id}`).map(s => [s.roll_key as string, s.id as string]));
      await tx`select set_config('app.user', ${user.id}, true), set_config('app.source', ${`upload of ${file}`}, true)`;
      await bringIn(tx, user, id, draftCourse(input.students), { ...input.upload, sectionId: null }, key => stored.get(key)!);
      await tx`insert into app.audit (course_id, user_id, action) values (${id}, ${user.id}, ${`Uploaded marks from ${file}`})`;
    }
    return id as string;
  }) as string;
}
