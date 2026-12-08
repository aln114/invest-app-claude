/**
 * Money: an opaque, branded wrapper over decimal.js (D-012).
 * - Never constructed from a JS number; only from canonical decimal strings or bigint paise.
 * - Never coerces to a primitive (valueOf/toString/toJSON throw or are explicit), so `+`, `<`,
 *   template literals and JSON.stringify cannot silently use float or string semantics.
 * - No rounding in compute. Rounding happens only in ./format.ts (display, HALF_UP, D-004).
 * - toStorageString() refuses values with > 4 dp, matching NUMERIC(18,4) without rounding.
 */
import { Decimal as DecimalBase } from 'decimal.js';

export const D = DecimalBase.clone({ precision: 60, rounding: DecimalBase.ROUND_HALF_UP, toExpNeg: -40, toExpPos: 40 });
export type Dec = InstanceType<typeof D>;

declare const qtyBrand: unique symbol;
/** Integer, non-negative share quantity. */
export type Qty = number & { readonly [qtyBrand]: 'Qty' };

export function qty(n: number): Qty {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(`quantity must be a non-negative integer, got ${String(n)}`);
  return n as Qty;
}

const CANONICAL = /^-?\d+(\.\d+)?$/;
const MAX_INT_DIGITS = 14; // NUMERIC(18,4)
const MAX_SCALE = 4;

declare const moneyBrand: unique symbol;

export class Money {
  declare readonly [moneyBrand]: 'Money';
  readonly #d: Dec;

  private constructor(d: Dec) {
    this.#d = d;
  }

  /** Parse an input amount (price, charge). Max 14 integer digits and 4 dp, like the DB column. */
  static of(value: string | Money): Money {
    if (value instanceof Money) return value;
    if (typeof value !== 'string') throw new TypeError('Money.of accepts a decimal string, never a JS number');
    const s = value.trim();
    if (!CANONICAL.test(s)) throw new RangeError(`not a canonical decimal amount: "${s}"`);
    const [intPart = '', frac = ''] = s.replace('-', '').split('.');
    if (frac.length > MAX_SCALE) throw new RangeError(`scale > ${MAX_SCALE} dp: "${s}"`);
    if (intPart.replace(/^0+/, '').length > MAX_INT_DIGITS) throw new RangeError(`precision > ${MAX_INT_DIGITS} integer digits: "${s}"`);
    return new Money(new D(s));
  }

  static zero(): Money {
    return new Money(new D(0));
  }

  /** Internal escape hatch for domain modules that need Decimal maths (e.g. XIRR). */
  static fromDecimal(d: Dec): Money {
    if (!d.isFinite()) throw new RangeError('Money must be finite');
    return new Money(d);
  }

  toDecimal(): Dec {
    return this.#d;
  }

  plus(o: Money): Money { return new Money(this.#d.plus(o.#d)); }
  minus(o: Money): Money { return new Money(this.#d.minus(o.#d)); }
  times(q: Qty): Money { return new Money(this.#d.times(qty(q))); }
  /** this x num / den, exact to 60 significant digits. Used for pro-rata splits. */
  timesRatio(num: Qty, den: Qty): Money {
    if (den === 0) throw new RangeError('division by zero quantity');
    return new Money(this.#d.times(num).div(den));
  }
  /** this / other as a Ratio (e.g. P&L %). */
  ratioTo(o: Money): Ratio {
    if (o.#d.isZero()) throw new RangeError('ratio to zero');
    return Ratio.fromDecimal(this.#d.div(o.#d));
  }
  neg(): Money { return new Money(this.#d.neg()); }
  abs(): Money { return new Money(this.#d.abs()); }
  equals(o: Money): boolean { return this.#d.eq(o.#d); }
  cmp(o: Money): -1 | 0 | 1 { return this.#d.cmp(o.#d) as -1 | 0 | 1; }
  lt(o: Money): boolean { return this.#d.lt(o.#d); }
  lte(o: Money): boolean { return this.#d.lte(o.#d); }
  gt(o: Money): boolean { return this.#d.gt(o.#d); }
  gte(o: Money): boolean { return this.#d.gte(o.#d); }
  isZero(): boolean { return this.#d.isZero(); }
  isNegative(): boolean { return this.#d.isNegative() && !this.#d.isZero(); }

  /** For NUMERIC(18,4) columns. Throws instead of rounding. */
  toStorageString(): string {
    if (this.#d.decimalPlaces() > MAX_SCALE) throw new RangeError(`scale > ${MAX_SCALE} dp; refusing to round before display`);
    return this.#d.toFixed(MAX_SCALE);
  }

  /** Exact canonical decimal string for I/O boundaries (e.g. provider payloads). Never rounds. */
  toCanonicalString(): string {
    if (this.#d.decimalPlaces() > MAX_SCALE) throw new RangeError(`scale > ${MAX_SCALE} dp; refusing to round before display`);
    return this.#d.toFixed();
  }

  valueOf(): never { throw new TypeError('Money cannot be used as a primitive; use Money methods'); }
  toString(): never { throw new TypeError('Money has no implicit string form; use formatINR or toStorageString'); }
  toJSON(): never { throw new TypeError('Serialise Money explicitly with toStorageString()'); }
  [Symbol.toPrimitive](): never { throw new TypeError('Money cannot be used as a primitive; use Money methods'); }
}

declare const ratioBrand: unique symbol;
export class Ratio {
  declare readonly [ratioBrand]: 'Ratio';
  readonly #d: Dec;
  private constructor(d: Dec) { this.#d = d; }
  static fromDecimal(d: Dec): Ratio { return new Ratio(d); }
  static of(s: string): Ratio {
    if (typeof s !== 'string' || !CANONICAL.test(s)) throw new RangeError(`not a canonical decimal ratio: "${String(s)}"`);
    return new Ratio(new D(s));
  }
  toDecimal(): Dec { return this.#d; }
  valueOf(): never { throw new TypeError('Ratio cannot be used as a primitive'); }
  [Symbol.toPrimitive](): never { throw new TypeError('Ratio cannot be used as a primitive'); }
}
