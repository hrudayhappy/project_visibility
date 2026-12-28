import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NewCourse } from '@/components/new-course';
import { requireUser } from '@/server/auth';
import { env } from '@/server/env';

export const metadata: Metadata = { title: 'Add course' };
export default async function Page() {
  if ((await requireUser()).role !== 'professor') notFound();
  return <NewCourse domain={env.emailDomain} />;
}
