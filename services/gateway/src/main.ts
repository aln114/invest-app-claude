import { createServer } from 'node:http';
import { Redis } from 'ioredis';
import { istDate, loadApp, loadMarketCalendar } from '@app/config';
import { createLogger, createMetrics } from '@app/observability';
import { Gateway } from './gateway.js';

const log = createLogger('gateway');
const metrics = createMetrics('gateway');
const today = istDate(new Date());
const app = loadApp().at(today).value;
const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const gw = new Gateway({
  redis: new Redis(redisUrl), redisSub: new Redis(redisUrl), log, metrics,
  calendar: loadMarketCalendar().at(today).value,
  staleAfterSec: app.stale_after_seconds, minIntervalMs: app.gateway_min_interval_ms,
  port: Number.parseInt(process.env.GATEWAY_PORT ?? '3001', 10),
});
await gw.start();
// metrics on a separate port (internal only)
createServer((req, res) => {
  if (req.url !== '/metrics') { res.writeHead(404).end(); return; }
  void metrics.registry.metrics().then((body) => res.writeHead(200, { 'content-type': metrics.registry.contentType }).end(body));
}).listen(Number.parseInt(process.env.GATEWAY_METRICS_PORT ?? '9101', 10));
process.on('SIGTERM', () => { void gw.stop().then(() => process.exit(0)); });
