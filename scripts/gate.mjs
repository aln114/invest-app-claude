#!/usr/bin/env node
// `pnpm gate`: runs every guard, typecheck and test suite. Exit 0 only if all pass.
// Usage: node scripts/gate.mjs [--only <group>] [--skip-e2e is NOT supported: e2e is part of the gate]
import { spawnSync } from 'node:child_process';

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;

/** @type {{group:string,name:string,cmd:string,when?:()=>boolean}[]} */
const steps = [
  { group: 'guards', name: 'context-file limits', cmd: 'node scripts/guards/context-limits.mjs' },
  { group: 'guards', name: 'eslint (no-float-money, client imports)', cmd: 'pnpm -s lint' },
  { group: 'guards', name: 'copy guard (en+hi)', cmd: 'node scripts/guards/copy-guard.mjs' },
  { group: 'guards', name: 'no-literals (domain/charges, domain/tax)', cmd: 'node scripts/guards/no-literals.mjs' },
  { group: 'guards', name: 'client-import guard', cmd: 'node scripts/guards/client-import.mjs' },
  { group: 'guards', name: 'gitleaks (working tree)', cmd: 'gitleaks dir . --no-banner --redact --config .gitleaks.toml' },
  { group: 'guards', name: 'gitleaks (history)', cmd: 'gitleaks git . --no-banner --redact --config .gitleaks.toml', when: () => spawnSync('git', ['rev-parse', 'HEAD']).status === 0 },
  { group: 'build', name: 'typecheck + build', cmd: 'pnpm -s build' },
  { group: 'build', name: 'typecheck tests + scripts', cmd: 'pnpm -s tsc -p tsconfig.json' },
  { group: 'build', name: 'typecheck app (Expo)', cmd: 'pnpm -s --filter @app/mobile typecheck' },
  { group: 'tests', name: 'unit/golden/property/contract/guard-plant/compliance', cmd: 'pnpm -s vitest run --reporter=dot' },
  { group: 'tests', name: 'app unit + screen tests (jest-expo)', cmd: 'pnpm -s --filter @app/mobile test --silent' },
  { group: 'e2e', name: 'replay e2e (Postgres + Redis)', cmd: 'pnpm -s vitest run --config vitest.e2e.config.ts --reporter=dot' },
  { group: 'e2e', name: 'app e2e: tick-to-screen p95 < 1 s, stale badge at 60 s', cmd: 'pnpm -s --filter @app/mobile test:e2e' },
];

const results = [];
for (const s of steps) {
  if (only && s.group !== only) continue;
  if (s.when && !s.when()) { results.push({ ...s, status: 'n/a (not yet present)', ms: 0 }); continue; }
  const t0 = Date.now();
  process.stdout.write(`\n▶ [${s.group}] ${s.name}\n`);
  const r = spawnSync(s.cmd, { shell: true, stdio: 'inherit', env: { ...process.env, FORCE_COLOR: '0' } });
  results.push({ ...s, status: r.status === 0 ? 'PASS' : `FAIL (exit ${r.status})`, ms: Date.now() - t0 });
  if (r.status !== 0) break; // fix from the first failure
}

const failed = results.some((r) => r.status.startsWith('FAIL'));
console.log('\n=== GATE SUMMARY ===');
for (const r of results) console.log(`${r.status.padEnd(22)} ${String(r.ms).padStart(6)} ms  [${r.group}] ${r.name}`);
console.log(failed ? 'GATE: RED' : 'GATE: GREEN');
process.exit(failed ? 1 : 0);
