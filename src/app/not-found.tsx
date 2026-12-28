import Link from 'next/link';
import { Door } from '@/components/door';

export default function NotFound() {
  return <Door><div className="inner"><h1>Nothing here</h1><p>This page does not exist, or your account cannot open it.</p><Link className="btn" href="/">Go to your courses</Link></div></Door>;
}
