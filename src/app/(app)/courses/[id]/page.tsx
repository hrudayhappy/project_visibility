import { MarksSheet } from '@/components/marks-sheet';
import { openCourse } from '@/server/courses';

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ section?: string }> }) {
  const { course, role } = await openCourse((await params).id), asked = (await searchParams).section;
  const sectionId = course.sections.find(s => s.id === asked)?.id ?? null;
  return <MarksSheet key={sectionId ?? 'all'} course={course} sectionId={sectionId} role={role} />;
}
