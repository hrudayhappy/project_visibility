'use client';
import { AlertCircle, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type Exam, fmt, plural } from '@/lib/engine';
import { type Checked, type ColumnChoice, type Fixes, type Issue, type Sheet, plainName } from '@/lib/sheet';

// The parts that bringing in a sheet is made of. Adding a course and uploading marks later both use them.

const num = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? null : Number(s));
export type Choices = Record<number, ColumnChoice>;
export const COMMON = ['Quiz 1', 'Quiz 2', 'Quiz 3', 'Mid Term', 'End Term', 'Class Participation', 'Project', 'Assignment', 'Presentation', 'Case Analysis'];

/** Shows the professor's own sheet being read, long enough to see what was understood. */
export function Reading({ sheet, name, facts, onDone }: { sheet: Sheet; name: string; facts: string[]; onDone: () => void }) {
  const [n, setN] = useState(0), done = useRef(onDone), shown = sheet.columns.filter(c => c.name).slice(0, 8);
  useEffect(() => { done.current = onDone; }, [onDone]);
  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, timers = facts.map((_, i) => setTimeout(() => setN(i + 1), calm ? 0 : 550 + i * 480));
    timers.push(setTimeout(() => done.current(), calm ? 250 : 950 + facts.length * 480)); return () => timers.forEach(clearTimeout);
  }, [facts]);
  const cell = (r: Sheet['rows'][number], i: number, kind: string) => ({ roll: r.roll, name: r.name, section: r.section, email: r.email, total: r.total, serial: '' })[kind] ?? r.cells[i] ?? '';
  return <div className="reading" role="status">
    <div className="reading-sheet" aria-hidden><p><FileSpreadsheet size={18} />{name}</p><div><table><thead><tr>{shown.map(c => <th key={c.i}>{c.name}</th>)}</tr></thead><tbody>{sheet.rows.slice(0, 9).map((r, k) => <tr key={r.line} style={{ '--i': k } as React.CSSProperties}>{shown.map(c => <td key={c.i}>{c.kind === 'serial' ? k + 1 : cell(r, c.i, c.kind)}</td>)}</tr>)}</tbody></table><i /></div></div>
    <ul>{facts.map((f, i) => <li key={f} className={i < n ? 'on' : ''}><CheckCircle2 size={22} />{f}</li>)}</ul>
  </div>;
}

/** What the sheet was found to hold, in a few words each. */
export function factsOf(sheet: Sheet, students: number, sections: string[]): string[] {
  const comps = sheet.markColumns.map(c => plainName(c.name) || `Column ${c.i + 1}`), marks = sheet.rows.reduce((t, r) => t + sheet.markColumns.filter(c => r.cells[c.i]).length, 0);
  return [plural(students, 'student'), sections.length ? `${sections.length > 1 ? 'Sections' : 'Section'} ${sections.join(', ')}` : '', comps.length ? `Marks for ${comps.length > 4 ? plural(comps.length, 'component') : comps.join(', ')}` : 'No marks in it yet', marks ? `${plural(marks, 'mark')} to check` : ''].filter(Boolean);
}

/** How much of the 100 marks is spoken for. */
export function Worth({ value }: { value: number }) {
  return <div className={`worth${value > 100 ? ' over' : ''}`}><span>{fmt(value)} of 100 marks{value > 100 ? ', which is over' : value === 100 ? ', complete' : ' set up'}</span><i aria-hidden><b style={{ scale: `${Math.min(1, value / 100)} 1` }} /></i></div>;
}

