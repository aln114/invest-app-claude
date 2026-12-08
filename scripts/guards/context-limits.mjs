// Enforces the context-file size limits from the build prompt.
import { readFileSync } from 'node:fs';
const limits = { 'CLAUDE.md': 150, 'PROGRESS.md': 80 };
let bad = 0;
for (const [f, max] of Object.entries(limits)) {
  const n = readFileSync(f, 'utf8').split('\n').length;
  if (n > max) { console.error(`${f}: ${n} lines > ${max}`); bad++; }
}
process.exit(bad ? 1 : 0);
