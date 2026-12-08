import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, appendFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const run = (env: Record<string, string> = {}) =>
  spawnSync('node', ['scripts/migrate.mjs'], { encoding: 'utf8', env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL!, ...env } });

describe('migration runner (review finding 8)', () => {
  it('a second run is a no-op', () => {
    const r = run();
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
  });
  it('refuses an applied migration whose content changed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mig-'));
    try {
      cpSync('db/migrations', dir, { recursive: true });
      appendFileSync(join(dir, '0001_core.sql'), '\n-- edited after apply\n');
      const r = run({ MIGRATIONS_DIR: dir });
      expect(r.status).not.toBe(0);
      expect(r.stderr).toMatch(/changed after it was applied/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
