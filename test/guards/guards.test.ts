/**
 * Every guard is proven on a planted violation. Script guards run against a temp tree
 * (--root); the ESLint money rule is planted inside a real package so the repo config is tested.
 */
import { describe, expect, it, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { ESLint } from 'eslint';

const repo = process.cwd();
const tmps: string[] = [];
afterEach(() => { while (tmps.length) rmSync(tmps.pop()!, { recursive: true, force: true }); });

function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'guard-'));
  tmps.push(root);
  for (const [p, c] of Object.entries(files)) { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), c); }
  return root;
}
const run = (script: string, root: string) => spawnSync('node', [`scripts/guards/${script}`, '--root', root], { cwd: repo, encoding: 'utf8' });

const CLEAN_DOMAIN = { 'packages/domain/src/charges/x.ts': 'export const k = 0;\n', 'packages/domain/src/tax/y.ts': "export const key = 'stcg';\n" };

describe('copy guard', () => {
  it('passes clean copy', () => {
    expect(run('copy-guard.mjs', tree({ 'apps/mobile/src/i18n/en.json': '{"label":"Top-scored"}' })).status).toBe(0);
  });
  it.each([
    ['en phrase', 'apps/mobile/src/i18n/en.json', '{"cta":"Buy Now!"}'],
    ['en hyphen variant', 'apps/mobile/src/x.ts', "export const s = 'A sure-shot pick';\n"],
    ['en spacing variant', 'apps/mobile/src/x.ts', "export const s = 'target   price';\n"],
    ['hi Devanagari', 'apps/mobile/src/i18n/hi.json', '{"cta":"अभी खरीदें"}'],
    ['hi transliteration', 'apps/mobile/src/i18n/hi.json', '{"t":"मल्टीबैगर स्टॉक"}'],
    ['push copy in a service', 'services/workers/src/push.ts', "export const t = 'Guaranteed returns';\n"],
    ['rendered screen snapshot', 'apps/mobile/test/__snapshots__/home.test.tsx.snap', '<Text>\n  Multibagger pick\n</Text>\n'],
  ])('catches %s', (_n, path, content) => {
    const r = run('copy-guard.mjs', tree({ [path]: content }));
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/banned copy/);
  });
});

describe('no-literals guard (domain/charges, domain/tax)', () => {
  it('passes when rates come from config', () => {
    expect(run('no-literals.mjs', tree(CLEAN_DOMAIN)).status).toBe(0);
  });
  it.each([
    ['numeric rate', 'packages/domain/src/charges/stt.ts', 'export const STT = 0.001;\n'],
    ['decimal string', 'packages/domain/src/charges/gst.ts', "export const GST = '18';\n"],
    ['percent string', 'packages/domain/src/tax/rate.ts', "export const r = '12.5%';\n"],
    ['date literal', 'packages/domain/src/tax/date.ts', "export const d = '2018-01-31';\n"],
    ['holding period', 'packages/domain/src/tax/hold.ts', 'export const months = 12;\n'],
  ])('catches %s', (_n, path, content) => {
    const r = run('no-literals.mjs', tree({ ...CLEAN_DOMAIN, [path]: content }));
    expect(r.status).toBe(1);
  });
  it('fails if a guarded directory disappears', () => {
    expect(run('no-literals.mjs', tree({ 'packages/domain/src/tax/y.ts': '' })).status).toBe(1);
  });
});

describe('client-import guard', () => {
  it('passes allowed imports', () => {
    expect(run('client-import.mjs', tree({ 'apps/mobile/src/a.ts': "import { Money } from '@app/domain';\nimport x from 'react';\nconst u = process.env.EXPO_PUBLIC_API_URL;\n" })).status).toBe(0);
  });
  it.each([
    ['provider package', "import { MockProvider } from '@app/provider';\n"],
    ['server service via relative path', "import '../../../services/api/src/main';\n"],
    ['vendor SDK', "import { SmartAPI } from 'smartapi-javascript';\n"],
    ['node-only module', "import { readFileSync } from 'node:fs';\n"],
    ['redis client', "import Redis from 'ioredis';\n"],
    ['provider host', "fetch('https://apiconnect.angelbroking.com/rest/quote');\n"],
    ['secret env var', 'const k = process.env.SMARTAPI_KEY;\n'],
  ])('catches %s', (_n, content) => {
    const r = run('client-import.mjs', tree({ 'apps/mobile/src/a.ts': content }));
    expect(r.status).toBe(1);
  });
});

describe('gitleaks', () => {
  const gl = (root: string) => spawnSync('gitleaks', ['dir', root, '--no-banner', '--redact', '--config', join(repo, '.gitleaks.toml')], { encoding: 'utf8' });
  it('passes a clean tree', () => {
    expect(gl(tree({ 'a.ts': "export const symbol = 'RELIANCE';\n" })).status).toBe(0);
  });
  it.each([
    ['GitHub token', () => `const t = '${'ghp_'}${'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'}';`],
    ['PAN', () => `const holder = { pan: '${'ABCPE'}${'1234'}F' };`],
    ['labelled Indian mobile', () => `const user = { phone: '${'98765'}${'43210'}' };`],
    ['OTP value', () => `log('otp: ${'4829'}13')`],
    ['personal email', () => `const e = 'ravi${'@'}gmail.com';`],
    ['broker key', () => `SMARTAPI_API_KEY = '${'aB3dE5'}${'gH7jK9mN'}'`],
  ])('catches %s', (_n, make) => {
    expect(gl(tree({ 'leak.ts': `${make()}\n` })).status).toBe(1);
  });
});

describe('ESLint local/no-float-money via the repo config', () => {
  const planted = join(repo, 'packages/domain/src/__planted_guard_test__.ts');
  afterEach(() => rmSync(planted, { force: true }));
  async function lint(code: string) {
    writeFileSync(planted, code);
    const eslint = new ESLint({ cwd: repo });
    const [res] = await eslint.lintFiles([planted]);
    return res!.messages.filter((m) => m.ruleId === 'local/no-float-money');
  }
  it('accepts Money methods', async () => {
    expect(await lint("import { Money } from './money.js';\nexport const t = Money.of('1').plus(Money.of('2'));\n")).toHaveLength(0);
  });
  it.each([
    ['+ on Money', "import { Money } from './money.js';\nconst a = Money.of('1');\n// @ts-expect-error\nexport const t = a + a;\n"],
    ['< on Money', "import { Money } from './money.js';\nconst a = Money.of('1');\n// @ts-expect-error\nexport const t = a < a;\n"],
    ['Number() on a price', 'export function f(o: { ltp: string }) { return Number(o.ltp); }\n'],
    ['parseFloat on a price', 'export const f = (closePrice: string) => parseFloat(closePrice);\n'],
    ['unary + on a price', 'export const f = (price: string) => +price;\n'],
    ['money field typed number', 'export interface Tick { ltp: number; volume: number }\n'],
    ['money param typed number', 'export function charge(brokerage: number) { return brokerage; }\n'],
    ['Number() on a change', 'export const f = (q: { change: string }) => Number(q.change);\n'],
    ['index value typed number', 'export interface IndexTile { value: number }\n'],
  ])('catches %s', async (_n, code) => {
    expect((await lint(code)).length).toBeGreaterThan(0);
  });
});
