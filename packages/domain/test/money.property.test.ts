import { describe, it } from 'vitest';
import fc from 'fast-check';
import { D, Money, qty } from '../src/index.js';
const EPS = Money.fromDecimal(new D('1e-40')); // 60-digit working precision; far below a paisa

const amount = fc
  .tuple(fc.bigInt({ min: -(10n ** 13n), max: 10n ** 13n }), fc.integer({ min: 0, max: 9999 }))
  .map(([i, f]) => Money.of(`${i < 0n ? '-' : ''}${i < 0n ? -i : i}.${String(f).padStart(4, '0')}`));
const q = fc.integer({ min: 1, max: 1_000_000 }).map(qty);
const runs = { numRuns: 1000 };

describe('Money properties (1,000 runs)', () => {
  it('addition commutes and is exactly invertible', () => {
    fc.assert(fc.property(amount, amount, (a, b) => a.plus(b).equals(b.plus(a)) && a.plus(b).minus(b).equals(a)), runs);
  });
  it('addition is associative', () => {
    fc.assert(fc.property(amount, amount, amount, (a, b, c) => a.plus(b).plus(c).equals(a.plus(b.plus(c)))), runs);
  });
  it('pro-rata split over parts sums back to the whole', () => {
    fc.assert(
      fc.property(amount, q, q, (a, x, y) => {
        const total = qty(x + y);
        return a.timesRatio(x, total).plus(a.timesRatio(y, total)).minus(a).abs().lte(EPS);
      }),
      runs,
    );
  });
  it('times(q) then timesRatio(1,q) round-trips', () => {
    fc.assert(fc.property(amount, q, (a, n) => a.times(n).timesRatio(qty(1), n).equals(a)), runs);
  });
});
