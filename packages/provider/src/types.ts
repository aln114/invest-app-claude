/**
 * MarketDataProvider contract (docs/DATA.md). All prices are canonical decimal strings at this
 * boundary (parse with Money.of). Every market value carries `source` and `asOf` (ISO UTC).
 */
export type Exchange = 'NSE' | 'BSE';
export type Segment = 'EQ' | 'INDEX' | 'ETF' | 'SME';

/** Instrument key: "<NSE|BSE|IDX>:<SYMBOL>", e.g. "NSE:RELIANCE", "IDX:NIFTY 50". */
export type InstrumentKey = string;

export interface Instrument {
  key: InstrumentKey;
  token: string;
  symbol: string;
  name: string;
  exchange: Exchange;
  segment: Segment;
  isin: string | null;
  lotSize: number;
  tickSize: string;
  sector: string | null;
  source: string;
  asOf: string;
}

export interface Tick {
  key: InstrumentKey;
  ltp: string;
  /** ltp - prevClose, exact. Percentages are computed in the display layer. */
  change: string;
  volume: number;
  bid: string | null;
  ask: string | null;
  /** Exchange timestamp of this trade/update, ISO UTC. */
  exchangeTs: string;
  source: string;
  asOf: string;
}

export interface DepthLevel { price: string; qty: number; orders: number }

export interface Quote {
  key: InstrumentKey;
  ltp: string;
  open: string;
  high: string;
  low: string;
  prevClose: string;
  change: string;
  volume: number;
  week52Low: string | null;
  week52High: string | null;
  depth: { bids: DepthLevel[]; asks: DepthLevel[] } | null;
  source: string;
  asOf: string;
}

export interface IndexQuote {
  key: InstrumentKey;
  name: string;
  value: string;
  prevClose: string;
  change: string;
  source: string;
  asOf: string;
}

export type Interval = '1m' | '1d';
export interface Candle { ts: string; open: string; high: string; low: string; close: string; volume: number; source: string; asOf: string }

export type FeedStatus = 'connecting' | 'connected' | 'disconnected' | 'closed';
export interface StreamHooks {
  onStatus?: (s: FeedStatus) => void;
  /** Feed-level liveness (D-003). Fires at least every few seconds while the upstream is healthy. */
  onHeartbeat?: (asOf: string) => void;
}
export interface StreamHandle {
  setSymbols(keys: InstrumentKey[]): void;
  close(): void;
}

export interface MarketDataProvider {
  readonly id: string;
  connectStream(keys: InstrumentKey[], onTick: (t: Tick) => void, hooks?: StreamHooks): StreamHandle;
  getQuote(key: InstrumentKey): Promise<Quote>;
  getHistorical(key: InstrumentKey, interval: Interval, from: Date, to: Date): Promise<Candle[]>;
  getInstruments(): Promise<Instrument[]>;
  getIndices(): Promise<IndexQuote[]>;
}
