// Copy guard: no banned promotional/advice words in any UI or notification string (en + hi).
// Scans: apps/** (code, i18n JSON, and rendered-screen .snap snapshots), services/*/src (push/email
// copy), packages/*/src.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { walk, rel, readYaml, rootArg } from './lib.mjs';

const root = rootArg();
const cfg = readYaml(join(process.cwd(), 'config/banned-copy.yaml'));
const norm = (s) => s.normalize('NFC').toLowerCase();
const en = cfg.en.map((w) => new RegExp(`(^|[^a-z])${norm(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s-]+/g, '[\\s-]*')}([^a-z]|$)`, 'i'));
const hi = cfg.hi.map((w) => norm(w));

const files = [
  ...walk(join(root, 'apps'), ['.ts', '.tsx', '.json', '.snap']),
  ...walk(join(root, 'services'), ['.ts', '.json']).filter((f) => f.includes('/src/')),
  ...walk(join(root, 'packages'), ['.ts', '.json']).filter((f) => f.includes('/src/')),
].filter((f) => !f.endsWith('package.json') && !f.endsWith('tsconfig.json'));

let hits = 0;
for (const f of files) {
  const lines = readFileSync(f, 'utf8').split('\n');
  lines.forEach((line, i) => {
    const l = norm(line);
    const bad = en.find((r) => r.test(l))?.source ?? hi.find((w) => l.includes(w));
    if (bad) { hits++; console.error(`${rel(f)}:${i + 1}: banned copy (${bad}) -> ${line.trim().slice(0, 120)}`); }
  });
}
if (hits) { console.error(`copy guard: ${hits} violation(s). Allowed labels: ${cfg.allowed_labels.en.join(', ')}`); process.exit(1); }
console.log(`copy guard: ${files.length} files clean`);
