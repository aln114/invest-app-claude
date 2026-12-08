/**
 * Client WebSocket gateway: Redis pub/sub -> clients. At most one update per symbol per
 * `minIntervalMs` (500 ms, config/app.yaml), batched per flush. Snapshot from the latest-quote
 * cache on subscribe. Feed badge (Live/Delayed/Closed) pushed every second.
 */
import { createServer, type Server } from 'node:http';
import type { Redis } from 'ioredis';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import type { ClientMsg, ServerMsg, WireQuote } from '@app/domain';
import { feedBadge, istDate, type CalendarVersion, type Versioned } from '@app/config';
import type { Logger, Metrics } from '@app/observability';
import { RK, type TickMsg } from '@app/provider';

export interface GatewayOptions {
  redis: Redis;
  redisSub: Redis;
  log: Logger;
  metrics: Metrics;
  calendar: Versioned<CalendarVersion>;
  staleAfterSec: number;
  minIntervalMs: number;
  flushEveryMs?: number;
  maxKeysPerSocket?: number;
  port?: number;
}

interface Client { ws: WebSocket; keys: Set<string>; holdUntil: Map<string, number>; deferred: Map<string, TickMsg> }

export class Gateway {
  #o: Required<Omit<GatewayOptions, 'port'>> & { port: number };
  #http!: Server;
  #wss!: WebSocketServer;
  #clients = new Set<Client>();
  #pending = new Map<string, TickMsg>();
  #lastSent = new Map<string, number>();
  #flushTimer: NodeJS.Timeout | null = null;
  #feedTimer: NodeJS.Timeout | null = null;

  constructor(o: GatewayOptions) {
    this.#o = { flushEveryMs: 50, maxKeysPerSocket: 200, port: 0, ...o };
  }

  get port(): number { const a = this.#http.address(); return typeof a === 'object' && a ? a.port : 0; }

  async start(): Promise<void> {
    this.#http = createServer((_req, res) => { res.writeHead(426).end('websocket only'); });
    this.#wss = new WebSocketServer({ server: this.#http, maxPayload: 16 * 1024 });
    this.#wss.on('connection', (ws) => this.#onConnection(ws));
    await this.#o.redisSub.subscribe(RK.ticksChannel);
    this.#o.redisSub.on('message', (ch, msg) => {
      if (ch !== RK.ticksChannel) return;
      let t: TickMsg;
      try { t = JSON.parse(msg) as TickMsg; } catch { return; }
      const prev = this.#pending.get(t.key);
      if (prev && prev.asOf > t.asOf) return; // never replace a newer value with an older one
      this.#pending.set(t.key, t); // coalesce: keep only the newest per key
    });
    this.#flushTimer = setInterval(() => this.#flush(), this.#o.flushEveryMs);
    this.#feedTimer = setInterval(() => { void this.#sendFeed(); }, 1000);
    await new Promise<void>((r) => this.#http.listen(this.#o.port, r));
    this.#o.log.info({ event: 'gateway_started', route: `ws://:${this.port}` }, 'gateway listening');
  }

