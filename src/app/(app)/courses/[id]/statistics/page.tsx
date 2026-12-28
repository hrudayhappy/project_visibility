import { Statistics } from '@/components/statistics';
import { openAsProfessor } from '@/server/courses';

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ section?: string }> }) {
  const { course } = await openAsProfessor((await params).id), asked = (await searchParams).section;
  return <Statistics course={course} sectionId={course.sections.find(s => s.id === asked)?.id ?? null} />;
}
