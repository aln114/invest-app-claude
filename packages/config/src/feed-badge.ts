import { isLiveSession, marketStatus } from './market-calendar.js';
import type { CalendarVersion } from './schemas.js';

export type FeedBadge = 'LIVE' | 'DELAYED' | 'CLOSED';
export interface FeedState {
  /** Instant used for the market session (wall clock, or replay clock for the mock). */
  marketClock: Date;
  /** Last upstream heartbeat (D-003), or null if never. */
  heartbeatAt: Date | null;
  now: Date;
}

/** Live/Delayed/Closed badge. DELAYED when the feed heartbeat is older than staleAfterSec in a live session. */
export function feedBadge(s: FeedState, cal: CalendarVersion, staleAfterSec: number): { badge: FeedBadge; heartbeatAgeSec: number | null; session: string } {
  const m = marketStatus(s.marketClock, cal);
  const age = s.heartbeatAt ? (s.now.getTime() - s.heartbeatAt.getTime()) / 1000 : null;
  if (!isLiveSession(m.status)) return { badge: 'CLOSED', heartbeatAgeSec: age, session: m.status };
  return { badge: age !== null && age <= staleAfterSec ? 'LIVE' : 'DELAYED', heartbeatAgeSec: age, session: m.status };
}
