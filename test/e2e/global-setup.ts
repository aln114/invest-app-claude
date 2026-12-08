// Fresh test database (schema reset + all migrations) and an isolated Redis DB for every e2e run.
import { execFileSync } from 'node:child_process';
import pg from 'pg';

export const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://app:app@localhost:5432/app_test';
export const TEST_REDIS = process.env.TEST_REDIS_URL ?? `${process.env.REDIS_URL ?? 'redis://localhost:6379'}/15`;

export default async function setup() {
  const c = new pg.Client({ connectionString: TEST_DB });
  try {
    await c.connect();
  } catch (e) {
    throw new Error(`e2e needs Postgres + Redis: run \`pnpm services:up\` (${(e as Error).message})`);
  }
  await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await c.end();
  execFileSync('node', ['scripts/migrate.mjs'], { env: { ...process.env, DATABASE_URL: TEST_DB }, stdio: 'inherit' });
  process.env.TEST_DATABASE_URL = TEST_DB;
  process.env.TEST_REDIS_URL = TEST_REDIS;
}
