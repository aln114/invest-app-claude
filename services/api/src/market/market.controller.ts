/**
 * Market data for the app, read from the Redis quote cache and candles_1m. The app never talks to
 * a provider (hard rule); every value carries source + asOf.
 */
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { Pool } from 'pg';
import type { WireQuote } from '@app/domain';
import { Money } from '@app/domain';
import { istDate, loadApp, loadMarketCalendar, marketStatus } from '@app/config';
import { RK, type TickMsg } from '@app/provider';
import { BadInput } from '../auth/errors.js';
import { CLOCK, PG, REDIS, type Clock } from '../infra/tokens.js';

const KEY = /^(NSE|BSE|IDX):[A-Z0-9&\- ]{1,40}$/;
const RANGES = {
  '1D': { bucket: null, days: 1 },
  '1W': { bucket: '15 minutes', days: 7 },
  '1M': { bucket: '1 hour', days: 31 },
  '3M': { bucket: '1 day', days: 92 },
  '1Y': { bucket: '1 day', days: 366 },
  '5Y': { bucket: '7 days', days: 5 * 366 },
} as const;
type Range = keyof typeof RANGES;
const MOVERS = ['gainers', 'losers', 'active', 'high52', 'low52'] as const;
type MoverType = (typeof MOVERS)[number];

function toWire(t: TickMsg): WireQuote {
  return { key: t.key, ltp: t.ltp, change: t.change, volume: t.volume, bid: t.bid, ask: t.ask, prevClose: t.prevClose, open: t.open, high: t.high, low: t.low, week52High: t.week52High, week52Low: t.week52Low, source: t.source, asOf: t.asOf };
}
const pct = (q: WireQuote) => Money.of(q.change).ratioTo(Money.of(q.prevClose)).toDecimal();
/** A cached quote is usable for movers only with a non-zero prev close (old cache entries lack one). */
const usable = (q: WireQuote) => typeof q.prevClose === 'string' && !Money.of(q.prevClose).isZero();
const key = (raw: unknown) => {
  if (typeof raw !== 'string' || !KEY.test(raw)) throw new BadInput('invalid_key');
  return raw;
};

@Controller()
export class MarketController {
  constructor(@Inject(REDIS) private readonly redis: Redis, @Inject(PG) private readonly db: Pool, @Inject(CLOCK) private readonly clock: Clock) {}

  @Get('app-config')
  appConfig() {
    const v = loadApp().at(istDate(this.clock.now()));
    return { displayName: v.value.display_name, staleAfterSec: v.value.stale_after_seconds, homeIndices: v.value.home_indices, locales: v.value.locales, stamp: v.stamp };
  }

  /** Session for the market clock (replay clock for the mock, D-019; wall clock otherwise). */
  @Get('market/status')
  async status() {
    const now = this.clock.now();
    const st = await this.redis.hget(RK.feedState, 'marketClock');
    const at = st ? new Date(st) : now;
    const cal = loadMarketCalendar().at(istDate(at));
    const m = marketStatus(at, cal.value);
    return { ...m, at: at.toISOString(), source: 'config/market_calendar.yaml', stamp: cal.stamp, holidaysVerified: cal.verified, asOf: now.toISOString() };
  }

  @Get('market/movers')
  async movers(@Query('type') type: unknown, @Query('limit') limitRaw: unknown = '5') {
    if (typeof type !== 'string' || !(MOVERS as readonly string[]).includes(type) || typeof limitRaw !== 'string') throw new BadInput('invalid_query');
    const limit = Number.parseInt(limitRaw, 10);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new BadInput('invalid_query');
    const { rows } = await this.db.query<{ key: string; name: string; symbol: string }>(`SELECT key, name, symbol FROM instruments WHERE active AND segment IN ('EQ','ETF','SME') ORDER BY (exchange = 'NSE') DESC`);
    if (!rows.length) return { type, items: [], asOf: this.clock.now().toISOString() };
    const vals = await this.redis.mget(...rows.map((r) => RK.quote(r.key)));
    // One company listed on NSE and BSE appears once (NSE preferred); rows sort NSE first.
    const seen = new Set<string>();
    const quotes = vals
      .map((v, i) => (v ? { ...toWire(JSON.parse(v) as TickMsg), name: rows[i]!.name, symbol: rows[i]!.symbol } : null))
      .filter((q) => q !== null && usable(q))
      .filter((q) => (seen.has(q!.symbol) ? false : (seen.add(q!.symbol), true))) as (WireQuote & { name: string; symbol: string })[];
    let list = quotes;
    switch (type as MoverType) {
      case 'gainers': list = quotes.filter((q) => pct(q).gt(0)).sort((a, b) => pct(b).cmp(pct(a))); break;
      case 'losers': list = quotes.filter((q) => pct(q).lt(0)).sort((a, b) => pct(a).cmp(pct(b))); break;
      case 'active': list = [...quotes].sort((a, b) => b.volume - a.volume); break;
      case 'high52': list = quotes.filter((q) => q.week52High !== null && Money.of(q.high ?? q.ltp).gte(Money.of(q.week52High))); break;
      case 'low52': list = quotes.filter((q) => q.week52Low !== null && Money.of(q.low ?? q.ltp).lte(Money.of(q.week52Low))); break;
    }
    return { type, items: list.slice(0, limit), asOf: this.clock.now().toISOString() };
  }

