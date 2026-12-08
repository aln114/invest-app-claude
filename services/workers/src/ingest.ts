/**
 * Ingest: one upstream stream per provider, subscribed to the union of watched symbols.
 * Tick -> Redis latest-quote cache + pub/sub. Reconnect -> snapshot gap fill. Heartbeat -> feed:state.
 */
import type { Redis } from 'ioredis';
import { Money } from '@app/domain';
import { istDate } from '@app/config';
import type { Logger, Metrics } from '@app/observability';
import { RK, type FeedStatus, type MarketDataProvider, type StreamHandle, type Tick, type TickMsg } from '@app/provider';

export const PUBLISH_IF_NEWER = `
local cur = redis.call('GET', KEYS[1])
if cur then
  local ok, obj = pcall(cjson.decode, cur)
  if ok and obj.asOf and obj.asOf > ARGV[2] then return 0 end
end
redis.call('SET', KEYS[1], ARGV[1])
redis.call('PUBLISH', ARGV[3], ARGV[1])
return 1`;

export interface IngestOptions {
  provider: MarketDataProvider;
  redis: Redis;
  redisSub: Redis;
  log: Logger;
  metrics?: Metrics;
  /** Mock: the replay clock drives the market session (dev/CI). Real providers: wall clock. */
  marketClock?: () => Date;
  /** Always include these keys (home index tiles; whole universe for the mock, D-027). */
  pinned?: string[];
  /** Depth snapshot refresh interval for user-watched equities (default 5 s). */
  depthRefreshMs?: number;
  /** Called for every delivered tick (candle aggregation). */
  onTickHook?: (t: Tick) => void;
}

interface SessionState { day: string; prevClose: string; open: string | null; high: string | null; low: string | null; week52High: string | null; week52Low: string | null }
const hi = (a: string | null, b: string) => (a === null || Money.of(b).gt(Money.of(a)) ? b : a);
const lo = (a: string | null, b: string) => (a === null || Money.of(b).lt(Money.of(a)) ? b : a);

export class Ingest {
  #o: IngestOptions;
  #stream: StreamHandle | null = null;
  #keys = new Set<string>();
  #lastStatus: FeedStatus | null = null;
  #everConnected = false;
  #clockTimer: NodeJS.Timeout | null = null;
  #depthTimer: NodeJS.Timeout | null = null;
  #watched = new Set<string>();