/** Name, maximum and weightage of every column that has marks. Columns without marks only wait their turn. */
export function ColumnSetup({ sheet, choices, set, exams, total }: { sheet: Sheet; choices: Choices; set: (i: number, x: Partial<ColumnChoice>) => void; exams: Exam[]; total: number }) {
  const later = sheet.columns.filter(c => c.kind === 'later'), left = sheet.columns.filter(c => c.kind === 'other' && c.name), read = sheet.markColumns.some(c => c.hint != null && !choices[c.i].examId);
  return <div className="stack">
    <div className="setup"><div className="setup-head" aria-hidden><span>Component</span><span>Maximum marks</span><span>Weightage</span></div>
      {sheet.markColumns.map(c => { const x = choices[c.i], exam = exams.find(e => e.id === x.examId), called = x.name || c.name || `column ${c.i + 1}`;
        return <div key={c.i} className={`setup-row${x.on ? '' : ' off'}`}>
          <div className="setup-name"><label className="check" title={x.on ? 'Bring this column in' : 'This column is left out'}><input type="checkbox" checked={x.on} onChange={e => set(c.i, { on: e.target.checked })} aria-label={`Bring in ${c.name || `column ${c.i + 1}`}`} /></label>
            <div>{exams.length > 0 && <select className="input" disabled={!x.on} aria-label={`Where ${c.name} goes`} value={x.examId ?? ''} onChange={e => { const ex = exams.find(y => y.id === e.target.value); set(c.i, ex ? { examId: ex.id, name: ex.name, max: ex.max, weight: ex.weight } : { examId: null, name: plainName(c.name), max: c.hint, weight: null }); }}><option value="">New: {plainName(c.name) || 'a component'}</option>{exams.map(e => <option key={e.id} value={e.id}>Fill {e.name}</option>)}</select>}
              {!exam && <input className="input" list="component-names" disabled={!x.on} aria-label={`Name for ${c.name || `column ${c.i + 1}`}`} value={x.name} maxLength={80} placeholder="Name" onChange={e => set(c.i, { name: e.target.value })} />}
              <small className="soft">{sheet.rows.slice(0, 4).map(r => r.cells[c.i] || 'empty').join(', ')}, …</small></div></div>
          {exam ? <><span className="setup-set">{fmt(exam.max)}</span><span className="setup-set">{fmt(exam.weight)}</span></> : <><label className="setup-box"><span>Maximum marks</span><NumberBox label={`Maximum marks for ${called}`} disabled={!x.on} value={x.max} onValue={max => set(c.i, { max })} placeholder="Out of" /></label><label className="setup-box"><span>Weightage</span><NumberBox label={`Weightage for ${called}`} disabled={!x.on} value={x.weight} onValue={weight => set(c.i, { weight })} placeholder="Of 100" /></label></>}
        </div>; })}</div>
    <datalist id="component-names">{COMMON.map(n => <option key={n} value={n} />)}</datalist>
    <div className="row"><Worth value={total} />{read && <p className="soft small" style={{ flex: '1 1 260px' }}>Numbers in the headings are filled in for you. Check them, and change what is not right.</p>}</div>
    {total > 100 && <p className="error"><AlertCircle size={19} />If only the best of some of these count, go on and set that with “Best of” afterwards.</p>}
    {later.length > 0 && <p className="later">{later.map(c => <span key={c.i}>{plainName(c.name)}</span>)} {later.length > 1 ? 'have' : 'has'} no marks yet. You’ll be asked about {later.length > 1 ? 'them' : 'it'} when the marks come.</p>}
    {left.length > 0 && <p className="soft small">Not marks, so left out: {left.map(c => c.name).join(', ')}.</p>}
  </div>;
}

export function NumberBox({ value, onValue, placeholder, label, disabled }: { value: number | null; onValue: (n: number | null) => void; placeholder: string; label: string; disabled?: boolean }) {
  const [t, setT] = useState(value == null ? '' : String(value));
  return <input className="input" inputMode="decimal" aria-label={label} disabled={disabled} value={t} placeholder={placeholder} aria-invalid={t !== '' && num(t) == null} onChange={e => { setT(e.target.value); onValue(num(e.target.value)); }} />;
}

