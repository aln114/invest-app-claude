/** Display formatting for the app. All rounding happens here (via @app/domain), never earlier. */
import { Money, formatCompactIndian, formatINR, formatPercent } from '@app/domain';

const timeFmt = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const dateFmt = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' });

/** "14:05:09 IST" from an ISO UTC instant (stored UTC, shown IST). */
export function istTime(iso: string): string { return `${timeFmt.format(new Date(iso))} IST`; }
export function istDay(iso: string): string { return dateFmt.format(new Date(iso)); }

export function price(s: string, opts: { index?: boolean } = {}): string {
  return opts.index ? formatINR(Money.of(s)).replace('₹', '') : formatINR(Money.of(s));
}

export type Direction = 'up' | 'down' | 'flat';
export interface ChangeView { abs: string; pct: string; dir: Direction }

/** "+₹12.30" / "+0.80%" from change and previous close (percent computed only here). */
export function changeView(change: string, prevClose: string, opts: { index?: boolean } = {}): ChangeView {
  const c = Money.of(change);
  const dir: Direction = c.isZero() ? 'flat' : c.isNegative() ? 'down' : 'up';
  const sign = dir === 'up' ? '+' : dir === 'down' ? '-' : '';
  const abs = `${sign}${price(c.abs().toCanonicalString(), opts)}`;
  const pc = Money.of(prevClose);
  const pct = pc.isZero() ? '—' : `${sign}${formatPercent(c.abs().ratioTo(pc))}`;
  return { abs, pct, dir };
}

export function volume(n: number): string { return formatCompactIndian(n); }
