/**
 * M0 gate: ticks stream to a test client. mock replay -> ingest -> Redis -> gateway -> WebSocket.
 * Also: 500 ms per-symbol throttle, batching, source + as-of on every quote, reconnect gap fill,
 * and the stale (DELAYED) badge when heartbeats stop.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Redis } from 'ioredis';
import WebSocket from 'ws';
import type { ServerMsg, WireQuote } from '@app/domain';
import { loadMarketCalendar } from '@app/config';
import { createLogger, createMetrics } from '@app/observability';
import { MockProvider, type FaultEvent } from '@app/provider';
import { Writable } from 'node:stream';
import { Ingest } from '../../workers/src/ingest.js';
import { Gateway } from '../src/gateway.js';

const url = process.env.TEST_REDIS_URL!;
const quiet = createLogger('e2e', new Writable({ write(_c, _e, cb) { cb(); } }));
const cal = loadMarketCalendar().at('2026-12-08').value;
const cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => { while (cleanup.length) await cleanup.pop()!(); });

async function stack(opts: { scenario?: FaultEvent[]; staleAfterSec?: number; speed?: 1 | 10 | 100 } = {}) {
  const r = new Redis(url); await r.flushdb();
  const redis = [new Redis(url), new Redis(url), new Redis(url), new Redis(url)];
  const provider = new MockProvider({ speed: opts.speed ?? 10, scenario: opts.scenario ?? [], startAtSec: 600 });
  const metrics = createMetrics('e2e');
  const ingest = new Ingest({ provider, redis: redis[0]!, redisSub: redis[1]!, log: quiet, metrics, marketClock: () => provider.replayTime, pinned: ['IDX:NIFTY 50'] });
  const gw = new Gateway({ redis: redis[2]!, redisSub: redis[3]!, log: quiet, metrics, calendar: cal, staleAfterSec: opts.staleAfterSec ?? 60, minIntervalMs: 500 });
  await ingest.start();
  await gw.start();
  cleanup.push(async () => { await gw.stop(); await ingest.stop(); redis.forEach((x) => x.disconnect()); r.disconnect(); });
  return { gw, metrics };
}

async function client(port: number, keys: string[]) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const msgs: { at: number; m: ServerMsg }[] = [];
  ws.on('message', (d) => msgs.push({ at: Date.now(), m: JSON.parse(String(d)) as ServerMsg }));
  await new Promise((r) => ws.once('open', r));
  ws.send(JSON.stringify({ op: 'sub', keys }));
  cleanup.push(() => ws.close());
  return { ws, msgs };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const quotes = (msgs: { at: number; m: ServerMsg }[]) =>
  msgs.flatMap(({ at, m }) => (m.type === 'batch' ? m.quotes.map((q) => ({ at, sentAt: Date.parse(m.sentAt), q })) : [])) as { at: number; sentAt: number; q: WireQuote }[];
const p95 = (xs: number[]) => xs.sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * 0.95))]!;

describe('stream path e2e (mock replay, 10x)', () => {
  it('ticks reach a test client, throttled to 1 per symbol per 500 ms, batched, with source + as-of', async () => {
    const { gw } = await stack();
    const keys = ['NSE:RELIANCE', 'NSE:TCS', 'NSE:INFY', 'IDX:NIFTY 50'];
    const { msgs } = await client(gw.port, keys);
    await sleep(6000);
    const qs = quotes(msgs);
    expect(qs.length).toBeGreaterThan(20);
    expect(new Set(qs.map((x) => x.q.key))).toEqual(new Set(keys));
    for (const { q } of qs) {
      expect(q.source).toBe('mock:synthetic-replay');
      expect(q.asOf).toMatch(/Z$/);
      expect(q.ltp).toMatch(/^\d+(\.\d{1,4})?$/);
    }
    // throttle: server send times per key at least 500 ms apart (skip the subscribe snapshot)
    for (const k of keys) {
      const ts = qs.filter((x) => x.q.key === k).slice(1).map((x) => x.sentAt);
      for (let i = 1; i < ts.length; i++) expect(ts[i]! - ts[i - 1]!).toBeGreaterThanOrEqual(500);
    }
    // batching: at least one message carried several symbols
    expect(msgs.some(({ m }) => m.type === 'batch' && m.quotes.length > 1)).toBe(true);
    // tick-to-client latency (asOf -> received)
    const lat = qs.slice(1).map((x) => x.at - Date.parse(x.q.asOf));
    const p = p95(lat);
    console.log(`tick-to-client p95 = ${p} ms over ${lat.length} quotes`);
    expect(p).toBeLessThan(1000);
    // feed badge: replay clock is inside market hours and heartbeats are fresh
    const feed = msgs.map((x) => x.m).filter((m) => m.type === 'feed');
    expect(feed.at(-1)).toMatchObject({ type: 'feed', badge: 'LIVE', source: 'mock' });
  });

  it('unsubscribed symbols are not delivered', async () => {
    const { gw } = await stack();
    const { ws, msgs } = await client(gw.port, ['NSE:SBIN', 'NSE:ITC']);
    await sleep(1500);
    ws.send(JSON.stringify({ op: 'unsub', keys: ['NSE:ITC'] }));
    await sleep(300);
    const cut = Date.now();
    await sleep(3000);
    const after = quotes(msgs).filter((x) => x.at > cut + 100);
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((x) => x.q.key === 'NSE:SBIN')).toBe(true);
  });

  it('gap fill: after an upstream reconnect the client gets a snapshot', async () => {
    const { gw, metrics } = await stack({ scenario: [{ at: 1.5, type: 'disconnect', duration: 2 }] });
    const { msgs } = await client(gw.port, ['NSE:HDFCBANK']);
    await sleep(6000);
    const snaps = quotes(msgs).filter((x) => x.q.snapshot);
    expect(snaps.length).toBeGreaterThan(0);
    const reconnects = await metrics.registry.getSingleMetricAsString('feed_reconnects_total');
    expect(reconnects).toMatch(/feed_reconnects_total\{[^}]*\} 1/);
  });

  it('stale feed: badge turns DELAYED once heartbeats are older than the threshold', async () => {
    const { gw } = await stack({ scenario: [{ at: 1, type: 'freeze', duration: 60 }], staleAfterSec: 2 });
    const { msgs } = await client(gw.port, ['NSE:LT']);
    await sleep(5500);
    const badges = msgs.map((x) => x.m).filter((m): m is Extract<ServerMsg, { type: 'feed' }> => m.type === 'feed').map((m) => m.badge);
    expect(badges[0]).toBe('LIVE');
    expect(badges.at(-1)).toBe('DELAYED');
  });
});

describe('first paint', () => {
  it('a newly watched symbol gets a snapshot quickly, before its next trade', async () => {
    const { gw } = await stack({ speed: 1 });
    const t0 = Date.now();
    const { msgs } = await client(gw.port, ['NSE:MARUTI']);
    await sleep(1500);
    const first = quotes(msgs).find((x) => x.q.key === 'NSE:MARUTI');
    expect(first).toBeDefined();
    expect(first!.at - t0).toBeLessThan(1000);
  });
});
