'use client';
import { useRouter } from 'next/navigation';
import { addSample } from '@/app/actions/course';
import { ErrorText, useAct } from './ui';

export function SampleButton() {
  const { busy, error, act } = useAct(), router = useRouter();
  return <><button className="btn light" disabled={busy} onClick={() => act(addSample, id => router.push(`/courses/${id}`))}>{busy ? 'Making the sample' : 'Open a sample course'}</button><ErrorText>{error}</ErrorText></>;
}
