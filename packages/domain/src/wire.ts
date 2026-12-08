/** Client <-> gateway WebSocket protocol (pure types; safe for the app to import). */
export interface WireQuote {
  key: string;
  ltp: string;
  change: string;
  volume: number;
  bid: string | null;
  ask: string | null;
  prevClose: string;
  open: string | null;
  high: string | null;
  low: string | null;
  week52High: string | null;
  week52Low: string | null;
  source: string;
  asOf: string;
  /** true when this value came from a post-reconnect snapshot (gap fill) */
  snapshot?: boolean;
}
export type FeedBadgeWire = 'LIVE' | 'DELAYED' | 'CLOSED';
export type ClientMsg = { op: 'sub'; keys: string[] } | { op: 'unsub'; keys: string[] } | { op: 'ping' };
export type ServerMsg =
  | { type: 'batch'; sentAt: string; quotes: WireQuote[] }
  | { type: 'feed'; badge: FeedBadgeWire; heartbeatAt: string | null; /** age of heartbeatAt on the server's clock when sent */ heartbeatAgeMs: number | null; session: string; source: string }
  | { type: 'error'; code: string; msg: string }
  | { type: 'pong' };
