import type { FeedBadgeWire } from '@app/domain';

export interface FeedState {
  /** Badge last pushed by the gateway. */
  serverBadge: FeedBadgeWire | null;
  session: string | null;
  /** Upstream heartbeat time (ISO, for display only). */
  heartbeatAt: string | null;
  /** Heartbeat age measured on the server's clock when the feed message was sent. */
  heartbeatAgeMs: number | null;
  /** Local time (this device) when that feed message arrived. */
  feedReceivedAt: number | null;
  /** Local time when the app last heard anything from the gateway. */
  lastMessageAt: number | null;
  connected: boolean;
}

export const LIVE_SESSIONS = new Set(['OPEN', 'PRE_OPEN', 'SPECIAL']);

/**
 * What the screen shows. DELAYED if, during a live session, the upstream heartbeat is older than
 * staleAfterSec, or the app has heard nothing for that long (gateway or network down).
 * Ages combine the server-measured age with local elapsed time, so a wrong phone clock cannot
 * fake or hide staleness. Strictly greater than the threshold: exactly 60.000 s is still LIVE.
 */
export function feedView(now: number, f: FeedState, staleAfterSec: number): FeedBadgeWire {
  if (f.session !== null && !LIVE_SESSIONS.has(f.session)) return 'CLOSED';
  const limit = staleAfterSec * 1000;
  const hbAge = f.heartbeatAgeMs !== null && f.feedReceivedAt !== null ? f.heartbeatAgeMs + (now - f.feedReceivedAt) : Number.POSITIVE_INFINITY;
  const msgAge = f.lastMessageAt !== null ? now - f.lastMessageAt : Number.POSITIVE_INFINITY;
  if (hbAge > limit || msgAge > limit) return 'DELAYED';
  return f.serverBadge === 'DELAYED' ? 'DELAYED' : 'LIVE';
}

/** Age of a server-stamped value, skew-safe: (serverTime - asOf) + local time since receipt. */
export function ageMs(asOf: string, serverTime: string, receivedAt: number, now: number): number {
  return Date.parse(serverTime) - Date.parse(asOf) + (now - receivedAt);
}
