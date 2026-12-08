/* Starts real api + gateway + workers (built dist) on the mock replay for the app e2e. */
const { execFileSync, spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const pg = require('pg');

const repo = path.resolve(__dirname, '../..');
const DB = process.env.TEST_DATABASE_URL ?? 'postgres://app:app@localhost:5432/app_test';
const REDIS = process.env.TEST_REDIS_URL ?? `${process.env.REDIS_URL ?? 'redis://localhost:6379'}/15`;
const PORTS = { api: 3212, gateway: 3211 };

async function waitFor(fn, ms, what) {
  const end = Date.now() + ms;
  for (;;) {
    try { if (await fn()) return; } catch { /* not yet */ }
    if (Date.now() > end) throw new Error(`timeout waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

module.exports = async () => {
  const c = new pg.Client({ connectionString: DB });
  await c.connect();
  await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await c.end();
  execFileSync('node', ['scripts/migrate.mjs'], { cwd: repo, env: { ...process.env, DATABASE_URL: DB }, stdio: 'ignore' });
  const env = {
    ...process.env, NODE_ENV: 'test', DATABASE_URL: DB, REDIS_URL: REDIS, MARKET_PROVIDER: 'mock', OTP_SENDER: 'dev',
    REPLAY_SPEED: '10', REPLAY_SCENARIO: 'e2e', REPLAY_START_AT_SEC: '1800',
    JWT_SECRET: randomBytes(32).toString('base64'), PII_HMAC_KEY: randomBytes(32).toString('base64'), PII_ENC_KEY: randomBytes(32).toString('base64'),
    API_PORT: String(PORTS.api), GATEWAY_PORT: String(PORTS.gateway), API_METRICS_PORT: '9212', GATEWAY_METRICS_PORT: '9211', WORKERS_METRICS_PORT: '9213',
  };
  // fresh Redis DB for this run
  const flush = spawn('node', ['-e', `const R=require(${JSON.stringify(require.resolve('ioredis', { paths: [path.join(repo, 'services/gateway')] }))});const r=new R(${JSON.stringify(REDIS)});r.flushdb().then(()=>r.quit())`], { stdio: 'ignore' });
  await new Promise((r) => flush.on('exit', r));
  globalThis.__E2E_PROCS__ = ['workers', 'gateway', 'api'].map((s) => spawn('node', [`services/${s}/dist/main.js`], { cwd: repo, env, stdio: ['ignore', 'ignore', 'inherit'] }));
  const api = `http://127.0.0.1:${PORTS.api}`;
  await waitFor(async () => (await fetch(`${api}/health/live`)).ok, 60_000, 'api');
  await waitFor(async () => Boolean((await (await fetch(`${api}/health/feed`)).json()).heartbeatAt), 120_000, 'feed heartbeat');
  process.env.EXPO_PUBLIC_E2E_API_URL = api;
  process.env.EXPO_PUBLIC_E2E_WS_URL = `ws://127.0.0.1:${PORTS.gateway}`;
};
