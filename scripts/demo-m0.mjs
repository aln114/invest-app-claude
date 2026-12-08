#!/usr/bin/env node
// M0 scripted demo on mock replay: api + gateway + workers at 10x with a reconnect, a test client,
// and the health/instrument endpoints. Prints a summary; exits non-zero if any check fails.
import { spawn, execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../services/gateway/package.json', import.meta.url));
const WebSocket = require('ws');

execSync('bash scripts/services-up.sh', { stdio: 'ignore' });
execSync('node scripts/migrate.mjs', { stdio: 'inherit' });
execSync('redis-cli flushdb', { stdio: 'ignore' });
const env = { ...process.env, MARKET_PROVIDER: 'mock', OTP_SENDER: 'dev', REPLAY_SPEED: '10', REPLAY_SCENARIO: 'reconnect', REPLAY_START_AT_SEC: '1800',
  JWT_SECRET: randomBytes(32).toString('base64'), PII_HMAC_KEY: randomBytes(32).toString('base64'), PII_ENC_KEY: randomBytes(32).toString('base64'),
  API_PORT: '3100', GATEWAY_PORT: '3101', GATEWAY_METRICS_PORT: '9191' };
const procs = ['workers', 'gateway', 'api'].map((s) => spawn('node', [`services/${s}/dist/main.js`], { env, stdio: ['ignore', 'ignore', 'inherit'] }));
const stop = () => procs.forEach((p) => p.kill('SIGTERM'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const check = (name, ok, detail) => { checks.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
try {
  await sleep(2500);
  const ws = new WebSocket('ws://127.0.0.1:3101');
  const got = [];
  ws.on('message', (d) => got.push({ at: Date.now(), m: JSON.parse(String(d)) }));
  await new Promise((r) => ws.once('open', r));
  ws.send(JSON.stringify({ op: 'sub', keys: ['NSE:RELIANCE', 'NSE:TCS', 'NSE:HDFCBANK', 'IDX:NIFTY 50', 'IDX:SENSEX'] }));
  await sleep(15000);
  ws.close();
  const quotes = got.flatMap(({ at, m }) => (m.type === 'batch' ? m.quotes.map((q) => ({ at, q })) : []));
  const lat = quotes.map((x) => x.at - Date.parse(x.q.asOf)).sort((a, b) => a - b);
  const p95 = lat[Math.floor(lat.length * 0.95)] ?? Infinity;
  check('ticks stream to a test client', quotes.length > 50, `${quotes.length} quotes in 15 s`);
  check('every quote has source + as-of', quotes.every((x) => x.q.source && x.q.asOf), quotes[0]?.q.source);
  check('tick-to-client p95 < 1 s', p95 < 1000, `${p95} ms`);
  check('reconnect gap fill delivered snapshots', quotes.some((x) => x.q.snapshot), 'scenario reconnect @10 s');
  const badges = [...new Set(got.filter((x) => x.m.type === 'feed').map((x) => x.m.badge))];
  check('feed badge received', badges.includes('LIVE'), badges.join(','));
  const health = await (await fetch('http://127.0.0.1:3100/health/feed')).json();
  check('/health/feed', ['LIVE', 'DELAYED', 'CLOSED'].includes(health.badge), `${health.badge}, session ${health.session}, provider ${health.provider}`);
  const inst = await (await fetch('http://127.0.0.1:3100/instruments?q=nifty')).json();
  check('instrument master loaded on start', inst.items.length >= 3, inst.items.map((i) => i.key).join(', '));
  const metrics = await (await fetch('http://127.0.0.1:9191/metrics')).text();
  check('gateway metrics exposed', /tick_lag_ms_count\{[^}]*stage="gateway_send"/.test(metrics));
} finally {
  stop();
}
const ok = checks.every(Boolean);
console.log(ok ? 'DEMO: PASS' : 'DEMO: FAIL');
process.exit(ok ? 0 : 1);
