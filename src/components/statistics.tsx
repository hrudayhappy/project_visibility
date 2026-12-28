'use client';
import { Download, Eye } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { type Course, type Mark, bottom, cumulative, fmt, fmtMark, isNum, markOf, plural, ranked, repeatedLows, stats, studentsIn } from '@/lib/engine';
import { savePicture } from '@/lib/picture';
import { Compare, type Group, Histogram, quartile } from './charts';
import { Menu, useToast } from './ui';

export function Statistics({ course, sectionId }: { course: Course; sectionId: string | null }) {
  const cum = useMemo(() => cumulative(course), [course]), held = course.exams.filter(e => Object.keys(course.marks[e.id] ?? {}).length);
  const [pick, setPick] = useState<string>((cum.included.at(-1) ?? held.at(-1))?.id ?? 'all'), [percent, setPercent] = useState('10'), [every, setEvery] = useState(false), toast = useToast();
  const chart = useRef<SVGSVGElement>(null), compare = useRef<SVGSVGElement>(null);
  const exam = held.find(e => e.id === pick) ?? null, students = studentsIn(course, sectionId), max = exam ? exam.max : cum.covered;
  const valueOf = (id: string): Mark | null => (exam ? markOf(course, exam.id, id) : cum.by.get(id)?.score ?? null);
  if (!held.length) return <div className="card empty"><h2>Statistics appear with the first marks</h2><p>As soon as an exam has marks, this page shows the mean, the spread, a comparison of sections and the students who may need a word.</p></div>;

  const entries = students.map(s => ({ id: s.id, value: valueOf(s.id) })), values = entries.map(e => e.value).filter(isNum), s = stats(values), p = Math.min(100, Math.max(0, Number(percent) || 0));
  const low = bottom(entries, p), lows = repeatedLows(course, sectionId, p), order = ranked(entries), rank = new Map(order.map(r => [r.id, r])), byId = new Map(course.students.map(x => [x.id, x])), sectionName = new Map(course.sections.map(x => [x.id, x.name]));
  const count = (m: Mark | null) => entries.filter(e => e.value === m).length, title = exam ? exam.name : 'Cumulative standing', place = sectionId ? `Section ${sectionName.get(sectionId)}` : course.sections.length > 1 ? `Sections ${course.sections.map(x => x.name).join(' and ')}` : `Section ${course.sections[0]?.name}`;
  const groups: Group[] = course.sections.flatMap(sec => { const v = studentsIn(course, sec.id).map(x => valueOf(x.id)).filter(isNum).sort((a, b) => a - b), t = stats(v); return t ? [{ name: sec.name, stats: t, q1: quartile(v, .25), q3: quartile(v, .75) }] : []; });
  const watch = [...low].map(id => ({ id, value: rank.get(id)!.value, often: lows.get(id) ?? [] })).sort((a, b) => b.often.length - a.often.length || a.value - b.value);
  const line = s ? [`${course.name}, ${place}. ${plural(s.n, 'student')}, out of ${fmt(max)}.`, `Mean ${fmt(s.mean)}, median ${fmt(s.median)}, standard deviation ${fmt(s.sd)}, highest ${fmt(s.max)}, lowest ${fmt(s.min)}`] : [];
  const save = (which: 'chart' | 'compare', type: 'png' | 'jpeg') => {
    const svg = which === 'chart' ? chart.current : compare.current;
    if (svg) void savePicture(svg, type, which === 'chart' ? title : `${title}, sections compared`, which === 'chart' ? line : [`${course.name}, out of ${fmt(max)}.`], which === 'chart' ? [{ mark: 'bar', text: 'Number of students' }, { mark: 'line', text: 'Normal curve with this mean and spread' }] : [{ mark: 'dot', text: 'Mean' }, { mark: 'bar', text: 'Middle half of the class' }, { mark: 'track', text: 'Lowest to highest' }]).then(() => toast('Picture saved')).catch(() => toast('This browser could not make the picture'));
  };
  const exportMenu = (which: 'chart' | 'compare') => <Menu label="Save" className="btn light sm" icon={<Download size={16} />} items={[{ label: 'PNG picture', run: () => save(which, 'png') }, { label: 'JPEG picture', run: () => save(which, 'jpeg') }]} />;

  return <>
    <div className="bar"><div className="tabs">{held.map(e => <button key={e.id} className="tab" aria-pressed={pick === e.id} onClick={() => setPick(e.id)}>{e.name}</button>)}{cum.included.length > 0 && <button className="tab" aria-pressed={!exam} onClick={() => setPick('all')}>Cumulative</button>}</div></div>
    {!s ? <div className="card empty"><h2>No marks for {place} yet</h2><p>{title} has marks in another section only.</p></div> : <>
      <div className="tiles">
        <div className="card dark tile lead"><div className="row"><h3>Mean</h3><span className="soft push">{title}</span></div><div><span className="big">{fmt(s.mean)}</span> <span className="soft">out of {fmt(max)}</span></div><div className="meter" aria-hidden><i style={{ width: `${s.mean / max * 100}%` }} /></div></div>
        {([['Median', s.median], ['Std. dev.', s.sd], ['Highest', s.max], ['Lowest', s.min]] as const).map(([k, v]) => <div key={k} className="card tile"><h3>{k}</h3><span className="big">{fmt(v)}</span></div>)}
      </div>
      <div className="grid side-r">
        <div className="stack">
          <section className="card stack"><div className="row"><div style={{ flex: 1 }}><h2>How the marks are spread</h2><p className="soft">{place}. {plural(s.n, 'student')} marked{exam && count('AB') > 0 && `, ${count('AB')} absent`}{exam && count('EX') > 0 && `, ${count('EX')} excused`}{count(null) > 0 && `, ${count(null)} without ${exam ? 'an entry' : 'a score'}`}.</p></div>{exportMenu('chart')}</div>
            <Histogram svgRef={chart} values={values} max={max} stats={s} label={title} /><div className="legend"><span><i />Number of students</span><span><i className="line" />Normal curve with this mean and spread</span></div></section>
          {!sectionId && groups.length > 1 && <section className="card stack"><div className="row"><h2 style={{ flex: 1 }}>Sections side by side</h2>{exportMenu('compare')}</div>
            <Compare svgRef={compare} groups={groups} max={max} /><div className="legend"><span><i style={{ borderRadius: 99, width: 12, height: 12, background: 'var(--orange)' }} />Mean</span><span><i />Middle half of the section</span><span><i style={{ background: '#d4d4d4', height: 6 }} />Lowest to highest</span></div>
            <div className="table-wrap"><table className="plain"><thead><tr><th>Section</th>{['Students', 'Mean', 'Median', 'Std. dev.', 'Highest', 'Lowest'].map(h => <th key={h} className="r">{h}</th>)}</tr></thead><tbody>{groups.map(g => <tr key={g.name}><td className="strong">{g.name}</td>{[g.stats.n, g.stats.mean, g.stats.median, g.stats.sd, g.stats.max, g.stats.min].map((v, i) => <td key={i} className="r">{fmt(v)}</td>)}</tr>)}</tbody></table></div></section>}
          <section className="card stack"><div className="row"><div style={{ flex: 1 }}><h2>Ranking</h2><p className="soft">Equal marks share a rank.</p></div>{order.length > 10 && <button className="btn light sm" onClick={() => setEvery(e => !e)}>{every ? 'Show the first 10' : `Show all ${order.length}`}</button>}</div>
            <div className="table-wrap"><table className="plain"><thead><tr><th style={{ width: 64 }}>Rank</th><th>Student</th>{!sectionId && <th>Section</th>}<th className="r">{exam ? 'Mark' : 'Score'}</th></tr></thead><tbody>{(every ? order : order.slice(0, 10)).map(r => { const st = byId.get(r.id)!; return <tr key={r.id}><td className="num strong">{r.rank}</td><td>{st.name} <span className="soft small">{st.roll}</span></td>{!sectionId && <td>{sectionName.get(st.sectionId)}</td>}<td className="r strong">{exam ? fmtMark(r.value) : fmt(r.value)}</td></tr>; })}</tbody></table></div></section>
        </div>
        <section className="card orange stack"><div className="row nowrap"><span className="chip white" style={{ padding: 9 }}><Eye size={20} /></span><h2>Students to watch</h2></div>
          <label className="row tight">The lowest <input className="input sm" style={{ width: 68, borderColor: 'transparent' }} inputMode="numeric" value={percent} onChange={e => setPercent(e.target.value.replace(/[^\d.]/g, '').slice(0, 4))} aria-label="Percent" />% in {title}</label>
          <div className="people">{watch.map(w => { const st = byId.get(w.id)!; return <div key={w.id} className="person"><div><div className="strong">{st.name}</div><div className="soft small">{st.roll}{!sectionId && `, section ${sectionName.get(st.sectionId)}`}</div>{w.often.length > 1 && <div className="small strong">Low or absent in {w.often.length} exams: {w.often.join(', ')}</div>}</div><span className="strong num">{fmt(w.value)}</span></div>; })}{!watch.length && <p>Nobody in this range.</p>}</div>
        </section>
      </div></>}
  </>;
}
