/**
 * Ingest: one upstream stream per provider, subscribed to the union of watched symbols.
 * Tick -> Redis latest-quote cache + pub/sub. Reconnect -> snapshot gap fill. Heartbeat -> feed:state.
 */
import type { Redis } from 'ioredis';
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
  /** Always include these keys (home index tiles). */
  pinned?: string[];
}

export class Ingest {
  #o: IngestOptions;
  #stream: StreamHandle | null = null;
  #keys = new Set<string>();
  #lastStatus: FeedStatus | null = null;
  #everConnected = false;
  #clockTimer: NodeJS.Timeout | null = null;

  constructor(o: IngestOptions) { this.#o = o; }

  #known = new Set<string>();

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
    await redisSub.subscribe(RK.watchChanged);
    redisSub.on('message', (ch) => { if (ch === RK.watchChanged) this.#safe('refresh_keys', this.#refreshKeys()); });
    await this.#writeClock();
    this.#clockTimer = setInterval(() => { this.#safe('clock', this.#writeClock()); }, 1000);
    this.#o.log.info({ event: 'ingest_started', provider: provider.id, count: this.#keys.size }, 'ingest started');
  }

  async stop(): Promise<void> {
    if (this.#clockTimer) clearInterval(this.#clockTimer);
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
    const next = new Set([...(this.#o.pinned ?? []), ...Object.entries(ref).filter(([k, n]) => Number.parseInt(n, 10) > 0 && this.#known.has(k)).map(([k]) => k)]);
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
      await this.#publish({ key, ltp: q.ltp, change: q.change, volume: q.volume, bid: q.depth?.bids[0]?.price ?? null, ask: q.depth?.asks[0]?.price ?? null, source: q.source, asOf: q.asOf, ingestTs: Date.now(), snapshot: true });
    }));
    const failed = res.filter((r) => r.status === 'rejected').length;
    if (failed) this.#o.log.warn({ event: 'snapshot_partial', count: failed }, 'some snapshots failed');
  }

  async #onTick(t: Tick) {
    this.#o.metrics?.ticksIn.inc({ provider: this.#o.provider.id });
    this.#o.metrics?.tickLag.observe({ stage: 'ingest' }, Date.now() - Date.parse(t.asOf));
    await this.#publish({ key: t.key, ltp: t.ltp, change: t.change, volume: t.volume, bid: t.bid, ask: t.ask, source: t.source, asOf: t.asOf, ingestTs: Date.now() });
  }

  /** Write + publish only if not older than the cached value (a late snapshot never overwrites a newer tick). */
  async #publish(m: TickMsg) {
    await this.#o.redis.eval(PUBLISH_IF_NEWER, 1, RK.quote(m.key), JSON.stringify(m), m.asOf, RK.ticksChannel);
  }
}
