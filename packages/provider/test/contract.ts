/**
 * Adapter contract suite. Every MarketDataProvider adapter (mock now; Angel One, Groww, Kite,
 * licensed vendor later, against recorded fixtures) must pass this unchanged.
 */
import { describe, expect, it } from 'vitest';
import { Money } from '@app/domain';
import type { MarketDataProvider, Tick } from '../src/index.js';

const DEC = /^-?\d+(\.\d{1,4})?$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const HOME_INDICES = ['IDX:NIFTY 50', 'IDX:SENSEX', 'IDX:NIFTY BANK', 'IDX:NIFTY MIDCAP 100'];

export interface ContractHarness {
  make(): MarketDataProvider;
  /** Drive time forward (manual scheduler) or wait (real). */
  advance(p: MarketDataProvider, ms: number): Promise<void>;
  sampleKeys: string[];
}

export function providerContract(name: string, h: ContractHarness) {
  describe(`MarketDataProvider contract: ${name}`, () => {
    it('getInstruments: unique keys, valid fields', async () => {
      const list = await h.make().getInstruments();
      expect(list.length).toBeGreaterThan(0);
      expect(new Set(list.map((i) => i.key)).size).toBe(list.length);
      for (const i of list) {
        expect(i.key).toMatch(/^(NSE|BSE|IDX):.+/);
        expect(['NSE', 'BSE']).toContain(i.exchange);
        expect(Number.isSafeInteger(i.lotSize) && i.lotSize > 0).toBe(true);
        expect(i.tickSize).toMatch(DEC);
        expect(i.source).toBeTruthy();
        expect(i.asOf).toMatch(ISO);
      }
    });

    it('getQuote: decimal strings, OHLC consistent, source + asOf', async () => {
      const p = h.make();
      await h.advance(p, 0);
      for (const k of h.sampleKeys) {
        const q = await p.getQuote(k);
        for (const f of [q.ltp, q.open, q.high, q.low, q.prevClose, q.change]) expect(f).toMatch(DEC);
        expect(Money.of(q.low).lte(Money.of(q.high))).toBe(true);
        expect(Money.of(q.ltp).minus(Money.of(q.prevClose)).equals(Money.of(q.change))).toBe(true);
        expect(q.source.length).toBeGreaterThan(0);
        expect(q.asOf).toMatch(ISO);
        if (q.depth) {
          expect(q.depth.bids.length).toBeLessThanOrEqual(5);
          for (const l of [...q.depth.bids, ...q.depth.asks]) expect(l.price).toMatch(DEC);
        }
      }
    });

    it('getIndices: includes the four home indices', async () => {
      const idx = await h.make().getIndices();
      for (const k of HOME_INDICES) expect(idx.map((i) => i.key)).toContain(k);
      for (const i of idx) { expect(i.value).toMatch(DEC); expect(i.asOf).toMatch(ISO); expect(i.source).toBeTruthy(); }
    });

    it('connectStream: only subscribed keys, source + asOf, monotonic volume, setSymbols, close', async () => {
      const p = h.make();
      const got: Tick[] = [];
      const statuses: string[] = [];
      let hb = 0;
      const [a, b] = h.sampleKeys;
      const s = p.connectStream([a!], (t) => got.push(t), { onStatus: (x) => statuses.push(x), onHeartbeat: () => hb++ });
      await h.advance(p, 30_000);
      expect(got.length).toBeGreaterThan(0);
      expect(new Set(got.map((t) => t.key))).toEqual(new Set([a]));
      expect(statuses).toContain('connected');
      expect(hb).toBeGreaterThan(0);
      for (const t of got) {
        expect(t.ltp).toMatch(DEC); expect(t.change).toMatch(DEC);
        expect(t.asOf).toMatch(ISO); expect(t.exchangeTs).toMatch(ISO); expect(t.source).toBeTruthy();
        expect(Number.isSafeInteger(t.volume)).toBe(true);
      }
      for (let i = 1; i < got.length; i++) expect(got[i]!.volume).toBeGreaterThanOrEqual(got[i - 1]!.volume);
      s.setSymbols([b!]);
      got.length = 0;
      await h.advance(p, 30_000);
      expect(new Set(got.map((t) => t.key))).toEqual(new Set([b]));
      s.close();
      got.length = 0;
      await h.advance(p, 10_000);
      expect(got).toHaveLength(0);
    });

    it('getHistorical 1m: ascending, OHLC consistent', async () => {
      const p = h.make();
      await h.advance(p, 0);
      const c = await p.getHistorical(h.sampleKeys[0]!, '1m', new Date('2000-01-01'), new Date('2100-01-01'));
      expect(c.length).toBeGreaterThan(0);
      for (let i = 0; i < c.length; i++) {
        const x = c[i]!;
        if (i) expect(x.ts > c[i - 1]!.ts).toBe(true);
        const [o, hi, lo, cl] = [x.open, x.high, x.low, x.close].map((v) => Money.of(v));
        expect(lo!.lte(o!) && lo!.lte(cl!) && hi!.gte(o!) && hi!.gte(cl!)).toBe(true);
        expect(x.volume).toBeGreaterThanOrEqual(0);
        expect(x.source).toBeTruthy();
        expect(x.asOf).toMatch(ISO);
      }
    });
  });
}
