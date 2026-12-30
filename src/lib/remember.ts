// Marks the professor has said are right, so that the same question is not asked again on this computer.
import { rollKey } from './engine';
import type { Checked, ColumnChoice, Fixes } from './sheet';

const KEY = 'marks:right', id = (roll: string, exam: string, mark: number) => `${rollKey(roll)}|${exam.toLowerCase()}|${mark}`;
const load = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]; } catch { return []; } };
export const isRight = () => { const all = new Set(load()); return (roll: string, exam: string, mark: number) => all.has(id(roll, exam, mark)); };
export function sayRight(marks: { roll: string; exam: string; mark: number }[]) { try { localStorage.setItem(KEY, JSON.stringify([...new Set([...load(), ...marks.map(m => id(m.roll, m.exam, m.mark))])].slice(-2000))); } catch { /* It only asks once more. */ } }
/** Takes over what was confirmed while a sheet was checked. */
export function rememberRight(checked: Checked, choices: Record<number, ColumnChoice>, fix: Fixes, students: { id: string; roll: string }[]) {
  const roll = new Map(students.map(s => [s.id, s.roll])), sure = new Set(checked.issues.filter(i => fix.ok[i.key] && i.key.startsWith('odd:')).map(i => i.key));
  sayRight(checked.values.flatMap(v => (typeof v.mark === 'number' && [...sure].some(k => k === `odd:${v.column}:${v.studentId}:${v.mark}` || k.split(':').length === 3 && k.startsWith(`odd:${v.column}:`)) ? [{ roll: roll.get(v.studentId)!, exam: choices[v.column].name, mark: v.mark }] : [])));
}
