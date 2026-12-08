import type { CalendarVersion } from './schemas.js';

export type MarketStatus = 'PRE_OPEN' | 'OPEN' | 'POST_CLOSE' | 'CLOSED' | 'HOLIDAY' | 'SPECIAL';
export interface MarketStatusResult {
  status: MarketStatus;
  /** Pre-open only: true until order_entry_end. */
  orderEntry?: boolean;
  label?: string;
  istDate: string;
  istTime: string; // HH:MM:SS
}

const fmts = new Map<string, Intl.DateTimeFormat>();
const fmtFor = (tz: string) => fmts.get(tz) ?? fmts.set(tz, new Intl.DateTimeFormat('en-GB', {
  timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short', hourCycle: 'h23',
})).get(tz)!;

function parts(now: Date, tz: string) {
  const p = Object.fromEntries(fmtFor(tz).formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:${p.second}`, weekday: p.weekday as string };
}

/** [start, end) in HH:MM against HH:MM:SS. */
const inWin = (t: string, w: { start: string; end: string }) => t >= `${w.start}:00` && t < `${w.end}:00`;

export function marketStatus(now: Date, cal: CalendarVersion): MarketStatusResult {
  const { date, time, weekday } = parts(now, cal.timezone);
  const base = { istDate: date, istTime: time };
  const special = cal.special_sessions.find((s) => s.date === date);
  if (special) {
    if (special.pre_open && inWin(time, special.pre_open)) return { ...base, status: 'PRE_OPEN', label: special.name };
    if (inWin(time, special.open)) return { ...base, status: 'SPECIAL', label: special.name };
  }
  const holiday = cal.holidays.find((h) => h.date === date);
  if (holiday) return { ...base, status: 'HOLIDAY', label: holiday.name };
  if ((cal.weekly_off as string[]).includes(weekday)) return { ...base, status: 'CLOSED' };
  const s = cal.sessions;
  if (inWin(time, s.pre_open)) return { ...base, status: 'PRE_OPEN', orderEntry: time < `${s.pre_open.order_entry_end}:00` };
  if (inWin(time, s.open)) return { ...base, status: 'OPEN' };
  if (inWin(time, s.post_close)) return { ...base, status: 'POST_CLOSE' };
  return { ...base, status: 'CLOSED' };
}

/** Streaming should run (and staleness matters) only in these states. */
export const isLiveSession = (s: MarketStatus) => s === 'OPEN' || s === 'PRE_OPEN' || s === 'SPECIAL';