  constructor(o: IngestOptions) { this.#o = o; }

  #known = new Set<string>();
  #session = new Map<string, SessionState>();

  #safe(what: string, p: Promise<unknown>) {
    p.catch((err: unknown) => this.#o.log.error({ event: `${what}_failed`, err: err as Error }, `${what} failed`));
  }

  async start(): Promise<void> {
    const { redisSub, provider } = this.#o;
    const inst = await provider.getInstruments();
    this.#known = new Set(inst.map((i) => i.key));
    await this.#o.redis.multi().del(RK.instrumentKeys).sadd(RK.instrumentKeys, ...this.#known).exec();
    await this.#refreshKeys();
    this.#stream = provider.connectStream([...this.#keys], (t) => { this.#safe('tick', this.#onTick(t)); }, {
      onStatus: (s) => { this.#safe('status', this.#onStatus(s)); },
      onHeartbeat: (asOf) => { this.#safe('heartbeat', this.#o.redis.hset(RK.feedState, { heartbeatAt: asOf })); },
    });
    await this.#snapshot([...this.#keys]); // first paint + session state (prev close, OHLC, 52w, depth)
    await redisSub.subscribe(RK.watchChanged);
    redisSub.on('message', (ch) => { if (ch === RK.watchChanged) this.#safe('refresh_keys', this.#refreshKeys()); });
    await this.#writeClock();
    this.#clockTimer = setInterval(() => { this.#safe('clock', this.#writeClock()); }, 1000);
    // Depth is a snapshot: refresh it for symbols users are watching (detail screens).
    this.#depthTimer = setInterval(() => { this.#safe('depth', this.#refreshDepth()); }, this.#o.depthRefreshMs ?? 5000);
    this.#o.log.info({ event: 'ingest_started', provider: provider.id, count: this.#keys.size }, 'ingest started');
  }

  async stop(): Promise<void> {
    if (this.#clockTimer) clearInterval(this.#clockTimer);
    if (this.#depthTimer) clearInterval(this.#depthTimer);
    this.#stream?.close();
    await this.#o.redisSub.unsubscribe(RK.watchChanged);
  }

  get keys(): string[] { return [...this.#keys]; }

  async #writeClock() {
    const clock = this.#o.marketClock?.() ?? new Date();
    await this.#o.redis.hset(RK.feedState, { provider: this.#o.provider.id, marketClock: clock.toISOString() });
  }

  async #refreshKeys() {
    const ref = await this.#o.redis.hgetall(RK.watchRefcount);
    const watched = Object.entries(ref).filter(([k, n]) => Number.parseInt(n, 10) > 0 && this.#known.has(k)).map(([k]) => k);
    this.#watched = new Set(watched);
    const next = new Set([...(this.#o.pinned ?? []), ...watched]);
    const added = [...next].filter((k) => !this.#keys.has(k));
    this.#keys = next;
    this.#stream?.setSymbols([...next]);
    // First paint for newly watched keys: snapshot instead of waiting for the next trade.
    if (this.#stream && added.length) await this.#snapshot(added);
  }

  async #onStatus(s: FeedStatus) {
    const prev = this.#lastStatus;
    this.#lastStatus = s;
    await this.#o.redis.hset(RK.feedState, { status: s });
    if (s === 'connected') {
      if (this.#everConnected && prev === 'disconnected') {
        this.#o.metrics?.reconnects.inc({ provider: this.#o.provider.id });
        await this.#gapFill();
      }
      this.#everConnected = true;
    }
    this.#o.log.info({ event: 'feed_status', feed_status: s, provider: this.#o.provider.id }, 'feed status');
  }

  /** After a reconnect, fetch a snapshot for every watched key so clients see the current state. */
  async #gapFill() {
    const t0 = Date.now();
    await this.#snapshot([...this.#keys]);
    this.#o.log.info({ event: 'gap_fill', count: this.#keys.size, ms: Date.now() - t0 }, 'gap filled after reconnect');
  }

  async #snapshot(keys: string[]) {
    const res = await Promise.allSettled(keys.map(async (key) => {
      const q = await this.#o.provider.getQuote(key);
      const st: SessionState = { day: this.#sessionDay(), prevClose: q.prevClose, open: q.open, high: q.high, low: q.low, week52High: q.week52High, week52Low: q.week52Low };
      this.#session.set(key, st);
      if (q.depth) await this.#o.redis.set(RK.depth(key), JSON.stringify({ ...q.depth, source: q.source, asOf: q.asOf }));
      await this.#publish({ key, ltp: q.ltp, change: q.change, volume: q.volume, bid: q.depth?.bids[0]?.price ?? null, ask: q.depth?.asks[0]?.price ?? null, ...st, source: q.source, asOf: q.asOf, ingestTs: Date.now(), snapshot: true });
    }));
    const failed = res.filter((r) => r.status === 'rejected').length;
    if (failed) this.#o.log.warn({ event: 'snapshot_partial', count: failed }, 'some snapshots failed');
  }

  #sessionDay(): string { return istDate(this.#o.marketClock?.() ?? new Date()); }

  async #refreshDepth() {
    const keys = [...this.#watched].filter((k) => !k.startsWith('IDX:'));
    await Promise.allSettled(keys.map(async (key) => {
      const q = await this.#o.provider.getQuote(key);
      if (q.depth) await this.#o.redis.set(RK.depth(key), JSON.stringify({ ...q.depth, source: q.source, asOf: q.asOf }));
    }));
  }

  async #onTick(t: Tick) {
    this.#o.metrics?.ticksIn.inc({ provider: this.#o.provider.id });
    this.#o.metrics?.tickLag.observe({ stage: 'ingest' }, Date.now() - Date.parse(t.asOf));
    this.#o.onTickHook?.(t);
    const prevClose = Money.of(t.ltp).minus(Money.of(t.change)).toCanonicalString();
    let st = this.#session.get(t.key);
    const day = this.#sessionDay();
    if (!st || st.day !== day || !Money.of(st.prevClose).equals(Money.of(prevClose))) {
      // first tick, or a new session (IST date of the market clock changed, or prev close moved)
      st = { day, prevClose, open: t.ltp, high: t.ltp, low: t.ltp, week52High: st?.week52High ?? null, week52Low: st?.week52Low ?? null };
      this.#session.set(t.key, st);
    } else {
      st.open ??= t.ltp; st.high = hi(st.high, t.ltp); st.low = lo(st.low, t.ltp);
    }
    // a trade outside the stored 52-week range extends it (breakout days)
    if (st.week52High !== null) st.week52High = hi(st.week52High, t.ltp);
    if (st.week52Low !== null) st.week52Low = lo(st.week52Low, t.ltp);
    await this.#publish({ key: t.key, ltp: t.ltp, change: t.change, volume: t.volume, bid: t.bid, ask: t.ask, ...st, source: t.source, asOf: t.asOf, ingestTs: Date.now() });
  }

  /** Write + publish only if not older than the cached value (a late snapshot never overwrites a newer tick). */
  async #publish(m: TickMsg) {
    await this.#o.redis.eval(PUBLISH_IF_NEWER, 1, RK.quote(m.key), JSON.stringify(m), m.asOf, RK.ticksChannel);
  }
}
