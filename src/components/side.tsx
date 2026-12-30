'use client';
import { Archive, CircleHelp, GraduationCap, LogOut, UserRound, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOutAction } from '@/app/actions/account';
import { Crest } from './logo';
import { askForTour } from './tour';
import { useToast } from './ui';

export function Side({ role }: { role: 'admin' | 'professor' | 'ta' }) {
  const path = usePathname(), toast = useToast();
  const item = (href: string, label: string, Icon: typeof Users, on: boolean) => <Link href={href} aria-current={on ? 'page' : undefined}><Icon size={22} strokeWidth={1.8} />{label}</Link>;
  return <nav className="side" aria-label="Main">
    <Link href="/" className="mark" aria-label="IIM Lucknow, go to the start"><Crest size={54} /></Link>
    {role === 'admin' ? item('/people', 'People', Users, path.startsWith('/people')) : <>
      {item('/', 'Courses', GraduationCap, path === '/' || path.startsWith('/courses'))}
      {role === 'professor' && item('/archive', 'Archive', Archive, path.startsWith('/archive'))}
    </>}
    <div className="end">{role !== 'admin' && <button onClick={() => { if (!askForTour()) toast('This page needs no guide. Open a course, and press it there.'); }}><CircleHelp size={22} strokeWidth={1.8} />Guide</button>}{item('/account', 'Account', UserRound, path.startsWith('/account'))}
      <form action={signOutAction}><button><LogOut size={22} strokeWidth={1.8} />Sign out</button></form></div>
  </nav>;
}
