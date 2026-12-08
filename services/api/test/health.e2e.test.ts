import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import pg from 'pg';
import { loadAuth } from '@app/config';
import { createLogger, createMetrics } from '@app/observability';
import { MockProvider, RK } from '@app/provider';
import { createApi } from '../src/app.js';
import { DevOtpSender } from '../src/auth/otp-sender.js';
import { PiiCrypto } from '../src/auth/pii.js';
import { syncInstruments } from '../../workers/src/instrument-master.js';

process.env.JWT_SECRET = randomBytes(32).toString('base64');
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
const redis = new Redis(process.env.TEST_REDIS_URL!);
let app: INestApplication; let base = '';
const get = async (p: string) => { const r = await fetch(`${base}${p}`); return { status: r.status, body: (r.headers.get('content-type') ?? '').includes('json') ? await r.json() as Record<string, unknown> : await r.text() }; };

beforeAll(async () => {
  await redis.flushdb();
  await syncInstruments(pool, new MockProvider());
  app = await createApi({ pg: pool, redis, log: createLogger('t', new Writable({ write(_c, _e, cb) { cb(); } })), metrics: createMetrics('api-test'),
    auth: loadAuth().at('2026-12-08').value, otpSender: new DevOtpSender(), pii: new PiiCrypto(randomBytes(32).toString('base64'), randomBytes(32).toString('base64')) });
  await app.listen(0, '127.0.0.1');
  base = (await app.getUrl()).replace('[::1]', '127.0.0.1');
});
afterAll(async () => { await app.close(); await pool.end(); redis.disconnect(); });

describe('/health/feed drives the Live/Delayed/Closed badge', () => {
  const inSession = '2026-12-08T05:00:00.000Z'; // 10:30 IST Tue
  it('LIVE with a fresh heartbeat in session', async () => {
    await redis.hset(RK.feedState, { provider: 'mock', status: 'connected', marketClock: inSession, heartbeatAt: new Date().toISOString() });
    const r = await get('/health/feed');
    expect(r.body).toMatchObject({ badge: 'LIVE', session: 'OPEN', provider: 'mock', staleAfterSec: 60 });
    expect((r.body as { config: string[] }).config[0]).toMatch(/^market_calendar@2026-01-01#/);
  });
  it('DELAYED when the heartbeat is older than 60 s', async () => {
    await redis.hset(RK.feedState, { heartbeatAt: new Date(Date.now() - 61_000).toISOString() });
    expect((await get('/health/feed')).body).toMatchObject({ badge: 'DELAYED' });
  });
  it('CLOSED outside market hours', async () => {
    await redis.hset(RK.feedState, { marketClock: '2026-12-08T14:00:00.000Z' });
    expect((await get('/health/feed')).body).toMatchObject({ badge: 'CLOSED', session: 'CLOSED' });
  });
});

describe('metrics + instruments', () => {
  it('/metrics is not served on the public API port', async () => {
    expect((await get('/metrics')).status).toBe(404);
  });
  it('no CORS for browsers unless CORS_ORIGINS lists them', async () => {
    const r = await fetch(`${base}/app-config`, { headers: { origin: 'https://evil.example' } });
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
  });
  it('repeated query params are a 400, not a 500', async () => {
    expect((await get('/instruments?q=a&q=b')).status).toBe(400);
  });
  it('/instruments finds by symbol or name with source + as-of', async () => {
    const r = await get('/instruments?q=infos');
    const items = (r.body as { items: { key: string; source: string; asOf: string; tickSize: string }[] }).items;
    expect(items[0]).toMatchObject({ key: 'NSE:INFY', source: 'mock:synthetic-replay', tickSize: '0.0500' });
    expect(items[0]!.asOf).toBeTruthy();
    expect(((await get('/instruments?q=rel')).body as { items: { key: string }[] }).items.map((i) => i.key)).toEqual(['NSE:RELIANCE', 'BSE:RELIANCE']);
    expect((await get('/instruments?limit=1000')).status).toBe(400);
  });
});
