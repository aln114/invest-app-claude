/** Review fixes 3, 4, 11: 52-week range extends on breakouts; session OHLC resets on a new IST day; candle writes retry. */
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { Writable } from 'node:stream';
import { Redis } from 'ioredis';
import type pg from 'pg';
import { createLogger } from '@app/observability';
import { RK, type MarketDataProvider, type Quote, type Tick, type TickMsg } from '@app/provider';
import { Ingest } from '../src/ingest.js';
import { CandleWriter } from '../src/candles.js';

const quiet = createLogger('t', new Writable({ write(_c, _e, cb) { cb(); } }));
const url = process.env.TEST_REDIS_URL!;
const conns: Redis[] = [];
const stops: (() => Promise<void>)[] = [];
// Always stop ingests, even when an assertion fails: a stray ingest would interfere with later e2e files.
afterEach(async () => { while (stops.length) await stops.pop()!(); });
afterAll(() => conns.forEach((c) => c.disconnect()));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function fakeProvider() {
  let push: ((t: Tick) => void) | null = null;
  const quote: Quote = { key: 'NSE:X', ltp: '100', open: '99', high: '101', low: '98', prevClose: '99', change: '1', volume: 1, week52Low: '50', week52High: '102', depth: null, source: 'test', asOf: new Date().toISOString() };
  const p: MarketDataProvider = {
    id: 'fake',
    connectStream: (_k, onTick, hooks) => { push = onTick; hooks?.onStatus?.('connected'); return { setSymbols: () => undefined, close: () => undefined }; },
    getQuote: () => Promise.resolve(quote),
    getHistorical: () => Promise.resolve([]),
    getInstruments: () => Promise.resolve([{ key: 'NSE:X', token: '1', symbol: 'X', name: 'X', exchange: 'NSE', segment: 'EQ', isin: null, lotSize: 1, tickSize: '0.05', sector: null, source: 'test', asOf: '' }]),
    getIndices: () => Promise.resolve([]),
  };
  return { p, tick: (ltp: string, change: string, asOf: string) => push!({ key: 'NSE:X', ltp, change, volume: 10, bid: null, ask: null, exchangeTs: asOf, source: 'test', asOf }) };
}

describe('ingest session state', () => {
  it('extends the 52-week range on a breakout and resets OHLC on a new IST day', async () => {
    const r = new Redis(url); conns.push(r); await r.flushdb();
    const [a, b] = [new Redis(url), new Redis(url)]; conns.push(a, b);
    const f = fakeProvider();
    let clock = new Date('2026-12-08T05:00:00Z');
    const ing = new Ingest({ provider: f.p, redis: a, redisSub: b, log: quiet, pinned: ['NSE:X'], marketClock: () => clock });
    await ing.start();
    stops.push(() => ing.stop());
    const read = async () => JSON.parse((await r.get(RK.quote('NSE:X')))!) as TickMsg;
    const later = (s: number) => new Date(Date.now() + s * 1000).toISOString(); // newer than the start snapshot
    f.tick('105.00', '6.00', later(1));
    await sleep(100);
    expect(await read()).toMatchObject({ ltp: '105.00', week52High: '105.00', high: '105.00' });
    // next IST day, and the stock closes exactly at its previous close (prev close unchanged)
    clock = new Date('2026-12-09T04:00:00Z');
    f.tick('99.00', '0', later(2));
    await sleep(100);
    expect(await read()).toMatchObject({ open: '99.00', high: '99.00', low: '99.00', week52High: '105.00' });
  });
});

describe('candle writer durability', () => {
  it('re-queues rows when the database write fails, and writes them on the next flush', async () => {
    const query = vi.fn().mockRejectedValueOnce(new Error('db down')).mockResolvedValue({ rows: [] });
    const w = new CandleWriter({ query } as unknown as pg.Pool, quiet);
    const t = (asOf: string, ltp: string): Tick => ({ key: 'NSE:X', ltp, change: '0', volume: 1, bid: null, ask: null, exchangeTs: asOf, source: 's', asOf });
    w.onTick(t('2026-12-08T04:00:05.000Z', '10.00'));
    w.onTick(t('2026-12-08T04:01:05.000Z', '11.00')); // closes the 04:00 minute
    await expect(w.flush()).rejects.toThrow('db down');
    expect(await w.flush()).toBe(2);
    const params = query.mock.calls[1]![1] as unknown[];
    expect(params.filter((v) => v === '2026-12-08T04:00:00.000Z' || v === '2026-12-08T04:01:00.000Z')).toHaveLength(2);
  });
});
