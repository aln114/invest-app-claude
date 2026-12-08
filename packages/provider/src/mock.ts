/**
 * MockProvider: replays fixtures/replay days at 1x/10x/100x with scripted feed faults.
 * Default provider for dev and CI (hard rule). Never touches the network.
 */
import { Money } from '@app/domain';
import { findFixturesDir, listDays, loadDay, loadInstruments, type ReplayDay } from './replay.js';
import { realScheduler, type Scheduler } from './scheduler.js';
import type {
  Candle, FeedStatus, IndexQuote, Instrument, InstrumentKey, Interval, MarketDataProvider, Quote, StreamHandle, StreamHooks, Tick,
} from './types.js';

export type ReplaySpeed = 1 | 10 | 100;
/** Fault script, in wall-clock seconds since the engine started. */
export interface FaultEvent { at: number; type: 'disconnect' | 'freeze'; duration: number }
export const SCENARIOS: Record<string, FaultEvent[]> = {
  normal: [],
  reconnect: [{ at: 10, type: 'disconnect', duration: 3 }],
  gaps: [{ at: 30, type: 'disconnect', duration: 10 }, { at: 90, type: 'disconnect', duration: 5 }],
  stale: [{ at: 20, type: 'freeze', duration: 75 }],
  /** M1 app e2e: 30 s of normal ticks (tick-to-screen), then a 90 s frozen feed (stale at 60 s). */
  e2e: [{ at: 30, type: 'freeze', duration: 90 }],
};

export interface MockProviderOptions {
  fixturesDir?: string;
  days?: string[];
  speed?: ReplaySpeed;
  scenario?: keyof typeof SCENARIOS | FaultEvent[];
  /** Seconds after the session open to start the replay from. */
  startAtSec?: number;
  /** Stamp ticks with wall-clock time (true, default) or the recorded time (false). */
  rebase?: boolean;
  /** Loop to the first day after the last one (default true). */
  loop?: boolean;
  scheduler?: Scheduler;
  stepMs?: number;
  heartbeatMs?: number;
}

interface SymState { ltp: string; open: string | null; high: string | null; low: string | null; volume: number; bid: string | null; ask: string | null; lastT: number | null }
interface Sub { keys: Set<InstrumentKey>; onTick: (t: Tick) => void; hooks: StreamHooks; open: boolean }

const sub = (a: string, b: string) => Money.of(a).minus(Money.of(b)).toCanonicalString();
const max = (a: string | null, b: string) => (a === null || Money.of(b).gt(Money.of(a)) ? b : a);
const min = (a: string | null, b: string) => (a === null || Money.of(b).lt(Money.of(a)) ? b : a);

export class MockProvider implements MarketDataProvider {
  readonly id = 'mock';
  readonly #dir: string;
  readonly #days: string[];
  readonly #opt: Required<Pick<MockProviderOptions, 'speed' | 'rebase' | 'loop' | 'stepMs' | 'heartbeatMs' | 'startAtSec'>>;
  readonly #faults: FaultEvent[];
  readonly #sch: Scheduler;
  #dayIdx = 0;
  #day!: ReplayDay;
  #cursor = 0; // index into day.ticks
  #replayT = 0; // recorded epoch ms
  #state = new Map<InstrumentKey, SymState>();
  #subs = new Set<Sub>();
  #timer: unknown = null;
  #startedAt: number | null = null;
  #lastHeartbeat = 0;
  #status: FeedStatus = 'closed';
  #ended = false;

