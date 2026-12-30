'use client';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { emailFor, plural } from '@/lib/engine';
import { readFile } from '@/lib/readfile';
import { type Sheet, classList, mergeSheets, readSheet } from '@/lib/sheet';
import { Field } from './ui';

export interface ListFile { name: string; sheet: Sheet; section: string }

/** Reads class sheets. A sheet with no section column asks which section it is, and guesses from its name. */
export function useClassList(domain: string) {
  const [files, setFiles] = useState<ListFile[]>([]), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const add = async (list: File[]) => {
    setBusy(true); setError(null);
    const out: ListFile[] = [], bad: string[] = [];
    for (const f of list) {
      try {
        const read = (await readFile(await f.arrayBuffer())).map(t => readSheet(t.tab, t.rows)), good = read.filter((s): s is Sheet => !('error' in s));
        if (!good.length) throw new Error((read[0] as { error?: string })?.error ?? 'This file is empty.');
        for (const sheet of good) {
          const own = sheet.rows.some(r => r.section), only = sheet.info.sections?.trim(), guess = [only, sheet.tab, f.name.replace(/\.\w+$/, '')].map(s => s?.match(/^(?:.*\bsec(?:tion)?\W*)?([A-Z]\d?)$/i)?.[1]).find(Boolean);
          out.push({ name: good.length > 1 ? `${f.name}, ${sheet.tab}` : f.name, sheet, section: own ? '' : (guess ?? '').toUpperCase() });
        }
      } catch (e) { bad.push(`${f.name}: ${(e as Error).message}`); }
    }
    setFiles(x => [...x, ...out]); if (bad.length) setError(bad.join(' ')); setBusy(false); return out.length;
  };
  const merged = useMemo(() => (files.length ? mergeSheets(files) : null), [files]);
  const list = useMemo(() => classList(merged ? [merged] : [], r => emailFor(r, domain), () => ''), [merged, domain]);
  return { files, setFiles, add, busy, error, merged, ...list };
}

export function ClassListReview({ list }: { list: ReturnType<typeof useClassList> }) {
  const { files, setFiles, students, problems } = list, sections = [...new Set(students.map(s => s.section).filter(Boolean))].sort();
  return <div className="stack">
    {files.map((f, i) => !f.sheet.rows.some(r => r.section) && <Field key={i} label={`Which section is ${f.name}?`} hint="This sheet has no section column."><input className="input" style={{ maxWidth: 160 }} value={f.section} maxLength={20} placeholder="A" onChange={e => setFiles(x => x.map((y, j) => (i === j ? { ...y, section: e.target.value.toUpperCase() } : y)))} /></Field>)}
    {sections.map(s => <p key={s} className="row tight"><CheckCircle2 size={20} /><span><b className="strong">Section {s}</b>, {plural(students.filter(x => x.section === s).length, 'student')}</span></p>)}
    {problems.length > 0 && <div className="issue open"><p><AlertCircle size={20} /><span className="strong">{plural(problems.length, 'row')} to fix in the sheet, then drop it in again</span></p><ul className="stack tight" style={{ paddingLeft: 30 }}>{problems.slice(0, 12).map(p => <li key={p}>{p}</li>)}{problems.length > 12 && <li className="soft">and {problems.length - 12} more</li>}</ul></div>}
    {students.length > 0 && <details><summary className="strong">Look through the {plural(students.length, 'name')}</summary><div className="table-wrap" style={{ maxHeight: 360, overflow: 'auto', marginTop: 10 }}><table className="plain"><thead><tr><th>Roll no.</th><th>Name</th><th>Section</th><th>Email, worked out from the roll number</th></tr></thead><tbody>{students.map(s => <tr key={s.roll}><td className="num">{s.roll}</td><td>{s.name}</td><td>{s.section}</td><td>{s.email}</td></tr>)}</tbody></table></div></details>}
  </div>;
}
