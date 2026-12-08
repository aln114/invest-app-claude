/** Display-only formatting. The only place rounding happens (HALF_UP, D-004). */
import { D, type Money, type Ratio } from './money.js';

/** Group an unsigned integer digit string the Indian way: 1,23,45,678. */
function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  let rest = digits.slice(0, -3);
  const parts: string[] = [];
  while (rest.length > 2) { parts.unshift(rest.slice(-2)); rest = rest.slice(0, -2); }
  if (rest) parts.unshift(rest);
  return `${parts.join(',')},${last3}`;
}

export function formatIndianInteger(n: number | bigint): string {
  if (typeof n === 'number' && !Number.isSafeInteger(n)) throw new RangeError('integer expected');
  const s = String(n);
  return s.startsWith('-') ? `-${groupIndian(s.slice(1))}` : groupIndian(s);
}

/** Fixed-point string, HALF_UP, no grouping. Display only. */
export function formatFixed(m: Money, dp = 2): string {
  return m.toDecimal().toDecimalPlaces(dp, D.ROUND_HALF_UP).toFixed(dp);
}

export function formatINR(m: Money, opts: { dp?: number; symbol?: '₹' | 'Rs ' } = {}): string {
  const dp = opts.dp ?? 2;
  const sym = opts.symbol ?? '₹';
  const rounded = m.toDecimal().toDecimalPlaces(dp, D.ROUND_HALF_UP);
  const neg = rounded.isNegative() && !rounded.isZero();
  const [i = '0', f] = rounded.abs().toFixed(dp).split('.');
  return `${neg ? '-' : ''}${sym}${groupIndian(i)}${f !== undefined ? `.${f}` : ''}`;
}

/** Ratio -> "7.39%". */
export function formatPercent(r: Ratio, dp = 2): string {
  return `${r.toDecimal().times(100).toDecimalPlaces(dp, D.ROUND_HALF_UP).toFixed(dp)}%`;
}