  constructor(opts: MockProviderOptions = {}) {
    this.#dir = opts.fixturesDir ?? findFixturesDir();
    this.#days = opts.days ?? listDays(this.#dir);
    if (this.#days.length === 0) throw new Error('no replay days');
    this.#opt = {
      speed: opts.speed ?? 1, rebase: opts.rebase ?? true, loop: opts.loop ?? true,
      stepMs: opts.stepMs ?? 50, heartbeatMs: opts.heartbeatMs ?? 1000, startAtSec: opts.startAtSec ?? 0,
    };
    if (![1, 10, 100].includes(this.#opt.speed)) throw new RangeError('speed must be 1, 10 or 100');
    const sc = opts.scenario ?? 'normal';
    this.#faults = typeof sc === 'string' ? (SCENARIOS[sc] ?? (() => { throw new Error(`unknown scenario ${sc}`); })()) : sc;
    this.#sch = opts.scheduler ?? realScheduler;
    this.#loadDay(0);
    this.#seek(this.#day.sessionStartMs + this.#opt.startAtSec * 1000);
  }

  get source(): string { return `mock:${this.#day.source}`; }
  get replayDate(): string { return this.#day.date; }
  get replayTime(): Date { return new Date(this.#replayT); }

  #loadDay(i: number) {
    this.#dayIdx = i;
    this.#day = loadDay(this.#dir, this.#days[i]!);
    this.#cursor = 0;
    this.#replayT = this.#day.sessionStartMs;
    this.#state.clear();
    for (const [k, pc] of Object.entries(this.#day.prevClose)) {
      this.#state.set(k, { ltp: pc, open: null, high: null, low: null, volume: 0, bid: null, ask: null, lastT: null });
    }
  }

  /** Apply recorded ticks up to time t without delivering them. */
  #seek(t: number) { this.#advanceTo(t, false); }

  #advanceTo(t: number, deliver: boolean) {
    const ticks = this.#day.ticks;
    while (this.#cursor < ticks.length && ticks[this.#cursor]!.t <= t) {
      const r = ticks[this.#cursor++]!;
      const s = this.#state.get(r.s);
      if (!s) continue;
      s.ltp = r.ltp; s.open ??= r.ltp; s.high = max(s.high, r.ltp); s.low = min(s.low, r.ltp);
      s.volume = r.v; s.bid = r.b ?? null; s.ask = r.a ?? null; s.lastT = r.t;
      if (deliver) this.#deliver(r.s, s, r.t);
    }
    this.#replayT = t;
    if (this.#cursor >= ticks.length) {
      if (this.#opt.loop) this.#loadDay((this.#dayIdx + 1) % this.#days.length);
      else this.#ended = true;
    }
  }

  #stamp(recorded: number): string { return new Date(this.#opt.rebase ? this.#sch.now() : recorded).toISOString(); }

  #deliver(key: InstrumentKey, s: SymState, recordedT: number) {
    const ts = this.#stamp(recordedT);
    const tick: Tick = {
      key, ltp: s.ltp, change: sub(s.ltp, this.#day.prevClose[key]!), volume: s.volume, bid: s.bid, ask: s.ask,
      exchangeTs: ts, source: this.source, asOf: ts,
    };
    for (const x of this.#subs) if (x.open && x.keys.has(key)) x.onTick(tick);
  }

  #fault(): FaultEvent | undefined {
    if (this.#startedAt === null) return undefined;
    const el = (this.#sch.now() - this.#startedAt) / 1000;
    return this.#faults.find((f) => el >= f.at && el < f.at + f.duration);
  }

  #setStatus(s: FeedStatus) {
    if (s === this.#status) return;
    this.#status = s;
    for (const x of this.#subs) if (x.open) x.hooks.onStatus?.(s);
  }

  #loop = () => {
    this.#timer = null;
    if (this.#subs.size === 0) return;
    const f = this.#fault();
    const frozen = f?.type === 'freeze';
    const down = f?.type === 'disconnect';
    this.#setStatus(down ? 'disconnected' : 'connected');
    if (!frozen && !this.#ended) {
      // While disconnected the market moves on but nothing is delivered (consumer must gap-fill).
      this.#advanceTo(this.#replayT + this.#opt.stepMs * this.#opt.speed, !down);
    }
    if (!down && !frozen && this.#sch.now() - this.#lastHeartbeat >= this.#opt.heartbeatMs) {
      this.#lastHeartbeat = this.#sch.now();
      const hb = new Date(this.#sch.now()).toISOString();
      for (const x of this.#subs) if (x.open) x.hooks.onHeartbeat?.(hb);
    }
    this.#timer = this.#sch.setTimeout(this.#loop, this.#opt.stepMs);
  };

  connectStream(keys: InstrumentKey[], onTick: (t: Tick) => void, hooks: StreamHooks = {}): StreamHandle {
    const s: Sub = { keys: new Set(keys), onTick, hooks, open: true };
    this.#subs.add(s);
    hooks.onStatus?.('connecting');
    if (this.#startedAt === null) this.#startedAt = this.#sch.now();
    if (this.#status === 'connected') hooks.onStatus?.('connected');
    if (this.#timer === null) this.#timer = this.#sch.setTimeout(this.#loop, 0);
    return {
      setSymbols: (k) => { s.keys = new Set(k); },
      close: () => {
        s.open = false;
        this.#subs.delete(s);
        hooks.onStatus?.('closed');
        if (this.#subs.size === 0 && this.#timer !== null) { this.#sch.clearTimeout(this.#timer); this.#timer = null; this.#status = 'closed'; }
      },
    };
  }

  async getQuote(key: InstrumentKey): Promise<Quote> {
    await Promise.resolve();
    const s = this.#state.get(key);
    if (!s) throw new Error(`unknown instrument ${key}`);
    const pc = this.#day.prevClose[key]!;
    const w = this.#day.w52[key];
    const asOf = this.#stamp(s.lastT ?? this.#replayT);
    const step = key.startsWith('IDX:') ? null : Money.of('0.05');
    let depth: Quote['depth'] = null;
    if (step && s.bid && s.ask) {
      const lvl = (p: string, i: number, dir: 1 | -1) => {
        let m = Money.of(p);
        for (let j = 0; j < i; j++) m = dir > 0 ? m.plus(step) : m.minus(step);
        return { price: m.toCanonicalString(), qty: 100 * (i + 1) + (s.volume % 97), orders: i + 1 };
      };
      depth = { bids: [0, 1, 2, 3, 4].map((i) => lvl(s.bid!, i, -1)), asks: [0, 1, 2, 3, 4].map((i) => lvl(s.ask!, i, 1)) };
    }
    return {
      key, ltp: s.ltp, open: s.open ?? pc, high: s.high ?? pc, low: s.low ?? pc, prevClose: pc, change: sub(s.ltp, pc),
      volume: s.volume, week52Low: w?.[0] ?? null, week52High: w?.[1] ?? null, depth, source: this.source, asOf,
    };
  }

  async getHistorical(key: InstrumentKey, interval: Interval, from: Date, to: Date): Promise<Candle[]> {
    await Promise.resolve();
    const out: Candle[] = [];
    for (let i = 0; i <= this.#dayIdx; i++) {
      const day = loadDay(this.#dir, this.#days[i]!);
      const limit = i === this.#dayIdx ? this.#replayT : Number.POSITIVE_INFINITY;
      const buckets = new Map<number, Candle>();
      for (const t of day.ticks) {
        if (t.s !== key || t.t > limit || t.t < from.getTime() || t.t > to.getTime()) continue;
        const b = interval === '1m' ? Math.floor(t.t / 60_000) * 60_000 : day.sessionStartMs;
        const c = buckets.get(b);
        if (!c) buckets.set(b, { ts: new Date(b).toISOString(), open: t.ltp, high: t.ltp, low: t.ltp, close: t.ltp, volume: t.v, source: `mock:${day.source}`, asOf: new Date(t.t).toISOString() });
        else { c.high = max(c.high, t.ltp); c.low = min(c.low, t.ltp); c.close = t.ltp; c.volume = t.v; c.asOf = new Date(t.t).toISOString(); }
      }
      // volume in a candle = cumulative at end - cumulative at start of bucket
      let prevCum = 0;
      for (const c of [...buckets.values()].sort((a, b) => (a.ts < b.ts ? -1 : 1))) { const cum = c.volume; c.volume = cum - prevCum; prevCum = cum; out.push(c); }
    }
    return out;
  }

  async getInstruments(): Promise<Instrument[]> {
    await Promise.resolve();
    return loadInstruments(this.#dir, new Date(this.#sch.now()).toISOString());
  }

  async getIndices(): Promise<IndexQuote[]> {
    const inst = (await this.getInstruments()).filter((i) => i.segment === 'INDEX');
    return Promise.all(inst.map(async (i) => {
      const q = await this.getQuote(i.key);
      return { key: i.key, name: i.name, value: q.ltp, prevClose: q.prevClose, change: q.change, source: q.source, asOf: q.asOf };
    }));
  }
}
