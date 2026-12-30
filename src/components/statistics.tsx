'use client';
import { Check, Copy, Download, LifeBuoy, Trophy } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type Course, type Mark, bottom, cumulative, fmt, fmtMark, isNum, markOf, plural, quantile, ranked, repeatedLows, round, stats, studentsIn } from '@/lib/engine';
import { savePicture } from '@/lib/picture';
import { Compare, type Group, Histogram, useNarrow } from './charts';
import { Tour, type Tip } from './tour';
import { Menu, useToast } from './ui';

const TIPS: Tip[] = [
  { at: 'pick', text: 'Choose what to look at: one component, or everything so far.' },
  { at: 'tiles', text: 'The class at a glance. It is always up to date with the marksheet.' },
  { at: 'spread', text: 'How the marks are spread. Save it as a picture for your slides.' },
  { at: 'low', text: 'Students who may need a word, with their email IDs. Copy them all in one click.' },
];

/** Counts up to a figure when it changes. */
function Count({ to }: { to: number }) {
  const text = fmt(to), ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const e = ref.current; if (!e || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const from = Number(e.dataset.now ?? 0), start = performance.now(); let id = 0;
    const step = (now: number) => { const t = Math.min(1, (now - start) / 650), v = from + (to - from) * (1 - (1 - t) ** 4); e.textContent = t < 1 ? v.toFixed(2) : text; if (t < 1) id = requestAnimationFrame(step); else e.dataset.now = String(to); };
    id = requestAnimationFrame(step); return () => { cancelAnimationFrame(id); e.textContent = text; };
  }, [to, text]);
  return <span ref={ref} className="big num">{text}</span>;
}

/** A card whose picture plays its entrance when it first comes into view. */
function Seen({ children, className = '', tour }: { children: React.ReactNode; className?: string; tour?: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { const e = ref.current!, o = new IntersectionObserver(([x]) => { if (x.isIntersecting) { e.classList.add('in-view'); o.disconnect(); } }, { threshold: .15 }); o.observe(e); return () => o.disconnect(); }, []);
  return <section ref={ref} data-tour={tour} className={`card seen stack ${className}`}>{children}</section>;
}

