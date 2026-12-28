import 'server-only';
import type { z } from 'zod';
import { unstable_rethrow } from 'next/navigation';
import { requireUser, type User } from './auth';
import { Problem, type Result } from './problem';

const known: Record<string, string> = { '23514': 'That would leave a mark above the maximum, so nothing was saved.', '23505': 'Something with that name, roll number or email already exists.' };

/** Wraps every action: checks what came in, checks who sent it, and turns failures into plain words. */
export async function run<S extends z.ZodType, T>(schema: S, input: unknown, fn: (data: z.output<S>, user: User) => Promise<T>, user?: User | 'nobody'): Promise<Result<T>> {
  try {
    const who = user === 'nobody' ? (null as unknown as User) : user ?? await requireUser();
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Something in the form is not right.' };
    return { ok: true, data: await fn(parsed.data, who) };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof Problem) return { ok: false, error: e.message };
    const code = (e as { code?: string }).code;
    if (code && known[code]) return { ok: false, error: known[code] };
    console.error(e);
    return { ok: false, error: 'Something went wrong and nothing was saved. Try again in a moment.' };
  }
}
