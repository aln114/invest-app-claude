import type { FeedBadgeWire } from '@app/domain';

export interface FeedState {
  /** Badge last pushed by the gateway. */
  serverBadge: FeedBadgeWire | null;
  session: string | null;
  /** Upstream heartbeat time reported by the gateway (ISO). */
  heartbeatAt: string | null;
  /** When the app last heard anything from the gateway (ms epoch, local clock). */
  lastMessageAt: number | null;
  connected: boolean;
}

export const LIVE_SESSIONS = new Set(['OPEN', 'PRE_OPEN', 'SPECIAL']);

/**
 * What the screen shows. DELAYED if, during a live session, the upstream heartbeat is older than
 * staleAfterSec, or the app itself has heard nothing for that long (gateway or network down).
 * Strictly greater than the threshold: exactly 60.000 s old is still LIVE.
 */
export function feedView(now: number, f: FeedState, staleAfterSec: number): FeedBadgeWire {
  if (f.session !== null && !LIVE_SESSIONS.has(f.session)) return 'CLOSED';
  const limit = staleAfterSec * 1000;
  const hbAge = f.heartbeatAt ? now - Date.parse(f.heartbeatAt) : Number.POSITIVE_INFINITY;
  const msgAge = f.lastMessageAt !== null ? now - f.lastMessageAt : Number.POSITIVE_INFINITY;
  if (!f.connected && msgAge > limit) return 'DELAYED';
  if (hbAge > limit || msgAge > limit) return 'DELAYED';
  return f.serverBadge === 'DELAYED' ? 'DELAYED' : 'LIVE';
}
