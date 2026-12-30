'use client';
import { AlertCircle, Check, CircleHelp, Download, ListChecks, LoaderCircle, Pencil, Plus, Upload } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveMarks } from '@/app/actions/course';
import { type Course, type Exam, type Mark, codeOf, cumulative, fmt, fmtMark, isNum, looksLikeRoll, oddMarks, parseMark, plural, rollKey, stats, studentsIn, totalWeight } from '@/lib/engine';
import { type Show, exportExcel, exportPdf } from '@/lib/export';
import { isRight, sayRight } from '@/lib/remember';
import { ExamDialog, RulesDialog } from './exam-dialogs';
import { Worth } from './import-parts';
import { Tour, type Tip } from './tour';
import { Dialog, Menu, useReady, useToast } from './ui';
import { UploadDialog } from './upload-dialog';

const keyOf = (examId: string, studentId: string) => `${examId}:${studentId}`;
type Draft = { text: string; error: string };
export type Edit = { examId: string; studentId: string; to: string };

const TIPS: Tip[] = [
  { at: 'grid', text: 'This is your marksheet. Click any cell to change a mark. It saves by itself.' },
  { at: 'upload', text: 'New marks? Upload your sheet again. Each mark finds its student by roll number.' },
  { at: 'total', text: 'Every mark is scaled to its weightage and added up here.' },
  { at: 'export', text: 'Take it back out any time, in the institute’s own results sheet.' },
  { at: 'send', text: 'When a component is ready, send each student their own mark from here.' },
];

const Cell = memo(function Cell({ row, col, value, bad, due, tone, why, label, closed, examId, studentId, onCommit, onMove }: {
  row: number; col: number; value: string; bad?: Draft; due: boolean; /** How a mark stands out: counted or dropped under a best-of rule, or unusual. */ tone: string; why?: string; label: string; closed: boolean; examId: string; studentId: string;
  onCommit: (e: Edit) => void; onMove: (row: number, col: number) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null), cancelled = useRef(false);
  const shown = typed ?? bad?.text ?? value;
  const commit = () => { if (!cancelled.current && typed != null && typed.trim() !== (bad?.text ?? value)) onCommit({ examId, studentId, to: typed.trim() }); cancelled.current = false; setTyped(null); };
  return <td className={`m${bad ? ' bad' : value === '' && due ? ' none' : value === 'AB' || value === 'EX' ? ' word' : ''}${tone}`}>
    <input aria-label={label} aria-invalid={!!bad} title={bad?.error ?? why} value={shown} readOnly={closed} data-cell={`${row}:${col}`} inputMode="decimal" autoComplete="off" spellCheck={false}
      onFocus={e => e.target.select()} onChange={e => setTyped(e.target.value)} onBlur={commit}
      onKeyDown={e => {
        const el = e.currentTarget, atStart = el.selectionStart === 0, atEnd = el.selectionEnd === el.value.length;
        if (e.key === 'Escape') { cancelled.current = true; setTyped(null); if (bad) onCommit({ examId, studentId, to: value }); el.blur(); }
        else if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); onMove(row + (e.shiftKey ? -1 : 1), col); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); onMove(row - 1, col); }
        else if (e.key === 'ArrowLeft' && atStart) { e.preventDefault(); onMove(row, col - 1); }
        else if (e.key === 'ArrowRight' && atEnd) { e.preventDefault(); onMove(row, col + 1); }
      }} /></td>;
});

