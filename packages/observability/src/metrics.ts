import { createServer, type Server } from 'node:http';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

export function createMetrics(svc: string) {
  const registry = new Registry();
  registry.setDefaultLabels({ svc });
  collectDefaultMetrics({ register: registry });
  return {
    registry,
    tickLag: new Histogram({ name: 'tick_lag_ms', help: 'Exchange/asOf timestamp to send or ingest, ms', labelNames: ['stage'], buckets: [10, 50, 100, 250, 500, 750, 1000, 2000, 5000], registers: [registry] }),
    sockets: new Gauge({ name: 'ws_sockets', help: 'Open client WebSockets', registers: [registry] }),
    fanout: new Histogram({ name: 'fanout_ms', help: 'Time to fan one flush out to all sockets, ms', buckets: [1, 5, 10, 25, 50, 100, 250, 500, 1000], registers: [registry] }),
    ticksIn: new Counter({ name: 'ticks_in_total', help: 'Ticks received from the provider', labelNames: ['provider'], registers: [registry] }),
    staleSymbols: new Gauge({ name: 'stale_symbols', help: 'Watched symbols whose feed is stale', registers: [registry] }),
    alertLag: new Histogram({ name: 'alert_lag_ms', help: 'Trigger to delivery, ms (M6)', buckets: [100, 500, 1000, 2000, 5000, 10000], registers: [registry] }),
    reconnects: new Counter({ name: 'feed_reconnects_total', help: 'Upstream reconnects', labelNames: ['provider'], registers: [registry] }),
  };
}
export type Metrics = ReturnType<typeof createMetrics>;

/** Internal-only metrics endpoint (bind to an internal port; never the public API port). */
export function serveMetrics(m: Metrics, port: number, host = '0.0.0.0'): Server {
  return createServer((req, res) => {
    if (req.url !== '/metrics') { res.writeHead(404).end(); return; }
    void m.registry.metrics().then((body) => res.writeHead(200, { 'content-type': m.registry.contentType }).end(body));
  }).listen(port, host);
}
