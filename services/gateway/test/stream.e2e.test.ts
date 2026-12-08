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
const cal = loadMarketCalendar();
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
  return { gw, metrics, ingest };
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
    // throttle: server send times per key at least 500 ms apart, including the subscribe snapshot
    for (const k of keys) {
      const ts = qs.filter((x) => x.q.key === k).map((x) => x.sentAt);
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
    const last = feed.at(-1) as Extract<ServerMsg, { type: 'feed' }>;
    expect(last.heartbeatAgeMs).toBeGreaterThanOrEqual(0);
    expect(last.heartbeatAgeMs).toBeLessThan(5000);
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

describe('robustness (review findings 1, 2, 7)', () => {
  it('malformed client messages get an error and the gateway keeps serving', async () => {
    const { gw } = await stack();
    const { ws, msgs } = await client(gw.port, ['NSE:WIPRO']);
    for (const bad of ['null', '"x"', '42', '{}', '{"op":"sub"}', '{"op":"sub","keys":[1]}', 'not json']) ws.send(bad);
    await sleep(2500);
    const errors = msgs.map((x) => x.m).filter((m) => m.type === 'error');
    expect(errors.length).toBe(7);
    const before = quotes(msgs).length;
    await sleep(2000);
    expect(quotes(msgs).length).toBeGreaterThan(before);
  });

  it('unknown instrument keys are rejected and do not reach ingest', async () => {
    const { gw, ingest } = await stack();
    const { msgs } = await client(gw.port, ['NSE:ZZZ']);
    await sleep(800);
    expect(msgs.map((x) => x.m)).toContainEqual({ type: 'error', code: 'unknown_keys', msg: 'NSE:ZZZ' });
    expect(ingest.keys).not.toContain('NSE:ZZZ');
    const r = new Redis(url);
    expect(await r.hget('watch:refcount', 'NSE:ZZZ')).toBeNull();
    r.disconnect();
  });

  it('metrics carry real values: sockets, fan-out, send lag, ingest lag', async () => {
    const { gw, metrics } = await stack();
    await client(gw.port, ['NSE:NTPC', 'IDX:NIFTY 50']);
    await sleep(3000);
    const j = await metrics.registry.getMetricsAsJSON();
    const val = (name: string) => j.find((m) => m.name === name)!.values as { value: number; labels: Record<string, string>; metricName?: string }[];
    expect(val('ws_sockets')[0]!.value).toBe(1);
    expect(val('fanout_ms').find((v) => v.metricName === 'fanout_ms_count')!.value).toBeGreaterThan(0);
    expect(val('tick_lag_ms').find((v) => v.metricName === 'tick_lag_ms_count' && v.labels.stage === 'gateway_send')!.value).toBeGreaterThan(0);
    expect(val('tick_lag_ms').find((v) => v.metricName === 'tick_lag_ms_count' && v.labels.stage === 'ingest')!.value).toBeGreaterThan(0);
    expect(val('ticks_in_total')[0]!.value).toBeGreaterThan(0);
  });
});

describe('ordering (review finding 4)', () => {
  it('an older value never overwrites a newer cached quote', async () => {
    await stack();
    const r = new Redis(url);
    const sub = new Redis(url);
    const seen: string[] = [];
    await sub.subscribe('ticks');
    sub.on('message', (_c, m) => { const t = JSON.parse(m) as { key: string; ltp: string }; if (t.key === 'NSE:TEST') seen.push(t.ltp); });
    const script = (await import('../../workers/src/ingest.js')).PUBLISH_IF_NEWER;
    const pub = (ltp: string, asOf: string) => r.eval(script, 1, 'q:NSE:TEST', JSON.stringify({ key: 'NSE:TEST', ltp, asOf }), asOf, 'ticks');
    expect(await pub('101', '2026-12-08T05:00:02.000Z')).toBe(1);
    expect(await pub('100', '2026-12-08T05:00:01.000Z')).toBe(0); // late snapshot
    await sleep(100);
    expect(JSON.parse((await r.get('q:NSE:TEST'))!)).toMatchObject({ ltp: '101' });
    expect(seen).toEqual(['101']);
    r.disconnect(); sub.disconnect();
  });
});
