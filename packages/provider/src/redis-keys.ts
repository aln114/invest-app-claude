/** Redis keys and channels shared by ingest (workers), gateway and api. Server-side only. */
export const RK = {
  ticksChannel: 'ticks',
  quote: (key: string) => `q:${key}`,
  watchRefcount: 'watch:refcount',
  watchChanged: 'watch:changed',
  instrumentKeys: 'instruments:keys', // set of valid instrument keys (written by ingest)
  feedState: 'feed:state', // hash: provider, status, heartbeatAt, marketClock, source
};
/** Payload published on RK.ticksChannel. */
export interface TickMsg {
  key: string; ltp: string; change: string; volume: number; bid: string | null; ask: string | null;
  source: string; asOf: string; ingestTs: number; snapshot?: boolean;
}
