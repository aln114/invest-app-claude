import { afterAll, describe, expect, it } from 'vitest';
import { Writable } from 'node:stream';
import pg from 'pg';
import { createLogger } from '@app/observability';
import type { Tick } from '@app/provider';
import { CandleWriter } from '../src/candles.js';
import { syncInstruments } from '../src/instrument-master.js';
import { MockProvider } from '@app/provider';

const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
afterAll(() => pool.end());
const quiet = createLogger('t', new Writable({ write(_c, _e, cb) { cb(); } }));
const tick = (asOf: string, ltp: string, volume: number): Tick => ({ key: 'NSE:ITC', ltp, change: '0', volume, bid: null, ask: null, exchangeTs: asOf, source: 'test', asOf });

describe('CandleWriter', () => {
  it('builds 1-minute OHLC with per-minute volume and upserts the live minute', async () => {
    await syncInstruments(pool, new MockProvider());
    await pool.query(`DELETE FROM candles_1m WHERE key='NSE:ITC'`);
    const w = new CandleWriter(pool, quiet);
    w.onTick(tick('2026-12-08T04:00:05.000Z', '410.00', 1000));
    w.onTick(tick('2026-12-08T04:00:20.000Z', '411.50', 1300));
    w.onTick(tick('2026-12-08T04:00:40.000Z', '409.75', 1450));
    w.onTick(tick('2026-12-08T04:00:30.000Z', '999.00', 1460)); // same minute, arrives late but valid minute
    await w.flush();
    w.onTick(tick('2026-12-08T04:01:02.000Z', '410.10', 1500));
    w.onTick(tick('2026-12-08T03:59:59.000Z', '1.00', 1501)); // older minute: ignored
    await w.flush();
    const { rows } = await pool.query<{ ts: Date; open: string; high: string; low: string; close: string; volume: string }>(
      `SELECT ts, open::text, high::text, low::text, close::text, volume FROM candles_1m WHERE key='NSE:ITC' ORDER BY ts`);
    expect(rows.map((r) => [r.ts.toISOString(), r.open, r.high, r.low, r.close, String(r.volume)])).toEqual([
      ['2026-12-08T04:00:00.000Z', '410.0000', '999.0000', '409.7500', '999.0000', '460'],
      ['2026-12-08T04:01:00.000Z', '410.1000', '410.1000', '410.1000', '410.1000', '40'],
    ]);
  });
});
