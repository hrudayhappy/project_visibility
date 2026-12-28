import { Students } from '@/components/students';
import { openAsProfessor } from '@/server/courses';
import { db } from '@/server/db';
import { env } from '@/server/env';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { course } = await openAsProfessor((await params).id);
  const removed = (await db()`select id, name, roll from app.students where course_id = ${course.id} and not active order by roll_key`).map(r => ({ id: r.id as string, name: r.name as string, roll: r.roll as string }));
  return <Students course={course} removed={removed} domain={env.emailDomain} />;
}
