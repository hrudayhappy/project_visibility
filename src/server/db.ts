import 'server-only';
import postgres from 'postgres';
import { env } from './env';

const make = () => {
  if (!env.databaseUrl) throw new Error('DATABASE_URL is not set');
  return postgres(env.databaseUrl, {
    // Supabase's connection pooler keeps no prepared statements and wants one query at a time.
    prepare: false, max_pipeline: 1,
    // Marks never cross the network unencrypted. Only a database on this same computer is reached without it.
    ssl: /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(env.databaseUrl).hostname) ? false : 'require',
    max: 5, idle_timeout: 20, connect_timeout: 15, onnotice: () => {},
    types: { numeric: { to: 1700, from: [1700], serialize: String, parse: Number } },
  });
};
type Client = ReturnType<typeof make>;
const keep = globalThis as unknown as { marksDb?: Client };

/** Connects on first use, so the site can be built before a database exists. */
export const db = (): Client => (keep.marksDb ??= make());
export type Tx = postgres.TransactionSql<{ numeric: number }>;
export type Sql = Client | Tx;
