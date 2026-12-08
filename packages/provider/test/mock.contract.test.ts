import { ManualScheduler, MockProvider, type MarketDataProvider } from '../src/index.js';
import { providerContract } from './contract.js';

const sch = new WeakMap<MarketDataProvider, ManualScheduler>();
providerContract('MockProvider (replay, manual clock, 100x)', {
  sampleKeys: ['NSE:RELIANCE', 'NSE:TCS', 'IDX:NIFTY 50'],
  make() {
    const s = new ManualScheduler();
    // start an hour into day 1 so a full day of 1-min candles exists before the cursor
    const p = new MockProvider({ speed: 100, scheduler: s, startAtSec: 3600 });
    sch.set(p, s);
    return p;
  },
  advance(p, ms) { sch.get(p)!.advance(ms); return Promise.resolve(); },
});
