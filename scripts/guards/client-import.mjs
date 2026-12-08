// Client-import guard: apps/* may not import server code, provider adapters, vendor SDKs or
// Node-only modules, and may not reference market-data provider hosts or secret env vars.
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import ts from 'typescript';
import { walk, rel, rootArg } from './lib.mjs';

const root = rootArg();
const appsDir = join(root, 'apps');
const ALLOWED_WORKSPACE = new Set(['@app/domain']);
const DENY = [/^@app\//, /^@nestjs\//, /^(ioredis|pg|bullmq|ws|pino|prom-client|jose|argon2)$/, /^node:/, /^(fs|path|crypto|child_process|net|tls)$/,
  /smartapi/i, /kiteconnect/i, /groww/i, /angel/i, /truedata/i, /globaldatafeeds/i];
const HOSTS = [/angelbroking\.com/i, /angelone\.in/i, /kite\.zerodha\.com/i, /kite\.trade/i, /api\.groww\.in/i, /nseindia\.com\/api/i, /bseindia\.com\/api/i];
const SECRET_ENV = /process\.env\.(?!EXPO_PUBLIC_)[A-Z_]+/;

let bad = 0;
const report = (f, m) => { bad++; console.error(`${rel(f)}: ${m}`); };
for (const f of walk(appsDir, ['.ts', '.tsx', '.js', '.jsx'])) {
  const text = readFileSync(f, 'utf8');
  const info = ts.preProcessFile(text, true, true);
  for (const { fileName: spec } of info.importedFiles) {
    if (spec.startsWith('.')) {
      const target = resolve(dirname(f), spec);
      if (!target.startsWith(appsDir)) report(f, `relative import escapes apps/: ${spec}`);
      continue;
    }
    if (ALLOWED_WORKSPACE.has(spec)) continue;
    if (DENY.some((r) => r.test(spec))) report(f, `forbidden import in client: ${spec}`);
  }
  for (const h of HOSTS) if (h.test(text)) report(f, `provider host referenced from client (${h.source}); go through our API`);
  if (SECRET_ENV.test(text)) report(f, 'non-public env var read in client (only EXPO_PUBLIC_* allowed)');
}
if (bad) process.exit(1);
console.log('client-import: clean');
