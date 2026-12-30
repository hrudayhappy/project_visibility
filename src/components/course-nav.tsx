'use client';
import { ChartNoAxesColumn, Send, Settings, Table2, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

/** A course has three rooms: the marks, what they say, and sending them out. The class list and the settings stand apart. */
export function CourseTabs({ id, role, sections, due }: { id: string; role: 'professor' | 'ta'; sections: { id: string; name: string }[]; /** Something is ready to go out. */ due: boolean }) {
  const path = usePathname(), section = useSearchParams().get('section'), base = `/courses/${id}`, q = section ? `?section=${section}` : '', sending = path.startsWith(`${base}/send`) || path.startsWith(`${base}/mails`);
  const scoped = path === base || path.endsWith('/statistics'), at = (on: boolean) => (on ? 'page' as const : undefined);
  return <div className="bar course-bar"><nav className="tabs" aria-label="Course">
    <Link className="tab" href={base + q} aria-current={at(path === base)}><Table2 size={18} aria-hidden />Marksheet</Link>
    {role === 'professor' && <Link className="tab" data-tour="statistics" href={`${base}/statistics${q}`} aria-current={at(path.startsWith(`${base}/statistics`))}><ChartNoAxesColumn size={18} aria-hidden />Statistics</Link>}
    <Link className={`tab${due && !sending ? ' cta' : ''}`} data-tour="send" href={`${base}/send${q}`} aria-current={at(sending)}><Send size={18} aria-hidden />Send out emails</Link>
  </nav>
    {scoped && sections.length > 1 && <nav className="segments" aria-label="Section"><Link href={path} aria-current={!section}>All sections</Link>{sections.map(s => <Link key={s.id} href={`${path}?section=${s.id}`} aria-current={section === s.id}><span className="brief">Section </span>{s.name}</Link>)}</nav>}
    {role === 'professor' && <nav className="quiet push" aria-label="More"><Link href={`${base}/students`} aria-current={at(path.startsWith(`${base}/students`))}><Users size={18} aria-hidden /><span className="brief">Students</span></Link><Link href={`${base}/settings`} aria-current={at(path.startsWith(`${base}/settings`))}><Settings size={18} aria-hidden /><span className="brief">Settings</span></Link></nav>}</div>;
}