  async stop(): Promise<void> {
    if (this.#flushTimer) clearInterval(this.#flushTimer);
    if (this.#feedTimer) clearInterval(this.#feedTimer);
    for (const c of this.#clients) c.ws.terminate();
    await this.#o.redisSub.unsubscribe(RK.ticksChannel);
    await new Promise<void>((r) => this.#wss.close(() => r()));
    await new Promise<void>((r) => this.#http.close(() => r()));
  }

  #send(ws: WebSocket, m: ServerMsg) { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); }

  #onConnection(ws: WebSocket) {
    const c: Client = { ws, keys: new Set(), holdUntil: new Map(), deferred: new Map() };
    this.#clients.add(c);
    this.#o.metrics.sockets.set(this.#clients.size);
    void this.#sendFeed(ws);
    ws.on('message', (raw: RawData) => {
      const text = Array.isArray(raw) ? Buffer.concat(raw).toString('utf8') : Buffer.from(raw as ArrayBuffer).toString('utf8');
      void this.#onMessage(c, text);
    });
    ws.on('close', () => {
      this.#clients.delete(c);
      this.#o.metrics.sockets.set(this.#clients.size);
      void this.#release([...c.keys]).catch((err: unknown) => this.#o.log.error({ event: 'release_failed', err: err as Error }, 'release failed'));
    });
  }

  async #onMessage(c: Client, raw: string) {
    try {
      await this.#handle(c, raw);
    } catch (err) {
      this.#o.log.error({ event: 'ws_message_failed', err: err as Error }, 'ws message failed');
      this.#send(c.ws, { type: 'error', code: 'internal', msg: 'request failed' });
    }
  }

  async #handle(c: Client, raw: string) {
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { return this.#send(c.ws, { type: 'error', code: 'bad_json', msg: 'invalid JSON' }); }
    if (typeof parsed !== 'object' || parsed === null || !('op' in parsed) || !['sub', 'unsub', 'ping'].includes(String(parsed.op))) {
      return this.#send(c.ws, { type: 'error', code: 'bad_op', msg: 'op must be sub, unsub or ping' });
    }
    const m = parsed as ClientMsg;
    if (m.op === 'ping') return this.#send(c.ws, { type: 'pong' });
    if (!Array.isArray(m.keys) || m.keys.length > this.#o.maxKeysPerSocket || !m.keys.every((k) => typeof k === 'string' && /^(NSE|BSE|IDX):[A-Z0-9&\- ]{1,40}$/.test(k))) {
      return this.#send(c.ws, { type: 'error', code: 'bad_keys', msg: 'keys must be instrument keys' });
    }
    if (m.op === 'sub') {
      const known = m.keys.length ? await this.#o.redis.smismember(RK.instrumentKeys, ...m.keys) : [];
      const unknown = m.keys.filter((_k, i) => known[i] !== 1);
      if (unknown.length) return this.#send(c.ws, { type: 'error', code: 'unknown_keys', msg: unknown.slice(0, 5).join(', ') });
      const fresh = m.keys.filter((k) => !c.keys.has(k));
      if (c.keys.size + fresh.length > this.#o.maxKeysPerSocket) return this.#send(c.ws, { type: 'error', code: 'too_many_keys', msg: `max ${this.#o.maxKeysPerSocket}` });
      fresh.forEach((k) => c.keys.add(k));
      await this.#acquire(fresh);
      // Snapshot from cache so the screen fills immediately (each carries source + asOf).
      if (fresh.length) {
        const vals = await this.#o.redis.mget(...fresh.map(RK.quote));
        const quotes = vals.filter((v): v is string => v !== null).map((v) => this.#wire(JSON.parse(v) as TickMsg));
        if (quotes.length) {
          // The snapshot counts against this client's 500 ms budget for those symbols.
          const until = Date.now() + this.#o.minIntervalMs;
          quotes.forEach((q) => c.holdUntil.set(q.key, until));
          this.#send(c.ws, { type: 'batch', sentAt: new Date().toISOString(), quotes });
        }
      }
    } else if (m.op === 'unsub') {
      const gone = m.keys.filter((k) => c.keys.delete(k));
      gone.forEach((k) => { c.deferred.delete(k); c.holdUntil.delete(k); });
      await this.#release(gone);
    }
  }

  async #acquire(keys: string[]) {
    if (!keys.length) return;
    const p = this.#o.redis.multi();
    keys.forEach((k) => p.hincrby(RK.watchRefcount, k, 1));
    await p.publish(RK.watchChanged, '1').exec();
  }

  async #release(keys: string[]) {
    if (!keys.length) return;
    const p = this.#o.redis.multi();
    keys.forEach((k) => p.hincrby(RK.watchRefcount, k, -1));
    await p.publish(RK.watchChanged, '1').exec();
  }

  #wire(t: TickMsg): WireQuote {
    return { key: t.key, ltp: t.ltp, change: t.change, volume: t.volume, bid: t.bid, ask: t.ask, prevClose: t.prevClose, open: t.open, high: t.high, low: t.low, week52High: t.week52High, week52Low: t.week52Low, source: t.source, asOf: t.asOf, ...(t.snapshot ? { snapshot: true } : {}) };
  }

  #flush() {
    const now = Date.now();
    // Per-client deferred updates (held back by a subscribe snapshot) whose hold has expired.
    for (const c of this.#clients) {
      if (!c.deferred.size) continue;
      const ready = [...c.deferred.values()].filter((t) => (c.holdUntil.get(t.key) ?? 0) <= now);
      if (!ready.length) continue;
      ready.forEach((t) => { c.deferred.delete(t.key); c.holdUntil.set(t.key, now + this.#o.minIntervalMs); });
      this.#send(c.ws, { type: 'batch', sentAt: new Date(now).toISOString(), quotes: ready.map((t) => this.#wire(t)) });
    }
    if (!this.#pending.size) return;
    const due: TickMsg[] = [];
    for (const [k, t] of this.#pending) {
      if (now - (this.#lastSent.get(k) ?? 0) >= this.#o.minIntervalMs) { due.push(t); this.#pending.delete(k); this.#lastSent.set(k, now); }
    }
    if (!due.length) return;
    const t0 = performance.now();
    const sentAt = new Date(now).toISOString();
    for (const c of this.#clients) {
      const quotes: WireQuote[] = [];
      for (const t of due) {
        if (!c.keys.has(t.key)) continue;
        if ((c.holdUntil.get(t.key) ?? 0) > now) { c.deferred.set(t.key, t); continue; }
        c.holdUntil.delete(t.key);
        quotes.push(this.#wire(t));
      }
      if (quotes.length) this.#send(c.ws, { type: 'batch', sentAt, quotes });
    }
    for (const t of due) this.#o.metrics.tickLag.observe({ stage: 'gateway_send' }, now - Date.parse(t.asOf));
    this.#o.metrics.fanout.observe(performance.now() - t0);
  }

  async #sendFeed(only?: WebSocket) {
    try { await this.#sendFeedUnsafe(only); } catch (err) { this.#o.log.error({ event: 'feed_push_failed', err: err as Error }, 'feed push failed'); }
  }

  async #sendFeedUnsafe(only?: WebSocket) {
    const st = await this.#o.redis.hgetall(RK.feedState);
    const now = new Date();
    const clock = st.marketClock ? new Date(st.marketClock) : now;
    const f = feedBadge({ marketClock: clock, heartbeatAt: st.heartbeatAt ? new Date(st.heartbeatAt) : null, now }, this.#o.calendar.at(istDate(clock)).value, this.#o.staleAfterSec);
    const watched = new Set<string>();
    for (const c of this.#clients) c.keys.forEach((k) => watched.add(k));
    this.#o.metrics.staleSymbols.set(f.badge === 'DELAYED' ? watched.size : 0);
    const m: ServerMsg = { type: 'feed', badge: f.badge, heartbeatAt: st.heartbeatAt ?? null, heartbeatAgeMs: f.heartbeatAgeSec === null ? null : Math.round(f.heartbeatAgeSec * 1000), session: f.session, source: st.provider ?? 'unknown' };
    if (only) this.#send(only, m);
    else for (const c of this.#clients) this.#send(c.ws, m);
  }
}
