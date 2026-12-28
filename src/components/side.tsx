'use client';
import { Archive, GraduationCap, LogOut, UserRound, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOutAction } from '@/app/actions/account';
import { Logo } from './logo';

export function Side({ role }: { role: 'admin' | 'professor' | 'ta' }) {
  const path = usePathname();
  const item = (href: string, label: string, Icon: typeof Users, on: boolean) => <Link href={href} aria-current={on ? 'page' : undefined}><Icon size={22} strokeWidth={1.8} />{label}</Link>;
  return <nav className="side" aria-label="Main">
    <div className="mark"><Logo size={36} /></div>
    {role === 'admin' ? item('/people', 'People', Users, path.startsWith('/people')) : <>
      {item('/', 'Courses', GraduationCap, path === '/' || path.startsWith('/courses'))}
      {role === 'professor' && item('/archive', 'Archive', Archive, path.startsWith('/archive'))}
    </>}
    <div className="end">{item('/account', 'Account', UserRound, path.startsWith('/account'))}
      <form action={signOutAction}><button><LogOut size={22} strokeWidth={1.8} />Sign out</button></form></div>
  </nav>;
}
