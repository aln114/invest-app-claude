import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import pg from 'pg';
import { Money, type WireQuote } from '@app/domain';
import { loadAuth } from '@app/config';
import { createLogger, createMetrics } from '@app/observability';
import { ManualScheduler, MockProvider, RK } from '@app/provider';
import { createApi } from '../src/app.js';
import { DevOtpSender } from '../src/auth/otp-sender.js';
import { PiiCrypto } from '../src/auth/pii.js';
import { Ingest } from '../../workers/src/ingest.js';
import { syncInstruments } from '../../workers/src/instrument-master.js';
import { backfillCandles } from '../../workers/src/candles.js';

process.env.JWT_SECRET = randomBytes(32).toString('base64');
const quiet = createLogger('t', new Writable({ write(_c, _e, cb) { cb(); } }));
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
const url = process.env.TEST_REDIS_URL!;
const redis = new Redis(url);
const subs = [new Redis(url), new Redis(url)];
const now = new Date('2026-12-08T05:00:00Z');
let app: INestApplication; let base = ''; let ingest: Ingest; let sch: ManualScheduler;
type Mover = WireQuote & { name: string; symbol: string };
interface Movers { items: Mover[] }
interface QuoteResp { instrument: { key: string; name: string }; quote: WireQuote; depth: { bids: unknown[]; source: string; asOf: string } }
interface Candles { candles: { ts: string }[]; source: string | null }
interface Search { items: { key: string }[] }
interface Status { status: string; orderEntry?: boolean; source: string; stamp: string; holidaysVerified: boolean }
const get = async <T = Record<string, unknown>>(p: string) => { const r = await fetch(`${base}${p}`); return { status: r.status, body: await r.json() as T }; };

beforeAll(async () => {
  await redis.flushdb();
  sch = new ManualScheduler();
  const provider = new MockProvider({ scheduler: sch, speed: 100, startAtSec: 3600 });
  await syncInstruments(pool, provider);
  const universe = (await provider.getInstruments()).map((i) => i.key);
  await backfillCandles(pool, provider, ['NSE:RELIANCE'], quiet);
  ingest = new Ingest({ provider, redis: subs[0]!, redisSub: subs[1]!, log: quiet, pinned: universe, marketClock: () => provider.replayTime, depthRefreshMs: 200 });
  await ingest.start();
  sch.advance(20_000);
  await new Promise((r) => setTimeout(r, 500));
  app = await createApi({ pg: pool, redis, log: quiet, metrics: createMetrics('m'), auth: loadAuth().at('2026-12-08').value, otpSender: new DevOtpSender(),
    pii: new PiiCrypto(randomBytes(32).toString('base64'), randomBytes(32).toString('base64')), clock: { now: () => now } });
  await app.listen(0, '127.0.0.1');
  base = (await app.getUrl()).replace('[::1]', '127.0.0.1');
});
afterAll(async () => { await app.close(); await pool.end(); redis.disconnect(); subs.forEach((s) => s.disconnect()); });

