/** Something the person can understand and act on. Any other error is logged and shown as a general one. */
export class Problem extends Error {}
export type Result<T> = { ok: true; data: T } | { ok: false; error: string };
