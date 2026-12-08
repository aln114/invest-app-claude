import { readdirSync, statSync, readFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from 'yaml';

export function walk(dir, exts, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e === 'dist' || (e.startsWith('.') && e !== '__snapshots__')) continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, exts, out);
    else if (exts.some((x) => p.endsWith(x))) out.push(p);
  }
  return out;
}
export const rel = (p) => relative(process.cwd(), p);
export const readYaml = (p) => parse(readFileSync(p, 'utf8'));
/** CLI: `--root <dir>` lets tests point a guard at a planted fixture tree. */
export const rootArg = () => (process.argv.includes('--root') ? process.argv[process.argv.indexOf('--root') + 1] : process.cwd());