/** Everything the checks found, each with the buttons that settle it. */
export function Checks({ checked, sheet, choices, fix, setFix, scope }: { checked: Checked; sheet: Sheet; choices: Choices; fix: Fixes; setFix: React.Dispatch<React.SetStateAction<Fixes>>; scope: { id: string; name: string; roll: string }[] }) {
  const open = checked.issues.filter(i => !i.done), done = checked.issues.filter(i => i.done), blank = open.filter(i => i.kind === 'value' && i.blank), on = sheet.markColumns.filter(c => choices[c.i].on);
  const all = (v: string) => setFix(f => ({ ...f, value: { ...f.value, ...Object.fromEntries(blank.flatMap(i => (i.kind === 'value' ? [[i.cell, v]] : []))) } }));
  return <div className="stack">
    <p className="row tight"><CheckCircle2 size={20} />{plural(checked.matched, 'student')} matched by roll number{checked.elsewhere > 0 && `. ${plural(checked.elsewhere, 'row')} from other sections left out`}.</p>
    {checked.totalNote && <p className="soft">{checked.totalNote}</p>}
    {open.map(i => <IssueBox key={i.key} issue={i} fix={fix} setFix={setFix} scope={scope} />)}
    {blank.length > 1 && <div className="row"><button className="btn light sm" onClick={() => all('AB')}>All empty cells: absent</button><button className="btn light sm" onClick={() => all('')}>All empty cells: leave empty for now</button></div>}
    {done.length > 0 && <><h3>Settled</h3>{done.map(i => <IssueBox key={i.key} issue={i} fix={fix} setFix={setFix} scope={scope} />)}</>}
    {checked.values.length > 0 && <details><summary className="strong">Look through all {plural(checked.values.length, 'mark')}</summary><div className="table-wrap" style={{ marginTop: 12, maxHeight: 360, overflow: 'auto' }}><table className="plain"><thead><tr><th>Student</th>{on.map(c => <th key={c.i} className="r">{choices[c.i].name}</th>)}</tr></thead><tbody>{scope.map(s => <tr key={s.id}><td>{s.name} <span className="soft small">{s.roll}</span></td>{on.map(c => <td key={c.i} className="r">{checked.values.find(v => v.studentId === s.id && v.column === c.i)?.mark ?? ''}</td>)}</tr>)}</tbody></table></div></details>}
  </div>;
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
      {i.kind === 'twice' && i.rows.map(r => <button key={r.line} className={`btn sm${i.pick === r.line ? '' : ' light'}`} onClick={() => setFix(f => ({ ...f, pick: { ...f.pick, [i.studentId]: r.line } }))}>{r.at}: {r.marks}</button>)}
      {(i.kind === 'confirm' || i.kind === 'replace' || i.kind === 'total' || i.kind === 'odd') && (i.done ? <button className="link small" onClick={() => ok(i.key, false)}>Undo</button> : <button className="btn light sm" onClick={() => ok(i.key, true)}>{i.yes}</button>)}
      {(i.kind === 'total' || i.kind === 'odd') && !i.done && i.cells.map(c => box(c.cell, c.name, c.now))}
      {i.kind === 'value' && <>{box(i.cell, 'Mark', i.now)}{!i.done && <button className="btn light sm" onClick={() => value(i.cell, 'AB')}>Absent</button>}{!i.done && i.blank && <button className="btn light sm" onClick={() => value(i.cell, '')}>Leave empty for now</button>}</>}
      {i.kind === 'missing' && <div className="stack tight" style={{ flex: 1 }}><div className="row tight"><button className="btn light sm" onClick={() => setFix(f => ({ ...f, missing: Object.fromEntries(i.students.map(s => [s.id, 'AB'])) }))}>All absent</button><button className="btn light sm" onClick={() => setFix(f => ({ ...f, missing: Object.fromEntries(i.students.map(s => [s.id, 'leave'])) }))}>Leave all empty for now</button></div>
        <ul className="stack tight">{i.students.map(s => <li key={s.id} className="row tight"><span style={{ flex: 1 }}>{s.label}</span><select className="input sm" style={{ width: 'auto' }} aria-label={s.label} value={fix.missing[s.id] ?? ''} onChange={e => setFix(f => { const m = { ...f.missing }; if (e.target.value) m[s.id] = e.target.value as 'AB'; else delete m[s.id]; return { ...f, missing: m }; })}><option value="">Choose</option><option value="AB">Absent</option><option value="leave">Leave empty for now</option></select></li>)}</ul></div>}
    </div>
  </div>;
}
