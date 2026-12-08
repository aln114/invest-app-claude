/**
 * 1-minute candles from the tick stream (D-028; pulled forward from M2 because M1 charts need them).
 * Buckets by the tick's as-of minute. Every flush upserts closed minutes and the live minute, so the
 * 1D chart includes the minute in progress. Volume per minute = cumulative volume delta.
 */
import type pg from 'pg';
import { Money } from '@app/domain';
import type { Logger } from '@app/observability';
import type { MarketDataProvider, Tick } from '@app/provider';

interface Bucket { key: string; ts: number; open: string; high: string; low: string; close: string; volume: number; cumEnd: number; source: string; asOf: string; dirty: boolean }

export class CandleWriter {
  #cur = new Map<string, Bucket>();
  #closed: Bucket[] = [];
  #baseVol = new Map<string, number>();
  #timer: NodeJS.Timeout | null = null;
  #flushing: Promise<number> | null = null;

  constructor(private readonly pool: pg.Pool, private readonly log: Logger, private readonly flushEveryMs = 2000) {}

  start() { this.#timer = setInterval(() => { this.flush().catch((err: unknown) => this.log.error({ event: 'candle_flush_failed', err: err as Error }, 'candle flush failed')); }, this.flushEveryMs); }
  async stop() { if (this.#timer) clearInterval(this.#timer); await this.flush(); }

  onTick = (t: Tick) => {
    const ts = Math.floor(Date.parse(t.asOf) / 60_000) * 60_000;
    let b = this.#cur.get(t.key);
    if (b && ts < b.ts) return; // late tick from an older minute: ignore
    if (b && ts > b.ts) { this.#closed.push(b); this.#baseVol.set(t.key, b.cumEnd); b = undefined; }
    let base = this.#baseVol.get(t.key) ?? t.volume; // first ever tick: no delta known yet
    if (t.volume < base) base = 0; // new session: cumulative volume restarted
    this.#baseVol.set(t.key, base);
    const vol = t.volume - base;
    if (!b) {
      this.#cur.set(t.key, { key: t.key, ts, open: t.ltp, high: t.ltp, low: t.ltp, close: t.ltp, volume: vol, cumEnd: t.volume, source: t.source, asOf: t.asOf, dirty: true });
      return;
    }
    if (Money.of(t.ltp).gt(Money.of(b.high))) b.high = t.ltp;
    if (Money.of(t.ltp).lt(Money.of(b.low))) b.low = t.ltp;
    b.close = t.ltp; b.volume = vol; b.cumEnd = t.volume; b.asOf = t.asOf; b.dirty = true;
  };

  /** One flush at a time; rows are re-queued if the write fails (no lost minutes). */
  async flush(): Promise<number> {
    while (this.#flushing) await this.#flushing.catch(() => 0);
    this.#flushing = this.#flushOnce();
    try { return await this.#flushing; } finally { this.#flushing = null; }
  }

  async #flushOnce(): Promise<number> {
    const closed = this.#closed;
    const live = [...this.#cur.values()].filter((b) => b.dirty);
    const rows = [...closed, ...live];
    this.#closed = [];
    if (!rows.length) return 0;
    live.forEach((b) => { b.dirty = false; });
    try {
      await this.#write(rows);
    } catch (e) {
      this.#closed = [...closed, ...this.#closed];
      live.forEach((b) => { b.dirty = true; });
      throw e;
    }
    return rows.length;
  }

  async #write(rows: Bucket[]): Promise<void> {
    await upsertCandles(this.pool, rows.map((b) => ({ key: b.key, ts: new Date(b.ts).toISOString(), open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume, source: b.source, asOf: b.asOf })));
  }
}

export interface CandleRow { key: string; ts: string; open: string; high: string; low: string; close: string; volume: number; source: string; asOf: string }

export async function upsertCandles(pool: pg.Pool, rows: CandleRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const vals: unknown[] = [];
    const ph = chunk.map((r, j) => {
      vals.push(r.key, r.ts, r.open, r.high, r.low, r.close, r.volume, r.source, r.asOf);
      const o = j * 9;
      return `($${o + 1},$${o + 2},$${o + 3}::numeric,$${o + 4}::numeric,$${o + 5}::numeric,$${o + 6}::numeric,$${o + 7},$${o + 8},$${o + 9})`;
    });
    await pool.query(
      `INSERT INTO candles_1m(key, ts, open, high, low, close, volume, source, as_of) VALUES ${ph.join(',')}
       ON CONFLICT (key, ts) DO UPDATE SET high = GREATEST(candles_1m.high, EXCLUDED.high), low = LEAST(candles_1m.low, EXCLUDED.low),
         close = EXCLUDED.close, volume = EXCLUDED.volume, as_of = EXCLUDED.as_of`,
      vals,
    );
  }
}

/** Load the provider's 1-minute history into candles_1m (idempotent). */
export async function backfillCandles(pool: pg.Pool, provider: MarketDataProvider, keys: string[], log: Logger): Promise<number> {
  let n = 0;
  const to = new Date();
  const from = new Date(to.getTime() - 5 * 366 * 86_400_000);
  for (const key of keys) {
    const c = await provider.getHistorical(key, '1m', from, to);
    await upsertCandles(pool, c.map((x) => ({ key, ts: x.ts, open: x.open, high: x.high, low: x.low, close: x.close, volume: x.volume, source: x.source, asOf: x.asOf })));
    n += c.length;
  }
  log.info({ event: 'candles_backfilled', count: n }, 'candles backfilled');
  return n;
}
