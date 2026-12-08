import { Redis } from 'ioredis';
import { istDate, loadApp, loadMarketCalendar } from '@app/config';
import { createLogger, createMetrics, serveMetrics } from '@app/observability';
import { Gateway } from './gateway.js';

const log = createLogger('gateway');
process.on('unhandledRejection', (err) => { log.fatal({ event: 'unhandled_rejection', err: err as Error }, 'unhandled rejection'); process.exit(1); });
const metrics = createMetrics('gateway');
const today = istDate(new Date());
const app = loadApp().at(today).value;
const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const gw = new Gateway({
  redis: new Redis(redisUrl), redisSub: new Redis(redisUrl), log, metrics,
  calendar: loadMarketCalendar(),
  staleAfterSec: app.stale_after_seconds, minIntervalMs: app.gateway_min_interval_ms,
  port: Number.parseInt(process.env.GATEWAY_PORT ?? '3001', 10),
});
await gw.start();
serveMetrics(metrics, Number.parseInt(process.env.GATEWAY_METRICS_PORT ?? '9101', 10));
process.on('SIGTERM', () => { void gw.stop().then(() => process.exit(0)); });
