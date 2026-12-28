import { currentUser } from '@/server/auth';
import { roleIn, sendsOf } from '@/server/courses';
import { db } from '@/server/db';
import { work } from '@/server/sends';

export const maxDuration = 60;

/** Sends for a few seconds, then says how far it got. The page keeps calling until everything is out. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return Response.json({ error: 'Not allowed' }, { status: 403 });
  const { id } = await params, user = await currentUser();
  if (!user) return Response.json({ error: 'Sign in again to continue.' }, { status: 401 });
  const [send] = /^[0-9a-f-]{36}$/i.test(id) ? await db()`select course_id from app.sends where id = ${id}` : [];
  if (!send || !(await roleIn(db(), send.course_id, user.id))) return Response.json({ error: 'Not found' }, { status: 404 });
  try { await work(id, Date.now() + 5000); }
  catch (e) { console.error(e); return Response.json({ error: 'The connection dropped. Trying again.' }, { status: 500 }); }
  return Response.json((await sendsOf(db(), send.course_id, id))[0], { headers: { 'Cache-Control': 'no-store' } });
}
