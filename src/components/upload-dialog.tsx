'use client';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { uploadMarks } from '@/app/actions/course';
import { type Course, fmt, plural, studentsIn, totalWeight } from '@/lib/engine';
import { readFile } from '@/lib/readfile';
import { type ColumnChoice, type Fixes, type Issue, type Sheet, checkMarks, columnProblems, firstChoices, noFixes, readSheet } from '@/lib/sheet';
import { Dialog, Drop, ErrorText, Field, useAct, useToast } from './ui';

const num = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? null : Number(s));

export function UploadDialog({ course, sectionId, where, onClose }: { course: Course; sectionId: string | null; where: string; onClose: () => void }) {
  const { busy, error, setError, act } = useAct(), toast = useToast(), [reading, setReading] = useState(false);
  const [file, setFile] = useState(''), [sheets, setSheets] = useState<Sheet[]>([]), [at, setAt] = useState(0), [step, setStep] = useState<1 | 2 | 3>(1);
  const [choices, setChoices] = useState<Record<number, ColumnChoice>>({}), [fix, setFix] = useState<Fixes>(noFixes);
  const sheet = sheets[at], scope = useMemo(() => studentsIn(course, sectionId), [course, sectionId]);
  const problems = sheet ? columnProblems(sheet, choices, course) : [];
  const checked = useMemo(() => (sheet && step === 3 ? checkMarks(sheet, choices, course, scope, fix) : null), [sheet, step, choices, course, scope, fix]);

  const open = async ([f]: File[]) => {
    setReading(true); setError(null);
    try {
      const read = (await readFile(await f.arrayBuffer())).map(t => readSheet(t.tab, t.rows)), good = read.filter((s): s is Sheet => !('error' in s));
      if (!good.length) throw new Error((read[0] as { error?: string })?.error ?? 'This file is empty.');
      if (!good.some(s => s.markColumns.length)) throw new Error('This sheet has names but no marks in it yet. Fill in the marks, or type them in the grid.');
      const start = Math.max(0, good.findIndex(s => s.markColumns.length));
      setFile(f.name); setSheets(good); setAt(start); setChoices(firstChoices(good[start], course.exams)); setFix(noFixes()); setStep(2);
    } catch (e) { setError((e as Error).message); }
    setReading(false);
  };
  const save = () => act(() => uploadMarks({ courseId: course.id, sectionId, fileName: file, sheet, choices, fix }), d => { toast(`${plural(d.saved, 'mark')} saved and read back`); onClose(); });
  const set = (i: number, x: Partial<ColumnChoice>) => setChoices(c => ({ ...c, [i]: { ...c[i], ...x } }));
  const after = sheet ? totalWeight({ ...course, exams: [...course.exams, ...sheet.markColumns.filter(c => choices[c.i]?.on && !choices[c.i].examId).map(c => ({ id: `n${c.i}`, name: '', max: 1, weight: choices[c.i].weight ?? 0, groupId: null }))] }) : 0;
  const ignored = sheet?.columns.filter(c => (c.kind === 'other' && c.name)).map(c => c.name) ?? [], openIssues = checked?.issues.filter(i => !i.done) ?? [], doneIssues = checked?.issues.filter(i => i.done) ?? [];

  return <Dialog wide={step > 1} title={step === 1 ? 'Upload a marks sheet' : step === 2 ? 'What is in each column?' : checked!.open ? `${plural(checked!.open, 'thing')} to settle` : 'Everything matches'} onClose={onClose} locked={busy}
    sub={<><span>{step === 1 ? `For ${where}` : step === 2 ? `${file}, ${plural(sheet.rows.length, 'row')}. For ${where}.` : `${file}. For ${where}.`}</span><span className="steps" aria-hidden>{[1, 2, 3].map(i => <i key={i} className={i <= step ? 'on' : ''} />)}</span></>}
    footer={step === 1 ? undefined : step === 2 ? <><button className="btn" disabled={problems.length > 0} onClick={() => setStep(3)}>Check the marks</button><button className="btn light" onClick={() => { setStep(1); setError(null); }}>Choose another file</button>{problems.length > 0 && <span className="soft">{problems[0]}</span>}</>
      : <><button className="btn orange" disabled={busy || checked!.open > 0 || !checked!.values.length} onClick={() => void save()}>{busy ? 'Saving' : `Save ${plural(checked!.values.length, 'mark')}`}</button><button className="btn light" disabled={busy} onClick={() => setStep(2)}>Back</button>{checked!.open > 0 && <span className="soft">Nothing is saved until these are settled.</span>}</>}>
    {step === 1 && <div className="stack"><Drop title="Drop your Excel sheet here" onFiles={open} busy={reading}><p className="soft">The sheet you already use is fine. Titles above the table are skipped, and marks are matched by roll number, so the order does not matter.</p></Drop><ErrorText>{error}</ErrorText></div>}

    {step === 2 && <div className="stack">
      {sheets.filter(s => s.markColumns.length).length > 1 && <Field label="Which sheet of this file?"><select className="input" value={at} onChange={e => { const i = Number(e.target.value); setAt(i); setChoices(firstChoices(sheets[i], course.exams)); setFix(noFixes()); }}>{sheets.map((s, i) => s.markColumns.length > 0 && <option key={i} value={i}>{s.tab} ({plural(s.rows.length, 'row')})</option>)}</select></Field>}
      <div className="columns">{sheet.markColumns.map(c => { const x = choices[c.i], exam = course.exams.find(e => e.id === x.examId), sample = sheet.rows.slice(0, 3).map(r => r.cells[c.i] || 'empty').join(', ');
        return <div key={c.i} className={`column${x.on ? '' : ' off'}`}>
          <label className="check"><input type="checkbox" checked={x.on} onChange={e => set(c.i, { on: e.target.checked })} /><span><b className="strong">{c.name || `Column ${c.i + 1}`}</b><span className="soft small" style={{ display: 'block' }}>{sample}</span></span></label>
          {x.on ? <><Field label="Goes into"><div className="stack tight">{course.exams.length > 0 && <select className="input sm" value={x.examId ?? ''} onChange={e => { const ex = course.exams.find(y => y.id === e.target.value); set(c.i, ex ? { examId: ex.id, name: ex.name, max: ex.max, weight: ex.weight } : { examId: null, max: null, weight: null }); }}><option value="">A new exam</option>{course.exams.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select>}{!exam && <input className="input sm" aria-label={`Name for ${c.name}`} value={x.name} maxLength={80} onChange={e => set(c.i, { name: e.target.value })} />}</div></Field>
            <Field label="Maximum marks">{exam ? <span style={{ minHeight: 38, display: 'grid', alignItems: 'center' }}>{fmt(exam.max)}</span> : <NumberBox value={x.max} onValue={max => set(c.i, { max })} placeholder={c.hint ? `Sheet says ${c.hint}` : ''} />}</Field>
            <Field label="Weightage">{exam ? <span style={{ minHeight: 38, display: 'grid', alignItems: 'center' }}>{fmt(exam.weight)}</span> : <NumberBox value={x.weight} onValue={weight => set(c.i, { weight })} placeholder="Out of 100" />}</Field></> : <span className="soft" style={{ gridColumn: 'span 3' }}>Not brought in</span>}
        </div>; })}</div>
      <p className={after > 100 ? 'error' : 'soft'}>All exams together: {fmt(after)} of 100.{after > 100 && ' If only the best of some of them count, set that with “Best of” after this.'}{ignored.length > 0 && <span className="soft"> Not marks, so left out: {ignored.join(', ')}.</span>}</p>
    </div>}

    {step === 3 && checked && <div className="stack">
      <p className="row tight"><CheckCircle2 size={20} />{plural(checked.matched, 'student')} matched by roll number{checked.elsewhere > 0 && `. ${plural(checked.elsewhere, 'row')} from other sections left out`}.</p>
      {checked.totalNote && <p className="soft">{checked.totalNote}</p>}
      {openIssues.map(i => <IssueBox key={i.key} issue={i} fix={fix} setFix={setFix} scope={scope} />)}
      {openIssues.filter(i => i.kind === 'value' && i.blank).length > 1 && <div className="row"><button className="btn light sm" onClick={() => setFix(f => ({ ...f, value: { ...f.value, ...Object.fromEntries(openIssues.flatMap(i => (i.kind === 'value' && i.blank ? [[i.cell, 'AB']] : []))) } }))}>All empty cells: absent</button><button className="btn light sm" onClick={() => setFix(f => ({ ...f, value: { ...f.value, ...Object.fromEntries(openIssues.flatMap(i => (i.kind === 'value' && i.blank ? [[i.cell, '']] : []))) } }))}>All empty cells: leave empty for now</button></div>}
      {doneIssues.length > 0 && <><h3>Settled</h3>{doneIssues.map(i => <IssueBox key={i.key} issue={i} fix={fix} setFix={setFix} scope={scope} />)}</>}
      {checked.values.length > 0 && <details><summary className="strong">Look through all {plural(checked.values.length, 'mark')}</summary><div style={{ marginTop: 12 }}><table className="plain"><thead><tr><th>Student</th>{sheet.markColumns.filter(c => choices[c.i].on).map(c => <th key={c.i} className="r">{choices[c.i].name}</th>)}</tr></thead><tbody>{scope.map(s => <tr key={s.id}><td>{s.name} <span className="soft small">{s.roll}</span></td>{sheet.markColumns.filter(c => choices[c.i].on).map(c => <td key={c.i} className="r">{checked.values.find(v => v.studentId === s.id && v.column === c.i)?.mark ?? ''}</td>)}</tr>)}</tbody></table></div></details>}
      <ErrorText>{error}</ErrorText>
    </div>}
  </Dialog>;
}

function NumberBox({ value, onValue, placeholder }: { value: number | null; onValue: (n: number | null) => void; placeholder: string }) {
  const [t, setT] = useState(value == null ? '' : String(value));
  return <input className="input sm" inputMode="decimal" value={t} placeholder={placeholder} aria-invalid={t !== '' && num(t) == null} onChange={e => { setT(e.target.value); onValue(num(e.target.value)); }} />;
}

function IssueBox({ issue: i, fix, setFix, scope }: { issue: Issue; fix: Fixes; setFix: React.Dispatch<React.SetStateAction<Fixes>>; scope: { id: string; name: string; roll: string }[] }) {
  const ok = (key: string, on: boolean) => setFix(f => { const o = { ...f.ok }; if (on) o[key] = true; else delete o[key]; return { ...f, ok: o }; });
  const value = (cell: string, v: string) => setFix(f => ({ ...f, value: { ...f.value, [cell]: v } })), [draft, setDraft] = useState<Record<string, string>>({});
  const box = (cell: string, label: string, now: string) => <form key={cell} className="row tight nowrap" onSubmit={e => { e.preventDefault(); value(cell, (draft[cell] ?? now).trim()); }}><label className="row tight nowrap"><span>{label}</span><input className="input sm" style={{ width: 96 }} value={draft[cell] ?? now} onChange={e => setDraft(d => ({ ...d, [cell]: e.target.value }))} /></label><button className="btn light sm">Use</button></form>;
  return <div className={`issue ${i.done ? 'done' : 'open'}`}>
    <p>{i.done ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}<span>{i.text}{i.kind === 'value' && i.done && ` Using ${i.now === '' ? 'nothing for now' : i.now}.`}{i.kind === 'value' && i.again && <span className="error"> {i.again}</span>}</span></p>
    {i.kind === 'replace' && <details style={{ paddingLeft: 30 }}><summary>See what changes</summary><ul className="stack tight" style={{ marginTop: 8 }}>{i.changes.map(c => <li key={c.label + c.exam}>{c.label}, {c.exam}: {c.from} becomes <b>{c.to}</b></li>)}</ul></details>}
    <div className="acts">
      {i.kind === 'row' && <select className="input sm" style={{ width: 'auto', maxWidth: '100%' }} aria-label="Whose row is this?" value={i.assign ?? ''} onChange={e => setFix(f => ({ ...f, assign: { ...f.assign, [i.line]: e.target.value } }))}><option value="">Whose row is this?</option><option value="skip">Leave this row out</option>{scope.map(s => <option key={s.id} value={s.id}>{s.name} ({s.roll})</option>)}</select>}
      {i.kind === 'twice' && i.rows.map(r => <button key={r.line} className={`btn sm${i.pick === r.line ? '' : ' light'}`} onClick={() => setFix(f => ({ ...f, pick: { ...f.pick, [i.studentId]: r.line } }))}>Row {r.line}: {r.marks}</button>)}
      {(i.kind === 'confirm' || i.kind === 'replace' || i.kind === 'total') && (i.done ? <button className="link small" onClick={() => ok(i.key, false)}>Undo</button> : <button className="btn light sm" onClick={() => ok(i.key, true)}>{i.yes}</button>)}
      {i.kind === 'total' && !i.done && i.cells.map(c => box(c.cell, c.name, c.now))}
      {i.kind === 'value' && <>{box(i.cell, 'Mark', i.now)}{!i.done && <button className="btn light sm" onClick={() => value(i.cell, 'AB')}>Absent</button>}{!i.done && i.blank && <button className="btn light sm" onClick={() => value(i.cell, '')}>Leave empty for now</button>}</>}
      {i.kind === 'missing' && <div className="stack tight" style={{ flex: 1 }}><div className="row tight"><button className="btn light sm" onClick={() => setFix(f => ({ ...f, missing: Object.fromEntries(i.students.map(s => [s.id, 'AB'])) }))}>All absent</button><button className="btn light sm" onClick={() => setFix(f => ({ ...f, missing: Object.fromEntries(i.students.map(s => [s.id, 'leave'])) }))}>Leave all empty for now</button></div>
        <ul className="stack tight">{i.students.map(s => <li key={s.id} className="row tight"><span style={{ flex: 1 }}>{s.label}</span><select className="input sm" style={{ width: 'auto' }} aria-label={s.label} value={fix.missing[s.id] ?? ''} onChange={e => setFix(f => { const m = { ...f.missing }; if (e.target.value) m[s.id] = e.target.value as 'AB'; else delete m[s.id]; return { ...f, missing: m }; })}><option value="">Choose</option><option value="AB">Absent</option><option value="leave">Leave empty for now</option></select></li>)}</ul></div>}
    </div>
  </div>;
}
