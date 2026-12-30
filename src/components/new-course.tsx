'use client';
import { ArrowRight, Download, Layers, ListChecks, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { addCourse } from '@/app/actions/course';
import { plural, round } from '@/lib/engine';
import { saveSheet } from '@/lib/export';
import { rememberRight } from '@/lib/remember';
import { sampleSheet } from '@/lib/sample-class';
import { type ColumnChoice, type Fixes, checkMarks, columnProblems, draftCourse, firstChoices, noFixes } from '@/lib/sheet';
import { ClassListReview, useClassList } from './class-list';
import { type Choices, Checks, ColumnSetup, Reading, factsOf } from './import-parts';
import { Tour, type Tip } from './tour';
import { Drop, ErrorText, Field, useAct } from './ui';

const TIPS: Tip[] = [
  { at: 'drop', text: 'Drop your Excel sheet here. Names, roll numbers and marks are all read from it.' },
  { at: 'try', text: 'No sheet ready? This one has made-up students, so you can try it safely.' },
];

const nice = (s?: string) => (s && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Of|For|And|In|To|The)\b/g, w => w.toLowerCase()).replace(/\b(I{1,3}|Iv|V)$/i, w => w.toUpperCase()).replace(/^./, c => c.toUpperCase()) : s ?? '');

