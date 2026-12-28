'use client';
import { Send } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

export function CourseTabs({ id, role, sections }: { id: string; role: 'professor' | 'ta'; sections: { id: string; name: string }[] }) {
  const path = usePathname(), section = useSearchParams().get('section'), base = `/courses/${id}`, q = section ? `?section=${section}` : '';
  const tabs = [['', 'Marks'], ...(role === 'professor' ? [['/statistics', 'Statistics']] : []), ['/mails', 'Mails'], ...(role === 'professor' ? [['/students', 'Students'], ['/settings', 'Settings']] : [])];
  const scoped = path === base || path.endsWith('/statistics');
  return <div className="bar"><nav className="tabs" aria-label="Course">{tabs.map(([p, label]) => <Link key={p} className="tab" href={`${base}${p}${p === '' || p === '/statistics' ? q : ''}`} aria-current={(p === '' ? path === base : path.startsWith(base + p)) ? 'page' : undefined}>{label}</Link>)}</nav>
    {scoped && sections.length > 1 && <nav className="segments push" aria-label="Section"><Link href={path} aria-current={!section}>All sections</Link>{sections.map(s => <Link key={s.id} href={`${path}?section=${s.id}`} aria-current={section === s.id}>{s.name}</Link>)}</nav>}</div>;
}

export function SendButton({ id }: { id: string }) {
  const path = usePathname(), section = useSearchParams().get('section');
  return path.endsWith('/send') ? null : <Link className="btn orange" href={`/courses/${id}/send${section ? `?section=${section}` : ''}`}><Send size={18} />Send out mails</Link>;
}