describe('movers, quotes, candles, search', () => {
  it('gainers sorted by % change desc; losers asc; active by volume', async () => {
    const pctOf = (q: WireQuote) => Money.of(q.change).ratioTo(Money.of(q.prevClose)).toDecimal();
    const g = (await get<Movers>('/market/movers?type=gainers&limit=5')).body.items;
    const l = (await get<Movers>('/market/movers?type=losers&limit=5')).body.items;
    const a = (await get<Movers>('/market/movers?type=active&limit=5')).body.items;
    expect(g.length + l.length).toBeGreaterThan(0);
    for (let i = 1; i < g.length; i++) expect(pctOf(g[i - 1]!).gte(pctOf(g[i]!))).toBe(true);
    for (const q of g) expect(pctOf(q).gt(0)).toBe(true);
    for (let i = 1; i < l.length; i++) expect(pctOf(l[i - 1]!).lte(pctOf(l[i]!))).toBe(true);
    for (let i = 1; i < a.length; i++) expect(a[i - 1]!.volume).toBeGreaterThanOrEqual(a[i]!.volume);
    for (const q of [...g, ...l, ...a]) { expect(q.source).toBeTruthy(); expect(q.asOf).toBeTruthy(); expect(q.key.startsWith('IDX:')).toBe(false); }
    expect((await get('/market/movers?type=nope')).status).toBe(400);
  });

  it('quote has session OHLC, prev close, 52w range and top-5 depth with source + as-of', async () => {
    const r = (await get<QuoteResp>(`/quotes/${encodeURIComponent('NSE:RELIANCE')}`)).body;
    expect(r.instrument).toMatchObject({ key: 'NSE:RELIANCE', name: 'Reliance Industries' });
    const q = r.quote;
    expect(Money.of(q.ltp).minus(Money.of(q.change)).equals(Money.of(q.prevClose))).toBe(true);
    expect(Money.of(q.low!).lte(Money.of(q.ltp)) && Money.of(q.high!).gte(Money.of(q.ltp))).toBe(true);
    expect(q.week52High).toMatch(/^\d/);
    expect(r.depth.bids).toHaveLength(5);
    expect(r.depth.source).toBe('mock:synthetic-replay');
    expect((await get(`/quotes/${encodeURIComponent('NSE:NOPE')}`)).status).toBe(400);
  });

  it('movers skip unusable cache entries and list each company once (NSE preferred)', async () => {
    await redis.set(RK.quote('NSE:ITC'), JSON.stringify({ key: 'NSE:ITC', ltp: '400', change: '1', volume: 1, asOf: '2026-12-08T05:00:00.000Z', source: 'old' }));
    const r = await get<Movers>('/market/movers?type=active&limit=50');
    expect(r.status).toBe(200);
    const syms = r.body.items.map((i) => i.symbol);
    expect(new Set(syms).size).toBe(syms.length);
    expect(r.body.items.find((i) => i.symbol === 'RELIANCE')?.key).toBe('NSE:RELIANCE');
    expect(syms).not.toContain('ITC');
  });

  it('depth snapshots refresh for symbols users are watching', async () => {
    const before = (await get<QuoteResp>(`/quotes/${encodeURIComponent('NSE:TCS')}`)).body.depth.asOf;
    await redis.hset(RK.watchRefcount, 'NSE:TCS', '1');
    await redis.publish(RK.watchChanged, '1');
    sch.advance(30_000);
    await new Promise((r) => setTimeout(r, 800));
    const after = (await get<QuoteResp>(`/quotes/${encodeURIComponent('NSE:TCS')}`)).body.depth.asOf;
    expect(after > before).toBe(true);
  });

  it('candles: 1D is 1-minute bars of the latest session; 1W is bucketed; bad range 400', async () => {
    const d = (await get<Candles>(`/candles/${encodeURIComponent('NSE:RELIANCE')}?range=1D`)).body;
    expect(d.candles.length).toBeGreaterThan(30);
    const gaps = d.candles.slice(1).map((c, i) => Date.parse(c.ts) - Date.parse(d.candles[i]!.ts));
    expect(Math.min(...gaps)).toBe(60_000);
    expect(d.source).toBe('mock:synthetic-replay');
    const w = (await get<Candles>(`/candles/${encodeURIComponent('NSE:RELIANCE')}?range=1W`)).body;
    expect(w.candles.length).toBeGreaterThan(0);
    expect(w.candles.length).toBeLessThan(d.candles.length * 3);
    expect((await get(`/candles/${encodeURIComponent('NSE:RELIANCE')}?range=2D`)).status).toBe(400);
  });

  it('fuzzy search tolerates typos and matches names', async () => {
    const keys = async (q: string) => (await get<Search>(`/instruments?q=${encodeURIComponent(q)}`)).body.items.map((i) => i.key);
    expect((await keys('RELAINCE'))[0]).toMatch(/RELIANCE$/);
    expect(await keys('infosys')).toContain('NSE:INFY');
    expect((await keys('nifty bank'))[0]).toBe('IDX:NIFTY BANK');
  });

  it('app-config exposes the stale threshold and home indices; fundamentals say not available', async () => {
    expect((await get('/app-config')).body).toMatchObject({ staleAfterSec: 60, homeIndices: ['IDX:NIFTY 50', 'IDX:SENSEX', 'IDX:NIFTY BANK', 'IDX:NIFTY MIDCAP 100'] });
    expect((await get(`/instruments/${encodeURIComponent('NSE:TCS')}/fundamentals`)).body).toMatchObject({ available: false, reason: 'no_vendor' });
  });
});

describe('GET /market/status: correct badge for every session (M1 gate)', () => {
  const cases: [string, string, boolean | undefined][] = [
    ['2026-12-08T03:29:00Z', 'CLOSED', undefined],      // 08:59 IST
    ['2026-12-08T03:35:00Z', 'PRE_OPEN', true],         // 09:05 order entry
    ['2026-12-08T03:40:00Z', 'PRE_OPEN', false],        // 09:10 order matching
    ['2026-12-08T03:45:00Z', 'OPEN', undefined],        // 09:15
    ['2026-12-08T10:05:00Z', 'CLOSED', undefined],      // 15:35 closing gap
    ['2026-12-08T10:15:00Z', 'POST_CLOSE', undefined],  // 15:45
    ['2026-12-08T10:30:00Z', 'CLOSED', undefined],      // 16:00
    ['2026-12-12T05:00:00Z', 'CLOSED', undefined],      // Saturday
  ];
  beforeAll(async () => { await ingest.stop(); }); // ingest rewrites the market clock every second
  it.each(cases)('market clock %s -> %s', async (clock, status, orderEntry) => {
    await redis.hset(RK.feedState, 'marketClock', clock);
    const r = await get<Status>('/market/status');
    expect(r.body.status).toBe(status);
    if (orderEntry !== undefined) expect(r.body.orderEntry).toBe(orderEntry);
    expect(r.body.source).toBe('config/market_calendar.yaml');
    expect(r.body.stamp).toMatch(/^market_calendar@/);
    expect(r.body.holidaysVerified).toBe(false); // config/market_calendar.yaml: verified: false (D-010)
  });
});

