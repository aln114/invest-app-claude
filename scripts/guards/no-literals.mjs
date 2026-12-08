// No-literals guard: packages/domain/src/{charges,tax} must take every rate, threshold and date
// from /config. Allowed literals: 0, 1, empty string, and identifiers/keys (non-numeric strings).
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { walk, rel, rootArg } from './lib.mjs';

const root = rootArg();
const dirs = ['packages/domain/src/charges', 'packages/domain/src/tax'].map((d) => join(root, d));
let bad = 0;
for (const d of dirs) {
  if (!existsSync(d)) { console.error(`no-literals: required directory missing: ${rel(d)}`); bad++; }
}
const NUMERIC_STRING = /^\s*-?\d+(\.\d+)?\s*%?\s*$/;
const DATE_STRING = /^\d{4}-\d{2}-\d{2}/;
for (const f of dirs.flatMap((d) => walk(d, ['.ts']))) {
  const sf = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true);
  const visit = (n) => {
    let msg = null;
    if (ts.isNumericLiteral(n) || ts.isBigIntLiteral(n)) {
      const v = n.text.replace(/n$/, '');
      if (v !== '0' && v !== '1') msg = `numeric literal ${n.text}`;
    } else if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && (NUMERIC_STRING.test(n.text) || DATE_STRING.test(n.text))) {
      msg = `rate/date-like string literal "${n.text}"`;
    }
    if (msg) {
      const { line } = sf.getLineAndCharacterOfPosition(n.getStart());
      console.error(`${rel(f)}:${line + 1}: ${msg}: read it from /config instead`);
      bad++;
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}
if (bad) process.exit(1);
console.log('no-literals: clean');
