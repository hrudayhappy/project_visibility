'use client';
import { useMemo, useState } from 'react';
import { uploadMarks } from '@/app/actions/course';
import { type Course, plural, studentsIn, totalWeight } from '@/lib/engine';
import { readFile } from '@/lib/readfile';
import { rememberRight } from '@/lib/remember';
import { type Fixes, type Sheet, checkMarks, columnProblems, firstChoices, noFixes, readSheet } from '@/lib/sheet';
import { type Choices, Checks, ColumnSetup, Reading, factsOf } from './import-parts';
import { Dialog, Drop, ErrorText, Field, useAct, useToast } from './ui';

export function UploadDialog({ course, sectionId, where, onClose }: { course: Course; sectionId: string | null; where: string; onClose: () => void }) {
  const { busy, error, setError, act } = useAct(), toast = useToast(), [reading, setReading] = useState(false);
  const [file, setFile] = useState(''), [sheets, setSheets] = useState<Sheet[]>([]), [at, setAt] = useState(0), [step, setStep] = useState<'drop' | 'read' | 'columns' | 'check'>('drop');
  const [choices, setChoices] = useState<Choices>({}), [fix, setFix] = useState<Fixes>(noFixes);
  const sheet = sheets[at], scope = useMemo(() => studentsIn(course, sectionId), [course, sectionId]);
  const problems = sheet ? columnProblems(sheet, choices, course) : [];
  const checked = useMemo(() => (sheet && step === 'check' ? checkMarks(sheet, choices, course, scope, fix) : null), [sheet, step, choices, course, scope, fix]);
  const facts = useMemo(() => (sheet ? factsOf(sheet, sheet.rows.length, []) : []), [sheet]);

  const open = async ([f]: File[]) => {
    setReading(true); setError(null);
    try {
      const read = (await readFile(await f.arrayBuffer())).map(t => readSheet(t.tab, t.rows)), good = read.filter((s): s is Sheet => !('error' in s));
      if (!good.length) throw new Error((read[0] as { error?: string })?.error ?? 'This file is empty.');
      if (!good.some(s => s.markColumns.length)) throw new Error('This sheet has names but no marks in it yet. Fill in the marks, or type them in the grid.');
      const start = Math.max(0, good.findIndex(s => s.markColumns.length));
      setFile(f.name); setSheets(good); setAt(start); setChoices(firstChoices(good[start], course.exams)); setFix(noFixes()); setStep('read');
    } catch (e) { setError((e as Error).message); }
    setReading(false);
  };
  const save = () => act(() => uploadMarks({ courseId: course.id, sectionId, fileName: file, sheet, choices, fix }), d => { rememberRight(checked!, choices, fix, scope); toast(`${plural(d.saved, 'mark')} saved and read back`); onClose(); });
  const after = sheet ? totalWeight({ ...course, exams: [...course.exams, ...sheet.markColumns.filter(c => choices[c.i]?.on && !choices[c.i].examId).map(c => ({ id: `n${c.i}`, name: '', max: 1, weight: choices[c.i].weight ?? 0, groupId: null }))] }) : 0;
  const title = { drop: 'Upload a marks sheet', read: 'Reading your sheet', columns: 'What is each column worth?', check: checked?.open ? `${plural(checked.open, 'thing')} to settle` : 'Everything matches' }[step], place = { drop: 1, read: 1, columns: 2, check: 3 }[step];

  return <Dialog wide={step !== 'drop'} title={title} onClose={onClose} locked={busy}
    sub={<><span>{step === 'drop' ? `For ${where}` : `${file}, ${plural(sheet.rows.length, 'row')}. For ${where}.`}</span><span className="steps" aria-hidden>{[1, 2, 3].map(i => <i key={i} className={i <= place ? 'on' : ''} />)}</span></>}
    footer={step === 'columns' ? <><button className="btn orange" disabled={problems.length > 0} onClick={() => setStep('check')}>Check the marks</button><button className="btn light" onClick={() => { setStep('drop'); setError(null); }}>Choose another file</button>{problems.length > 0 && <span className="soft">{problems[0]}</span>}</>
      : step === 'check' ? <><button className="btn orange" disabled={busy || checked!.open > 0 || !checked!.values.length} onClick={() => void save()}>{busy ? 'Saving' : `Save ${plural(checked!.values.length, 'mark')}`}</button><button className="btn light" disabled={busy} onClick={() => setStep('columns')}>Back</button>{checked!.open > 0 && <span className="soft">Nothing is saved until these are settled.</span>}</> : undefined}>
    {step === 'drop' && <div className="stack"><Drop title="Drop your Excel sheet here" onFiles={open} busy={reading}><p className="soft">The sheet you already use is fine. Marks are matched by roll number, so the order does not matter.</p></Drop><ErrorText>{error}</ErrorText></div>}
    {step === 'read' && <Reading sheet={sheet} name={file} facts={facts} onDone={() => setStep('columns')} />}
    {step === 'columns' && <div className="stack">
      {sheets.filter(s => s.markColumns.length).length > 1 && <Field label="Which sheet of this file?"><select className="input" value={at} onChange={e => { const i = Number(e.target.value); setAt(i); setChoices(firstChoices(sheets[i], course.exams)); setFix(noFixes()); }}>{sheets.map((s, i) => s.markColumns.length > 0 && <option key={i} value={i}>{s.tab} ({plural(s.rows.length, 'row')})</option>)}</select></Field>}
      <ColumnSetup key={at} sheet={sheet} choices={choices} set={(i, x) => setChoices(c => ({ ...c, [i]: { ...c[i], ...x } }))} exams={course.exams} total={after} />
    </div>}
    {step === 'check' && checked && <><Checks checked={checked} sheet={sheet} choices={choices} fix={fix} setFix={setFix} scope={scope} /><ErrorText>{error}</ErrorText></>}
  </Dialog>;
}