export function MarksSheet({ course: given, sectionId, role }: { course: Course; sectionId: string | null; role: 'professor' | 'ta' }) {
  const toast = useToast(), ready = useReady(), [marks, setMarks] = useState(given.marks), [bad, setBad] = useState<Record<string, Draft>>({});
  const [state, setState] = useState<'saved' | 'saving' | 'waiting'>('saved'), [refused, setRefused] = useState<string[]>([]);
  const [dialog, setDialog] = useState<{ kind: 'add' } | { kind: 'edit'; exam: Exam } | { kind: 'rules' } | { kind: 'upload' } | { kind: 'odd' } | null>(null), [paste, setPaste] = useState<Edit[] | null>(null);
  const server = useRef(given.marks), queue = useRef(new Map<string, Edit & { source: 'typed' | 'pasted' | 'undone' }>()), timer = useRef<ReturnType<typeof setTimeout>>(undefined), busy = useRef(false), box = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState<Show>('raw'), [right, setRight] = useState<ReturnType<typeof isRight> | null>(null), [fresh, setFresh] = useState(false);
  const flushRef = useRef<() => Promise<void>>(async () => {});

  // A fresh copy from the server (after an upload, or when an exam is added) replaces the local one, except for cells still on their way.
  const [seen, setSeen] = useState(given);
  if (seen !== given) { setSeen(given); setMarks(given.marks); }
  useEffect(() => { server.current = given.marks; }, [given]);

  const course = useMemo(() => ({ ...given, marks }), [given, marks]);
  const students = useMemo(() => studentsIn(course, sectionId), [course, sectionId]);
  const cum = useMemo(() => (role === 'professor' ? cumulative(course) : null), [course, role]);
  const sectionName = useMemo(() => new Map(course.sections.map(s => [s.id, s.name])), [course.sections]);
  const { exams } = course, total = totalWeight(course), closed = course.closed;

  // Which of the marks in a best-of rule were picked for each student, and which marks look like a slip.
  const tones = useMemo(() => {
    const out = new Map<string, string>();
    if (cum) for (const [id, st] of cum.by) for (const g of course.groups) { const parts = st.parts.filter(p => p.group === g.id); if (parts.length > g.best) for (const p of parts) out.set(keyOf(p.examId, id), p.points == null ? ' spare' : ' pick'); }
    return out;
  }, [cum, course.groups]);
  const odd = useMemo(() => {
    if (!right) return [];
    const by = new Map(students.map(s => [s.id, s])), name = new Map(course.exams.map(e => [e.id, e.name]));
    return oddMarks(course).filter(o => by.has(o.studentId) && !right(by.get(o.studentId)!.roll, name.get(o.examId)!, o.mark)).map(o => ({ ...o, student: by.get(o.studentId)!, exam: name.get(o.examId)! }));
  }, [course, students, right]);
  const oddAt = useMemo(() => new Map(odd.map(o => [keyOf(o.examId, o.studentId), `Is this right? ${o.why}`])), [odd]);
  const scales = exams.some(e => e.max !== e.weight), columns = exams.flatMap((e, i) => [...(show !== 'scaled' || e.max === e.weight ? [{ e, i, scaled: false }] : []), ...(show !== 'raw' && e.max !== e.weight ? [{ e, i, scaled: true }] : [])]);
  const goTo = (examId: string, studentId: string) => { setDialog(null); setShow(x => (x === 'scaled' ? 'raw' : x)); requestAnimationFrame(() => requestAnimationFrame(() => onMove(students.findIndex(s => s.id === studentId), exams.findIndex(e => e.id === examId)))); };

  useEffect(() => {
    // What this browser remembers is read once the page is up, so that the server's page and this one start out the same.
    const id = requestAnimationFrame(() => {
      setRight(() => isRight());
      try { const f = JSON.parse(sessionStorage.getItem('marks:fresh') ?? 'null') as { id: string; marks: number } | null; if (f?.id === given.id) { sessionStorage.removeItem('marks:fresh'); setFresh(true); toast(`Your course is ready. ${plural(f.marks, 'mark')} saved and read back`); setTimeout(() => setFresh(false), 2600); } } catch { /* Without storage there is no welcome. */ }
    });
    return () => cancelAnimationFrame(id);
  }, [given.id, toast]);

  const flush = useCallback(async () => {
    if (busy.current || !queue.current.size) return;
    busy.current = true; setState('saving');
    const source = [...queue.current.values()][0].source, edits = [...queue.current.values()].filter(e => e.source === source);
    edits.forEach(e => queue.current.delete(keyOf(e.examId, e.studentId)));
    const changes = edits.map(e => ({ examId: e.examId, studentId: e.studentId, from: codeOf(server.current[e.examId]?.[e.studentId]), to: e.to }));
    let again = 0;
    try {
      const r = await saveMarks({ courseId: given.id, source, changes });
      if (!r.ok) { setRefused([r.error]); setMarks(server.current); queue.current.clear(); }
      else {
        const no = new Map(r.data.refused.map(x => [keyOf(x.examId, x.studentId), x])), next = { ...server.current };
        for (const c of changes) {
          const x = no.get(keyOf(c.examId, c.studentId)), now = parseMark(x ? x.now : c.to).mark;
          next[c.examId] = { ...next[c.examId] };
          if (now == null) delete next[c.examId][c.studentId]; else next[c.examId][c.studentId] = now;
        }
        server.current = next;
        if (no.size) {
          setMarks(m => { const n = { ...m }; for (const x of no.values()) { n[x.examId] = { ...n[x.examId] }; const v = parseMark(x.now).mark; if (v == null) delete n[x.examId][x.studentId]; else n[x.examId][x.studentId] = v; } return n; });
          setRefused([...no.values()].map(x => `${given.students.find(s => s.id === x.studentId)?.name}: ${x.why}. It is now ${x.now || 'empty'}.`));
        }
      }
    } catch {
      // Offline or a dropped connection: keep the edits and try again, unless newer ones replaced them.
      edits.forEach(e => { const k = keyOf(e.examId, e.studentId); if (!queue.current.has(k)) queue.current.set(k, e); }); again = 4000;
    }
    busy.current = false;
    if (queue.current.size) { setState(again ? 'waiting' : 'saving'); timer.current = setTimeout(() => void flushRef.current(), again); } else setState('saved');
  }, [given.id, given.students]);
  useEffect(() => { flushRef.current = flush; }, [flush]);

  const apply = useCallback((edits: Edit[], source: 'typed' | 'pasted' | 'undone' = 'typed') => {
    const good: { e: Edit; mark: Mark | null }[] = [], wrong: Record<string, Draft> = {}, clear: string[] = [];
    for (const e of edits) {
      const m = parseMark(e.to, given.exams.find(x => x.id === e.examId)?.max), k = keyOf(e.examId, e.studentId);
      if (m.error) wrong[k] = { text: e.to, error: m.error }; else { good.push({ e, mark: m.mark }); clear.push(k); }
    }
    setBad(b => ({ ...Object.fromEntries(Object.entries(b).filter(([k]) => !clear.includes(k))), ...wrong }));
    if (!good.length) return;
    setMarks(m => { const n = { ...m }; for (const { e, mark } of good) { n[e.examId] = { ...n[e.examId] }; if (mark == null) delete n[e.examId][e.studentId]; else n[e.examId][e.studentId] = mark; } return n; });
    for (const { e, mark } of good) queue.current.set(keyOf(e.examId, e.studentId), { ...e, to: codeOf(mark), source });
    setState('saving'); clearTimeout(timer.current); timer.current = setTimeout(() => void flushRef.current(), 350);
  }, [given.exams]);
  const onCommit = useCallback((e: Edit) => { setRefused([]); apply([e]); }, [apply]);
  const onMove = useCallback((r: number, c: number) => box.current?.querySelector<HTMLInputElement>(`[data-cell="${r}:${c}"]`)?.focus(), []);

  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => { if (queue.current.size || busy.current) e.preventDefault(); };
    window.addEventListener('beforeunload', leave);
    return () => { window.removeEventListener('beforeunload', leave); clearTimeout(timer.current); void flushRef.current(); };
  }, []);

  const onPaste = (e: React.ClipboardEvent) => {
    const at = (e.target as HTMLElement).dataset?.cell?.split(':').map(Number), rows = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n+$/, '').split('\n').map(l => l.split('\t').map(c => c.trim()));
    if (!at || closed || (rows.length === 1 && rows[0].length === 1)) return;
    e.preventDefault();
    const rollAt = rows[0].findIndex((_, i) => rows.filter(r => looksLikeRoll(r[i])).length > rows.length / 2), byRoll = new Map(students.map(s => [rollKey(s.roll), s.id])), edits: Edit[] = [];
    rows.forEach((r, i) => {
      // With roll numbers in the copied block, each mark follows its roll number. Without them, it follows the order on screen.
      const studentId = rollAt >= 0 ? byRoll.get(rollKey(r[rollAt])) : students[at[0] + i]?.id;
      if (studentId) (rollAt >= 0 ? r.slice(rollAt + 1).filter(v => v === '' || parseMark(v).mark != null) : r).forEach((to, j) => { const exam = exams[at[1] + j]; if (exam && to) edits.push({ examId: exam.id, studentId, to }); });
    });
    if (edits.length) setPaste(edits); else toast('Nothing in the copied cells matches this class');
  };
  const acceptPaste = () => {
    const back = paste!.map(e => ({ ...e, to: codeOf(marks[e.examId]?.[e.studentId]) }));
    apply(paste!, 'pasted'); setPaste(null); toast(`${plural(back.length, 'mark')} pasted`, { label: 'Undo', run: () => apply(back, 'undone') });
  };

  const missing = exams.map(e => ({ e, n: students.filter(s => marks[e.id]?.[s.id] == null).length })).filter(x => x.n && x.n < students.length), wrong = Object.keys(bad).length, started = new Set(missing.map(x => x.e.id)); // Empty cells stand out once an exam has some marks.
  const where = sectionId ? `section ${sectionName.get(sectionId)}` : course.sections.length > 1 ? 'all sections' : `section ${course.sections[0]?.name}`;

  if (!course.students.length) return <div className="card empty"><h2>This course has no students yet</h2><p>Add the class list under Students. Marks can be entered as soon as the names are in.</p>{role === 'professor' && <a className="btn" href={`/courses/${course.id}/students`}>Add students</a>}</div>;
  return <>
    <div className="bar tools">
      {!closed && <><button className="btn" data-tour="upload" onClick={() => setDialog({ kind: 'upload' })}><Upload size={18} />Upload spreadsheet</button>
        <button className="btn light" onClick={() => setDialog({ kind: 'add' })}><Plus size={18} />Add component</button></>}
      {!closed && role === 'professor' && exams.length > 1 && <button className="btn light" onClick={() => setDialog({ kind: 'rules' })}><ListChecks size={18} />Best of</button>}
      <span data-tour="export"><Menu label="Export" icon={<Download size={18} />} items={[{ label: 'Excel sheet', run: () => void exportExcel(course, sectionId, show) }, { label: 'PDF', run: () => void exportPdf(course, sectionId, show) }]} /></span>
      {scales && <div className="segments" role="group" aria-label="How marks are shown">{([['raw', 'As entered'], ['scaled', 'Scaled'], ['both', 'Both']] as const).map(([k, t]) => <button key={k} aria-pressed={show === k} onClick={() => setShow(k)}>{t}</button>)}</div>}
      {exams.length > 0 && <span className="push"><Worth value={total} /></span>}
    </div>
    {!exams.length ? <div className="card empty"><h2>{plural(students.length, 'student')} ready for marks</h2><p>Upload the Excel sheet you already keep, or add a component and type the marks here. Either way, you see every mark in one grid before anything is sent.</p></div>
      : <div className={`sheet-card${fresh ? ' arrive' : ''}`} data-tour="grid" onPaste={onPaste}>
        <div className="sheet-scroll" ref={box} tabIndex={-1}>
          <table className="sheet"><caption className="sr">Marks of {where}</caption>
            <thead><tr><th className="no pin1">No.</th><th className="roll pin2">Roll no.</th><th className="name pin3">Student</th>{!sectionId && course.sections.length > 1 && <th>Section</th>}
              {columns.map(({ e, scaled }) => { const g = course.groups.find(x => x.id === e.groupId);
                if (scaled) return <th key={`${e.id}s`} className="m sc"><div className="exam-head"><span title={`${e.name}, scaled`}>{show === 'both' ? 'Scaled' : e.name}</span><small>out of {fmt(e.weight)}</small></div></th>;
                const inside = <><span title={e.name}>{e.name}{role === 'professor' && !closed && <Pencil size={13} aria-hidden />}</span><small>out of {fmt(e.max)}</small><small>{g ? `${fmt(e.weight)}% each, best ${g.best}` : `${fmt(e.weight)}% of total`}</small></>;
                return <th key={e.id} className="m">{role === 'professor' && !closed ? <button className="exam-head" onClick={() => setDialog({ kind: 'edit', exam: e })} title="Change or delete this component">{inside}</button> : <div className="exam-head">{inside}</div>}</th>; })}
              {cum && <th className="tot" data-tour="total">Total so far<small>out of {fmt(cum.covered)}</small></th>}</tr></thead>
            <tbody>{students.map((s, r) => <tr key={s.id} style={fresh && r < 24 ? { '--i': r } as React.CSSProperties : undefined}><td className="no pin1">{r + 1}</td><td className="roll pin2">{s.roll}</td><td className="name pin3" title={s.name}>{s.name}</td>{!sectionId && course.sections.length > 1 && <td>{sectionName.get(s.sectionId)}</td>}
              {columns.map(({ e, i, scaled }) => { const k = keyOf(e.id, s.id), mark = marks[e.id]?.[s.id]; return scaled ? <td key={`${e.id}s`} className={`m sc${tones.get(k) ?? ''}`}>{isNum(mark) ? fmt(mark / e.max * e.weight) : codeOf(mark)}</td>
                : <Cell key={e.id} row={r} col={i} value={codeOf(mark)} bad={bad[k]} due={started.has(e.id)} tone={(tones.get(k) ?? '') + (oddAt.has(k) ? ' odd' : '')} why={oddAt.get(k)} label={`${e.name}, ${s.name}`} closed={closed || !ready} examId={e.id} studentId={s.id} onCommit={onCommit} onMove={onMove} />; })}
              {cum && <td className="tot" title={cum.by.get(s.id)?.excused.length ? `Excused from ${cum.by.get(s.id)!.excused.join(', ')}: out of ${fmt(cum.by.get(s.id)!.outOf)}` : undefined}>{cum.included.length ? <>{fmt(cum.by.get(s.id)!.earned)}{cum.by.get(s.id)!.outOf !== cum.covered && <span className="soft small"> / {fmt(cum.by.get(s.id)!.outOf)}</span>}</> : ''}</td>}</tr>)}</tbody>
            <tfoot><tr><td className="pin1" colSpan={1} /><td className="pin2" /><td className="pin3">Mean</td>{!sectionId && course.sections.length > 1 && <td />}{columns.map(({ e, scaled }) => { const t = stats(students.map(s => marks[e.id]?.[s.id])); return <td key={e.id + scaled} className="r">{t ? fmt(scaled ? t.mean / e.max * e.weight : t.mean) : ''}</td>; })}{cum && <td className="tot">{(() => { const t = stats(students.map(s => cum.by.get(s.id)?.score)); return t ? fmt(t.mean) : ''; })()}</td>}</tr></tfoot>
          </table>
        </div>
        <div className="sheet-foot">
          <span className="saved" role="status">{!ready ? <><LoaderCircle size={18} className="spin" />Opening the sheet</> : state === 'saved' ? <><Check size={18} />All marks saved</> : state === 'saving' ? <><LoaderCircle size={18} className="spin" />Saving</> : <><AlertCircle size={18} />No connection. Your marks are kept here and will be saved when it returns.</>}</span>
          {wrong > 0 && <span className="error"><AlertCircle size={18} />{plural(wrong, 'cell')} not saved: {Object.values(bad)[0].error}</span>}
          {missing.map(x => <span key={x.e.id} className="dotkey"><i />{x.e.name}: {plural(x.n, 'student')} without an entry</span>)}
          {odd.length > 0 && !closed && <button className="ask-odd" onClick={() => setDialog({ kind: 'odd' })}><CircleHelp size={18} />{plural(odd.length, 'mark')} {odd.length > 1 ? 'look' : 'looks'} unusual. Check {odd.length > 1 ? 'them' : 'it'}</button>}
          {tones.size > 0 && <span className="dotkey"><i className="picked" />Picked for the total</span>}
          {!closed && <span className="soft push">Type AB for a student who was absent.</span>}
          {refused.length > 0 && <div className="error" role="alert" style={{ flexBasis: '100%' }}><AlertCircle size={18} /><div>{refused.slice(0, 5).map(t => <div key={t}>{t}</div>)}</div></div>}
        </div>
      </div>}

    {cum && cum.waiting.length > 0 && <p className="soft small" style={{ marginTop: 14 }}>“Total so far” leaves out {cum.waiting.map(w => `${w.exam.name} (${plural(w.missing, 'student')} without an entry)`).join(' and ')} until every student in the course has an entry.</p>}

    {dialog?.kind === 'add' && <ExamDialog course={course} onClose={() => setDialog(null)} />}
    {dialog?.kind === 'edit' && <ExamDialog course={course} exam={dialog.exam} onClose={() => setDialog(null)} onAbsent={() => { const rest = students.filter(s => marks[dialog.exam.id]?.[s.id] == null); apply(rest.map(s => ({ examId: dialog.exam.id, studentId: s.id, to: 'AB' }))); setDialog(null); toast(`${plural(rest.length, 'student')} marked absent`, { label: 'Undo', run: () => apply(rest.map(s => ({ examId: dialog.exam.id, studentId: s.id, to: '' })), 'undone') }); }} without={students.filter(s => marks[dialog.exam.id]?.[s.id] == null).length} where={where} />}
    {dialog?.kind === 'rules' && <RulesDialog course={course} onClose={() => setDialog(null)} />}
    {dialog?.kind === 'upload' && <UploadDialog course={course} sectionId={sectionId} where={where} onClose={() => setDialog(null)} />}
    {dialog?.kind === 'odd' && <Dialog title={odd.length ? `${plural(odd.length, 'unusual mark')}` : 'All checked'} sub="They may well be right. A missed decimal point looks just like this." onClose={() => setDialog(null)} footer={<button className="btn" onClick={() => setDialog(null)}>Done</button>}>
      <div className="people">{odd.map(o => <div key={keyOf(o.examId, o.studentId)} className="person"><div><div className="strong">{o.student.name} <span className="soft small">{o.student.roll}</span></div><div className="soft small">{o.exam}. {o.why}</div></div><b className="num" style={{ fontSize: '1.25rem' }}>{fmtMark(o.mark)}</b><button className="btn light sm" onClick={() => goTo(o.examId, o.studentId)}>Change</button><button className="btn sm" onClick={() => { sayRight([{ roll: o.student.roll, exam: o.exam, mark: o.mark }]); setRight(() => isRight()); }}>It’s right</button></div>)}{!odd.length && <p>Nothing stands out any more.</p>}</div></Dialog>}
    <Tour id="marks" tips={TIPS} />
    {paste && <Dialog title={`Paste ${plural(paste.length, 'mark')}?`} sub="Check the first and the last one against your sheet." onClose={() => setPaste(null)} footer={<><button className="btn" onClick={acceptPaste}>Put in these marks</button><button className="btn light" onClick={() => setPaste(null)}>Cancel</button></>}>
      <table className="plain"><thead><tr><th>Student</th><th>Component</th><th className="r">Now</th><th className="r">Pasted</th></tr></thead><tbody>{paste.map(e => { const s = students.find(x => x.id === e.studentId)!, exam = exams.find(x => x.id === e.examId)!, m = parseMark(e.to, exam.max); return <tr key={keyOf(e.examId, e.studentId)}><td>{s.name}<div className="soft small">{s.roll}</div></td><td>{exam.name}</td><td className="r">{fmtMark(marks[exam.id]?.[s.id])}</td><td className="r strong">{m.error ? <span className="error" style={{ justifyContent: 'flex-end' }}>{m.error}</span> : fmtMark(m.mark)}</td></tr>; })}</tbody></table>
    </Dialog>}
  </>;
}