  @Get('quotes/:key')
  async quote(@Param('key') raw: string) {
    const k = key(raw);
    const [q, d] = await this.redis.mget(RK.quote(k), RK.depth(k));
    const inst = await this.db.query(`SELECT key, symbol, name, exchange, segment, lot_size AS "lotSize", tick_size::text AS "tickSize", sector, source, as_of AS "asOf" FROM instruments WHERE key = $1`, [k]);
    if (!inst.rowCount) throw new BadInput('unknown_key');
    return { serverTime: this.clock.now().toISOString(), instrument: inst.rows[0] as Record<string, unknown>, quote: q ? toWire(JSON.parse(q) as TickMsg) : null, depth: d ? JSON.parse(d) as unknown : null };
  }

  @Get('candles/:key')
  async candles(@Param('key') raw: string, @Query('range') rangeRaw: unknown = '1D') {
    const k = key(raw);
    if (typeof rangeRaw !== 'string' || !(rangeRaw in RANGES)) throw new BadInput('invalid_range');
    const r = RANGES[rangeRaw as Range];
    const last = await this.db.query<{ ts: Date | null }>(`SELECT max(ts) AS ts FROM candles_1m WHERE key = $1`, [k]);
    const end = last.rows[0]?.ts;
    if (!end) return { key: k, range: rangeRaw, candles: [], source: null, asOf: null };
    // 1D = the latest session day with data (IST); others = trailing window from the last candle.
    const sql = r.bucket === null
      ? `SELECT ts, open::text, high::text, low::text, close::text, volume, source, as_of FROM candles_1m
          WHERE key = $1 AND ts >= (date_trunc('day', $2::timestamptz AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')
            AND ts < (date_trunc('day', $2::timestamptz AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata') + interval '1 day' ORDER BY ts`
      : `SELECT date_bin($3::interval, ts, '2000-01-03 00:00:00+05:30') AS ts,
                (array_agg(open ORDER BY ts))[1]::text AS open, max(high)::text AS high, min(low)::text AS low,
                (array_agg(close ORDER BY ts DESC))[1]::text AS close, sum(volume)::bigint AS volume,
                min(source) AS source, max(as_of) AS as_of
           FROM candles_1m WHERE key = $1 AND ts >= date_bin($3::interval, $2::timestamptz - make_interval(days => $4), '2000-01-03 00:00:00+05:30')
          GROUP BY 1 ORDER BY 1`;
    const params = r.bucket === null ? [k, end] : [k, end, r.bucket, r.days];
    const { rows } = await this.db.query<{ ts: Date; open: string; high: string; low: string; close: string; volume: string; source: string; as_of: Date }>(sql, params);
    return {
      key: k, range: rangeRaw,
      candles: rows.map((c) => ({ ts: c.ts.toISOString(), open: Money.of(c.open).toCanonicalString(), high: Money.of(c.high).toCanonicalString(), low: Money.of(c.low).toCanonicalString(), close: Money.of(c.close).toCanonicalString(), volume: Number.parseInt(String(c.volume), 10) })),
      source: rows[0]?.source ?? null, asOf: rows.at(-1)?.as_of.toISOString() ?? null,
    };
  }

  /** Fundamentals, results, shareholding, corporate actions, news: no vendor yet (escalation). */
  @Get('instruments/:key/fundamentals')
  fundamentals(@Param('key') raw: string) {
    key(raw);
    return { available: false, reason: 'no_vendor', detail: 'No fundamentals/news vendor documented in docs/vendors yet.' };
  }
}
