#!/usr/bin/env node
// Applies db/migrations/*.sql in order, once each, inside a transaction; verifies checksums of
// already-applied files so a finished migration can never be edited silently.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import pg from 'pg';

const dir = process.env.MIGRATIONS_DIR ?? 'db/migrations';
const url = process.env.DATABASE_URL ?? 'postgres://app:app@localhost:5432/app';
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Map((await client.query('SELECT name, sha256 FROM schema_migrations')).rows.map((r) => [r.name, r.sha256]));
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    const sql = readFileSync(`${dir}/${f}`, 'utf8');
    const sha = createHash('sha256').update(sql).digest('hex');
    if (done.has(f)) {
      if (done.get(f) !== sha) throw new Error(`migration ${f} changed after it was applied; add a new migration instead`);
      continue;
    }
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(name, sha256) VALUES ($1, $2)', [f, sha]);
      await client.query('COMMIT');
      console.log(JSON.stringify({ level: 'info', event: 'migration_applied', migration: f }));
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    }
  }
} finally {
  await client.end();
}
