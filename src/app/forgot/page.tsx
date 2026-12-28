import type { Metadata } from 'next';
import { Door } from '@/components/door';
import { ForgotForm } from '@/components/forms';

export const metadata: Metadata = { title: 'Forgot your password' };
export default function Page() { return <Door><ForgotForm /></Door>; }
