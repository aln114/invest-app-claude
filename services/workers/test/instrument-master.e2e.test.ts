import { afterAll, describe, expect, it } from 'vitest';
import { Writable } from 'node:stream';
import pg from 'pg';
import { Redis } from 'ioredis';
import { QueueEvents } from 'bullmq';
import { createLogger } from '@app/observability';
import { MockProvider } from '@app/provider';
import { IM_QUEUE, startInstrumentMasterScheduler, syncInstruments } from '../src/instrument-master.js';

const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
afterAll(() => pool.end());
const quiet = createLogger('t', new Writable({ write(_c, _e, cb) { cb(); } }));

describe('instrument master', () => {
  it('upserts every instrument with source + as_of, idempotently', async () => {
    const p = new MockProvider();
    const a = await syncInstruments(pool, p);
    const b = await syncInstruments(pool, p);
    expect(a.upserted).toBe(26);
    expect(b).toEqual({ upserted: 26, deactivated: 0 });
    const { rows } = await pool.query<{ n: string; tick: string; src: string }>(`SELECT count(*) n, min(tick_size)::text tick, min(source) src FROM instruments WHERE active`);
    expect(rows[0]).toEqual({ n: '26', tick: '0.0100', src: 'mock:synthetic-replay' });
  });

  it('deactivates instruments the feed no longer lists (never deletes)', async () => {
    await pool.query(`INSERT INTO instruments(key, token, symbol, name, exchange, segment, lot_size, tick_size, source, as_of) VALUES ('NSE:OLDCO','1','OLDCO','Old Co','NSE','EQ',1,0.05,'test',now()) ON CONFLICT DO NOTHING`);
    const r = await syncInstruments(pool, new MockProvider());
    expect(r.deactivated).toBe(1);
    const { rows } = await pool.query<{ active: boolean }>(`SELECT active FROM instruments WHERE key='NSE:OLDCO'`);
    expect(rows[0]!.active).toBe(false);
  });

  it('is scheduled daily at 08:00 IST and runs on start', async () => {
    const url = process.env.TEST_REDIS_URL!;
    const r = new Redis(url); await r.flushdb(); r.disconnect();
    await pool.query(`DELETE FROM instruments WHERE key <> 'NSE:OLDCO'`);
    const events = new QueueEvents(IM_QUEUE, { connection: { url } });
    await events.waitUntilReady();
    const done = new Promise<void>((res) => events.once('completed', () => res()));
    const im = await startInstrumentMasterScheduler({ provider: new MockProvider(), redisUrl: url, databaseUrl: process.env.TEST_DATABASE_URL!, log: quiet });
    try {
      const schedulers = await im.queue.getJobSchedulers();
      expect(schedulers).toHaveLength(1);
      expect(schedulers[0]).toMatchObject({ pattern: '0 8 * * *', tz: 'Asia/Kolkata' });
      // next run is 08:00 IST = 02:30 UTC
      expect(new Date(Number(schedulers[0]!.next)).toISOString()).toMatch(/T02:30:00\.000Z$/);
      await done;
      const { rows } = await pool.query<{ n: string }>(`SELECT count(*) n FROM instruments WHERE active`);
      expect(rows[0]!.n).toBe('26');
    } finally {
      await im.close();
      await events.close();
    }
  });
});