/** One sheet makes the whole course: its sections, its class list, its components, and the marks that are already in it. */
export function NewCourse({ domain }: { domain: string }) {
  const list = useClassList(domain), { busy, error, act } = useAct(), router = useRouter(), [step, setStep] = useState<'drop' | 'read' | 'review' | 'check' | 'hand'>('drop');
  const [typed, setTyped] = useState<Partial<Record<'name' | 'term' | 'academicYear' | 'batch' | 'sections', string>>>({}), [changed, setChanged] = useState<Record<number, Partial<ColumnChoice>>>({}), [fix, setFix] = useState<Fixes>(noFixes), [saved, setSaved] = useState(false);
  const { merged, students, problems } = list, info = merged?.info ?? {}, f = { name: nice(info.course), term: info.term ?? '', academicYear: info.year ?? '', batch: info.batch ?? '', sections: '', ...typed };
  const facts = useMemo(() => (merged ? factsOf(merged, students.length, [...new Set(students.map(s => s.section).filter(Boolean))].sort()) : []), [merged, students]);
  const choices = useMemo<Choices>(() => { const first = merged ? firstChoices(merged, []) : {}; return Object.fromEntries(Object.entries(first).map(([i, x]) => [i, { ...x, ...changed[Number(i)] }])); }, [merged, changed]);
  const draft = useMemo(() => draftCourse(students), [students]), withMarks = !!merged && merged.markColumns.some(c => choices[c.i]?.on), columns = merged && withMarks ? columnProblems(merged, choices, draft) : [];
  const checked = useMemo(() => (merged && step === 'check' ? checkMarks(merged, choices, draft, draft.students, fix) : null), [merged, step, choices, draft, fix]);
  const total = round(merged?.markColumns.reduce((t, c) => t + (choices[c.i]?.on ? choices[c.i].weight ?? 0 : 0), 0) ?? 0, 4), name = list.files.map(x => x.name).join(', ');
  const box = (k: keyof typeof f, label: string, hint?: string, placeholder?: string) => <Field label={label} hint={hint}><input className="input" value={f[k]} placeholder={placeholder} onChange={e => setTyped({ ...typed, [k]: e.target.value })} /></Field>;

  const add = async (files: File[]) => { const first = !list.files.length, n = await list.add(files); if (n && first) { setChanged({}); setFix(noFixes()); setStep('read'); } };
  const restart = () => { list.setFiles([]); setTyped({}); setChanged({}); setFix(noFixes()); setStep('drop'); };
  const save = () => act(() => addCourse({ name: f.name, term: f.term, academicYear: f.academicYear, batch: f.batch, sections: step === 'hand' ? f.sections.split(/[\s,]+/).filter(Boolean) : [], students, upload: checked ? { fileName: name, sheet: merged, choices, fix } : null }), id => {
    setSaved(true); if (checked) { rememberRight(checked, choices, fix, draft.students); try { sessionStorage.setItem('marks:fresh', JSON.stringify({ id, marks: checked.values.length })); } catch { /* Only the welcome is lost. */ } }
    router.push(`/courses/${id}${students.length ? '' : '/students'}`);
  });
  const no = !f.name.trim() ? 'Give the course a name.' : problems.length ? 'Fix the class list first.' : columns[0];
  const steps = <span className="steps" aria-hidden>{[1, 2, 3].map(i => <i key={i} className={i <= { drop: 1, read: 1, review: 2, hand: 2, check: 3 }[step] ? 'on' : ''} />)}</span>;

  if (step === 'drop') return <div className="new-course">
    <div className="top"><div><h1>Add a course</h1><p className="soft">Drop in the sheet you already keep. The course sets itself up.</p>{steps}</div></div>
    <div className="desk"><div data-tour="drop" style={{ display: 'grid' }}><Drop big title="Drop your marks sheet here" multiple onFiles={f => void add(f)} busy={list.busy}><p>The institute’s results sheet, filled or blank. One file for all sections, or one for each.</p></Drop></div>
      <div className="card stack loose"><h2>What it reads by itself</h2><ul className="reads"><li><Layers size={22} /><span><b>Course, term and sections</b>from the lines above the table</span></li><li><Users size={22} /><span><b>Every student</b>with their IIML email, worked out from the roll number</span></li><li><ListChecks size={22} /><span><b>Every mark</b>checked for gaps and typing slips before it is saved</span></li></ul>
        <div className="stack tight foot"><p className="soft">Want to see it first?</p><button className="btn light" data-tour="try" onClick={() => void saveSheet(sampleSheet())}><Download size={18} />Download a sample sheet</button><p className="soft small">Made-up students. Drop it in and look around.</p></div></div></div>
    <ErrorText>{list.error}</ErrorText><p style={{ marginTop: 18 }}><button className="link" onClick={() => setStep('hand')}>No sheet at hand? Set the course up without one</button></p>
    <Tour id="new" tips={TIPS} />
  </div>;
  if (step === 'hand') return <div className="new-course slim"><div className="top"><div><h1>Add a course</h1><p className="soft">You add the students next.</p></div></div>
    <div className="card stack loose">{box('name', 'Course name', undefined, 'Quantitative Analysis for Management-I')}<div className="grid two">{box('term', 'Term', undefined, 'Term I')}{box('academicYear', 'Academic year', undefined, '2026-27')}</div>{box('batch', 'Batch', 'It goes on the results sheet', 'PGP42')}{box('sections', 'Sections', 'Separate them with commas', 'D, E')}<ErrorText>{error}</ErrorText>
      <div className="row"><button className="btn orange" disabled={!f.name.trim() || !f.sections.trim() || busy} onClick={() => void save()}>{busy ? 'Adding the course' : 'Add course'}</button><button className="btn light" disabled={busy} onClick={restart}>Back</button></div></div></div>;
  if (step === 'read' && merged) return <div className="new-course"><div className="top"><div><h1>Reading your sheet</h1><p className="soft">{name}</p>{steps}</div></div><div className="card"><Reading sheet={merged} name={name} facts={facts} onDone={() => setStep('review')} /></div></div>;
  if (!merged) return null;

  return <div className="new-course"><div className="top"><div><h1>{step === 'review' ? 'Is this right?' : checked!.open ? `${plural(checked!.open, 'thing')} to settle` : 'Every mark checks out'}</h1><p className="soft">{step === 'review' ? 'This is what your sheet says. Change anything that is not right.' : checked!.open ? 'Better now than after the emails have gone out.' : `${plural(checked!.values.length, 'mark')} for ${plural(students.length, 'student')}, ready to go in.`}</p>{steps}</div></div>
    {step === 'review' ? <div className="review">
      <section className="card stack"><h2>Course</h2>{box('name', 'Course name')}<div className="grid two">{box('term', 'Term')}{box('academicYear', 'Academic year')}</div>{box('batch', 'Batch')}
        <h2 style={{ marginTop: 10 }}>{plural(students.length, 'student')}</h2><ClassListReview list={list} /></section>
      <section className="card stack"><div><h2>{merged.markColumns.length ? 'Components' : 'No marks yet'}</h2><p className="soft">{merged.markColumns.length ? 'Out of how much is each one, and how much of the final 100 does it carry?' : 'The class list goes in now. Upload the marks whenever they are ready.'}</p></div>
        {merged.markColumns.length > 0 && <ColumnSetup sheet={merged} choices={choices} set={(i, x) => setChanged(c => ({ ...c, [i]: { ...c[i], ...x } }))} exams={[]} total={total} />}</section>
    </div> : <section className="card stack"><Checks checked={checked!} sheet={merged} choices={choices} fix={fix} setFix={setFix} scope={draft.students} /></section>}
    <ErrorText>{list.error ?? error}</ErrorText>
    <div className="dock">{step === 'review'
      ? <><button className="btn orange" disabled={!!no || !students.length || busy || saved} onClick={() => (withMarks ? setStep('check') : void save())}>{withMarks ? <>Check the marks<ArrowRight size={18} /></> : busy || saved ? 'Adding the course' : `Add course with ${plural(students.length, 'student')}`}</button><button className="btn light" disabled={busy} onClick={restart}>Start over</button>
        {no && <span className="soft">{no}</span>}<label className="link push" style={{ cursor: 'pointer' }}>Add another section’s file<input type="file" className="sr" multiple accept=".xlsx,.xls,.xlsm,.csv,.ods" onChange={e => { const x = [...(e.target.files ?? [])]; e.target.value = ''; void add(x); }} /></label></>
      : <><button className="btn orange" disabled={busy || saved || checked!.open > 0 || !checked!.values.length} onClick={() => void save()}>{busy || saved ? 'Setting up your course' : `Add course with ${plural(checked!.values.length, 'mark')}`}</button><button className="btn light" disabled={busy || saved} onClick={() => setStep('review')}>Back</button>{checked!.open > 0 && <span className="soft">Nothing is saved until these are settled.</span>}</>}</div>
  </div>;
}