export function Statistics({ course, sectionId }: { course: Course; sectionId: string | null }) {
  const cum = useMemo(() => cumulative(course), [course]), held = course.exams.filter(e => Object.keys(course.marks[e.id] ?? {}).length);
  const [pick, setPick] = useState<string>((cum.included.at(-1) ?? held.at(-1))?.id ?? 'all'), [percent, setPercent] = useState('10'), [every, setEvery] = useState(false), [copied, setCopied] = useState(''), toast = useToast(), narrow = useNarrow();
  const chart = useRef<SVGSVGElement>(null), compare = useRef<SVGSVGElement>(null);
  const exam = held.find(e => e.id === pick) ?? null, students = studentsIn(course, sectionId), max = exam ? exam.max : cum.covered;
  const valueOf = (id: string): Mark | null => (exam ? markOf(course, exam.id, id) : cum.by.get(id)?.score ?? null);
  if (!held.length) return <div className="card empty"><h2>Statistics appear with the first marks</h2><p>As soon as a component has marks, this page shows the mean, the spread, a comparison of sections and the students who may need help.</p></div>;

  const entries = students.map(s => ({ id: s.id, value: valueOf(s.id) })), values = entries.map(e => e.value).filter(isNum).sort((a, b) => a - b), s = stats(values), p = Math.min(100, Math.max(0, Number(percent) || 0));
  const low = bottom(entries, p), lows = repeatedLows(course, sectionId, p), order = ranked(entries), rank = new Map(order.map(r => [r.id, r])), byId = new Map(course.students.map(x => [x.id, x])), sectionName = new Map(course.sections.map(x => [x.id, x.name]));
  const count = (m: Mark | null) => entries.filter(e => e.value === m).length, title = exam ? exam.name : 'Total so far', place = sectionId ? `Section ${sectionName.get(sectionId)}` : course.sections.length > 1 ? `Sections ${course.sections.map(x => x.name).join(' and ')}` : `Section ${course.sections[0]?.name}`;
  const groups: Group[] = course.sections.flatMap(sec => { const v = studentsIn(course, sec.id).map(x => valueOf(x.id)).filter(isNum).sort((a, b) => a - b), t = stats(v); return t ? [{ name: sec.name, stats: t, q1: quantile(v, .25), q3: quantile(v, .75) }] : []; });
  const help = [...low].map(id => ({ id, value: rank.get(id)!.value, often: lows.get(id) ?? [] })).sort((a, b) => b.often.length - a.often.length || a.value - b.value), many = !sectionId && course.sections.length > 1;
  const line = s ? [`${course.name}, ${place}. ${plural(s.n, 'student')}, out of ${fmt(max)}.`, `Mean ${fmt(s.mean)}, median ${fmt(s.median)}, standard deviation ${fmt(s.sd)}, highest ${fmt(s.max)}, lowest ${fmt(s.min)}`] : [];
  const save = (which: 'chart' | 'compare', type: 'png' | 'jpeg') => {
    const svg = which === 'chart' ? chart.current : compare.current;
    if (svg) void savePicture(svg, type, which === 'chart' ? title : `${title}, sections compared`, which === 'chart' ? line : [`${course.name}, out of ${fmt(max)}.`], which === 'chart' ? [{ mark: 'bar', text: 'Number of students' }, { mark: 'line', text: 'Normal curve with this mean and spread' }] : [{ mark: 'dot', text: 'Mean' }, { mark: 'bar', text: 'Middle half of the class' }, { mark: 'track', text: 'Lowest to highest' }]).then(() => toast('Picture saved')).catch(() => toast('This browser could not make the picture'));
  };
  const exportMenu = (which: 'chart' | 'compare') => <Menu label="Save" className="btn light sm" icon={<Download size={16} />} items={[{ label: 'PNG picture', run: () => save(which, 'png') }, { label: 'JPEG picture', run: () => save(which, 'jpeg') }]} />;
  const copy = async (what: string, ids: string[]) => { try { await navigator.clipboard.writeText(ids.map(id => byId.get(id)!.email).join(', ')); setCopied(what); setTimeout(() => setCopied(''), 2500); toast(`${plural(ids.length, 'email ID')} copied`); } catch { toast('This browser did not allow copying'); } };
  const copyButton = (what: string, ids: string[]) => ids.length > 0 && <button className="btn light sm" onClick={() => void copy(what, ids)}>{copied === what ? <Check size={16} /> : <Copy size={16} />}{copied === what ? 'Copied' : 'Copy email IDs'}</button>;
  const who = (id: string, more?: React.ReactNode) => { const st = byId.get(id)!; return <div><div className="strong">{st.name}{many && <span className="soft small"> {sectionName.get(st.sectionId)}</span>}</div><div className="soft small mail-id">{st.email}</div>{more}</div>; };
  const top = every ? order : order.slice(0, 10);

  return <>
    <div className="bar"><div className="tabs pills" data-tour="pick">{held.map(e => <button key={e.id} className="tab sm" aria-pressed={pick === e.id} onClick={() => setPick(e.id)}>{e.name}</button>)}{cum.included.length > 0 && <button className="tab sm" aria-pressed={!exam} onClick={() => setPick('all')}>Total so far</button>}</div></div>
    {!s ? <div className="card empty"><h2>No marks for {place} yet</h2><p>{title} has marks in another section only.</p></div> : <>
      <div className="tiles" data-tour="tiles">
        <div className="card dark tile lead"><div className="row"><h3>Mean</h3><span className="soft push">{title}</span></div><div><Count to={s.mean} /> <span className="soft">out of {fmt(max)}</span></div><div className="meter" aria-hidden><i style={{ scale: `${s.mean / max} 1` }} /></div></div>
        {([['Median', s.median], ['Std. deviation', s.sd], ['Highest', s.max], ['Lowest', s.min]] as const).map(([k, v]) => <div key={k} className="card tile"><h3>{k}</h3><Count to={v} /></div>)}
      </div>
      <div className="split">
        <Seen tour="spread"><div className="row"><div style={{ flex: '1 1 200px' }}><h2>How the marks are spread</h2><p className="soft">{place}. {plural(s.n, 'student')} marked{exam && count('AB') > 0 && `, ${count('AB')} absent`}{exam && count('EX') > 0 && `, ${count('EX')} excused`}{count(null) > 0 && `, ${count(null)} without ${exam ? 'an entry' : 'a score'}`}.</p></div>{exportMenu('chart')}</div>
          <Histogram key={pick + sectionId} svgRef={narrow ? undefined : chart} values={values} max={max} stats={s} label={title} narrow={narrow} />{narrow && <div hidden><Histogram svgRef={chart} values={values} max={max} stats={s} label={title} /></div>}<div className="legend"><span><i />Number of students</span><span><i className="line" />Normal curve with this mean and spread</span></div></Seen>
        <Seen className="percentiles"><div><h2>Percentiles</h2><p className="soft">The mark that this share of the class is at or below.</p></div>
          <ol>{[90, 75, 50, 25, 10].map(q => { const v = quantile(values, q / 100); return <li key={q}><span>{q}th</span><i aria-hidden><b style={{ '--to': v / max } as React.CSSProperties} /></i><strong>{fmt(round(v, 2))}</strong></li>; })}</ol></Seen>
      </div>
      {!sectionId && groups.length > 1 && <Seen className="gap"><div className="row"><div style={{ flex: '1 1 200px' }}><h2>Sections side by side</h2><p className="soft">{title}, on the same scale.</p></div>{exportMenu('compare')}</div>
        <div className="versus"><div><Compare svgRef={narrow ? undefined : compare} groups={groups} max={max} narrow={narrow} />{narrow && <div hidden><Compare svgRef={compare} groups={groups} max={max} /></div>}<div className="legend"><span><i style={{ borderRadius: 99, width: 12, height: 12, background: 'var(--orange)' }} />Mean</span><span><i />Middle half of the section</span><span><i style={{ background: '#d4d4d4', height: 6 }} />Lowest to highest</span></div></div>
          <div className="table-wrap"><table className="plain"><thead><tr><th />{groups.map(g => <th key={g.name} className="r">Section {g.name}</th>)}</tr></thead><tbody>{([['Students', 'n'], ['Mean', 'mean'], ['Median', 'median'], ['Std. deviation', 'sd'], ['Highest', 'max'], ['Lowest', 'min']] as const).map(([k, f]) => <tr key={k}><td>{k}</td>{groups.map(g => <td key={g.name} className="r strong">{fmt(g.stats[f])}</td>)}</tr>)}</tbody></table></div></div></Seen>}
      <div className="split even">
        <Seen><div className="row"><div style={{ flex: '1 1 200px' }}><h2>{every ? 'Everyone, best first' : 'Top 10'}</h2><p className="soft">Equal marks share a rank.</p></div>{copyButton('top', top.map(r => r.id))}<Trophy className="wide-only" size={24} aria-hidden /></div>
          <ol className="people ranks">{top.map(r => <li key={r.id} className="person"><span className="rank">{r.rank}</span>{who(r.id)}<strong className="num">{exam ? fmtMark(r.value) : fmt(r.value)}</strong></li>)}</ol>
          {order.length > 10 && <div><button className="btn light sm" onClick={() => setEvery(e => !e)}>{every ? 'Show the top 10 only' : `Show all ${order.length}`}</button></div>}</Seen>
        <Seen className="orange" tour="low"><div className="row"><div style={{ flex: '1 1 200px' }}><h2>Students who may need help</h2><label className="row tight" style={{ marginTop: 6 }}>The lowest <input className="input sm" style={{ width: 62, borderColor: 'transparent', textAlign: 'center' }} inputMode="numeric" value={percent} onChange={e => setPercent(e.target.value.replace(/[^\d.]/g, '').slice(0, 4))} aria-label="Percent" />% in {title}</label></div>{copyButton('low', help.map(h => h.id))}<LifeBuoy className="wide-only" size={24} aria-hidden /></div>
          <ol className="people">{help.map(h => <li key={h.id} className="person">{who(h.id, h.often.length > 1 && <div className="small strong">Low or absent in {h.often.length}: {h.often.join(', ')}</div>)}<strong className="num">{exam ? fmtMark(h.value) : fmt(h.value)}</strong></li>)}{!help.length && <li>Nobody in this range.</li>}</ol></Seen>
      </div></>}
    <Tour id="statistics" tips={TIPS} />
  </>;
}
