import { Redis } from 'ioredis';
import pg from 'pg';
import { istDate, loadApp } from '@app/config';
import { createLogger, createMetrics, serveMetrics } from '@app/observability';
import { MockProvider, SCENARIOS, type MarketDataProvider, type ReplaySpeed } from '@app/provider';
import { backfillCandles, CandleWriter } from './candles.js';
import { Ingest } from './ingest.js';
import { startInstrumentMasterScheduler } from './instrument-master.js';

const log = createLogger('workers');
process.on('unhandledRejection', (err) => { log.fatal({ event: 'unhandled_rejection', err: err as Error }, 'unhandled rejection'); process.exit(1); });
const metrics = createMetrics('workers');

function makeProvider(): { provider: MarketDataProvider; clock?: () => Date } {
  const kind = process.env.MARKET_PROVIDER ?? 'mock';
  if (kind !== 'mock') throw new Error(`provider "${kind}" not available: only the mock exists until docs/vendors is supplied`);
  const speed = Number.parseInt(process.env.REPLAY_SPEED ?? '1', 10) as ReplaySpeed;
  const scenario = process.env.REPLAY_SCENARIO ?? 'normal';
  if (!(scenario in SCENARIOS)) throw new Error(`unknown REPLAY_SCENARIO ${scenario}`);
  const p = new MockProvider({ speed, scenario, startAtSec: Number.parseInt(process.env.REPLAY_START_AT_SEC ?? '0', 10) });
  return { provider: p, clock: () => p.replayTime };
}

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const redis = new Redis(redisUrl);
const redisSub = new Redis(redisUrl);
const { provider, clock } = makeProvider();
const databaseUrl = process.env.DATABASE_URL ?? 'postgres://app:app@localhost:5432/app';
const pool = new pg.Pool({ connectionString: databaseUrl, max: 4 });
const HOME = loadApp().at(istDate(new Date())).value.home_indices;
serveMetrics(metrics, Number.parseInt(process.env.WORKERS_METRICS_PORT ?? '9102', 10));
const im = await startInstrumentMasterScheduler({ provider, redisUrl, log, databaseUrl, runOnStart: false });
await im.runNow();
// Mock: stream the whole (small) universe so movers work; real providers stream watched keys only (D-027).
const universe = provider.id === 'mock' ? (await provider.getInstruments()).map((i) => i.key) : HOME;
await backfillCandles(pool, provider, universe, log);
const candles = new CandleWriter(pool, log);
candles.start();
const ingest = new Ingest({ provider, redis, redisSub, log, metrics, pinned: universe, onTickHook: candles.onTick, ...(clock ? { marketClock: clock } : {}) });
await ingest.start();

const shutdown = async () => { await ingest.stop(); await candles.stop(); await im.close(); await pool.end(); redis.disconnect(); redisSub.disconnect(); process.exit(0); };
process.on('SIGINT', () => { void shutdown(); });
process.on('SIGTERM', () => { void shutdown(); });
