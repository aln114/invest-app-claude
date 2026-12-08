/**
 * Instrument master: provider.getInstruments() -> instruments table, daily at 08:00 IST (BullMQ
 * job scheduler, tz Asia/Kolkata) and once at startup. Instruments missing from the feed are
 * marked inactive, never deleted (holdings may reference them).
 */
import { Queue, Worker } from 'bullmq';
import pg from 'pg';
import { Money } from '@app/domain';
import type { Logger } from '@app/observability';
import type { MarketDataProvider } from '@app/provider';

export const IM_QUEUE = 'instrument-master';
export const IM_SCHEDULE = { pattern: '0 8 * * *', tz: 'Asia/Kolkata' } as const;

export async function syncInstruments(pool: pg.Pool, provider: MarketDataProvider): Promise<{ upserted: number; deactivated: number }> {
  const list = await provider.getInstruments();
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    for (const i of list) {
      await c.query(
        `INSERT INTO instruments(key, token, symbol, name, exchange, segment, isin, lot_size, tick_size, sector, active, source, as_of)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::numeric,$10,true,$11,$12)
         ON CONFLICT (key) DO UPDATE SET token=EXCLUDED.token, symbol=EXCLUDED.symbol, name=EXCLUDED.name, exchange=EXCLUDED.exchange,
           segment=EXCLUDED.segment, isin=EXCLUDED.isin, lot_size=EXCLUDED.lot_size, tick_size=EXCLUDED.tick_size, sector=EXCLUDED.sector,
           active=true, source=EXCLUDED.source, as_of=EXCLUDED.as_of, updated_at=now()`,
        [i.key, i.token, i.symbol, i.name, i.exchange, i.segment, i.isin, i.lotSize, Money.of(i.tickSize).toStorageString(), i.sector, i.source, i.asOf],
      );
    }
    const gone = await c.query(`UPDATE instruments SET active=false, updated_at=now() WHERE active AND NOT (key = ANY($1::text[]))`, [list.map((i) => i.key)]);
    await c.query('COMMIT');
    return { upserted: list.length, deactivated: gone.rowCount ?? 0 };
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

export async function startInstrumentMasterScheduler(o: { provider: MarketDataProvider; redisUrl: string; databaseUrl: string; log: Logger; runOnStart?: boolean }) {
  const connection = { url: o.redisUrl, maxRetriesPerRequest: null };
  const pool = new pg.Pool({ connectionString: o.databaseUrl, max: 2 });
  const queue = new Queue(IM_QUEUE, { connection });
  await queue.upsertJobScheduler('daily-0800-ist', IM_SCHEDULE, { name: 'sync' });
  const worker = new Worker(IM_QUEUE, async () => {
    const r = await syncInstruments(pool, o.provider);
    o.log.info({ event: 'instrument_master_synced', job: IM_QUEUE, count: r.upserted }, 'instrument master synced');
    return r;
  }, { connection, concurrency: 1 });
  worker.on('failed', (_j, err) => o.log.error({ event: 'instrument_master_failed', err }, 'instrument master failed'));
  if (o.runOnStart ?? true) await queue.add('sync', {}, { removeOnComplete: 100, removeOnFail: 100 });
  return {
    queue, worker,
    /** Run a sync now and wait for it (startup: instruments must exist before candles/quotes reference them). */
    runNow: async () => syncInstruments(pool, o.provider),
    close: async () => { await worker.close(); await queue.close(); await pool.end(); },
  };
}
