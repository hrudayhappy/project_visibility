'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { addCourse } from '@/app/actions/course';
import { plural } from '@/lib/engine';
import { ClassListReview, useClassList } from './class-list';
import { Drop, ErrorText, Field, useAct } from './ui';

const nice = (s?: string) => (s && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Of|For|And|In|To|The)\b/g, w => w.toLowerCase()).replace(/\b(I{1,3}|Iv|V)$/i, w => w.toUpperCase()).replace(/^./, c => c.toUpperCase()) : s ?? '');

export function NewCourse({ domain }: { domain: string }) {
  const list = useClassList(domain), { busy, error, act } = useAct(), router = useRouter(), [typed, setTyped] = useState<Partial<Record<'name' | 'term' | 'academicYear' | 'batch' | 'sections', string>>>({}), [byHand, setByHand] = useState(false);
  const info = list.files[0]?.sheet.info ?? {}, f = { name: nice(info.course), term: info.term ?? '', academicYear: info.year ?? '', batch: info.batch ?? '', sections: '', ...typed };
  const hasMarks = list.files.some(x => x.sheet.markColumns.length > 0), box = (k: keyof typeof f, label: string, hint?: string, placeholder?: string) => <Field label={label} hint={hint}><input className="input" value={f[k]} placeholder={placeholder} onChange={e => setTyped({ ...typed, [k]: e.target.value })} /></Field>;
  const save = () => act(() => addCourse({ name: f.name, term: f.term, academicYear: f.academicYear, batch: f.batch, sections: f.sections.split(/[\s,]+/).filter(Boolean), students: list.students }), id => router.push(`/courses/${id}${list.students.length ? '' : '/students'}`));
  const ready = f.name.trim() && !list.problems.length && (list.files.length ? list.students.length > 0 : f.sections.trim());
  return <div style={{ maxWidth: 820 }}>
    <div className="top"><div><h1>Add a course</h1><p className="soft">{list.files.length ? 'This is what the sheet says. Change anything that is not right.' : 'Start with the class sheet you were given, blank or filled.'}</p></div></div>
    {!list.files.length && !byHand ? <div className="stack"><Drop title="Drop the class sheet here" multiple onFiles={list.add} busy={list.busy}><p className="soft">One file for all sections, or one file for each. Sections, names and roll numbers are read from it, and each student’s IIML address is worked out from the roll number.</p></Drop><ErrorText>{list.error}</ErrorText><p><button className="link" onClick={() => setByHand(true)}>No sheet at hand? Set the course up without one</button></p></div>
      : <div className="card stack loose">
        {box('name', 'Course name', undefined, 'Quantitative Analysis for Management I')}
        <div className="grid two">{box('term', 'Term', undefined, 'Term I')}{box('academicYear', 'Academic year', undefined, '2026-27')}</div>{box('batch', 'Batch', 'Helps you find the course again in later years', 'PGP42')}
        {list.files.length ? <ClassListReview list={list} /> : box('sections', 'Sections', 'Separate them with commas. You add the students next.', 'D, E')}
        {hasMarks && <p className="soft">This sheet has marks in it too. Once the course is there, press “Upload spreadsheet” and drop in the same file to bring them in.</p>}
        <ErrorText>{list.error ?? error}</ErrorText>
        <div className="row"><button className="btn orange" disabled={!ready || busy} onClick={() => void save()}>{busy ? 'Adding the course' : list.students.length ? `Add course with ${plural(list.students.length, 'student')}` : 'Add course'}</button><button className="btn light" disabled={busy} onClick={() => { list.setFiles([]); setByHand(false); setTyped({}); }}>Start over</button>
          {list.files.length > 0 && <label className="link push" style={{ cursor: 'pointer' }}>Add another section’s file<input type="file" className="sr" multiple accept=".xlsx,.xls,.xlsm,.csv,.ods" onChange={e => { const x = [...(e.target.files ?? [])]; e.target.value = ''; void list.add(x); }} /></label>}</div>
      </div>}
  </div>;
}
