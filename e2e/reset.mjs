// Creates and empties the browser tests' own database.
import postgres from 'postgres';
import { migrate } from '../scripts/migrate.mjs';

const url = new URL(process.env.DATABASE_URL), name = url.pathname.slice(1);
if (!name.endsWith('_e2e_test')) throw new Error('Refusing to empty a database that is not the browser tests\' own.');
const admin = new URL(url); admin.pathname = '/postgres';
const a = postgres(admin.href, { onnotice: () => {} });
if (!(await a`select 1 from pg_database where datname = ${name}`).length) await a.unsafe(`create database ${name}`);
await a.end();
const s = postgres(url.href, { onnotice: () => {} }); await s.unsafe('drop schema if exists app cascade'); await s.end();
await migrate(url.href);
