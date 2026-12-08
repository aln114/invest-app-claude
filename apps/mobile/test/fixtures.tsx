import type { ReactNode } from 'react';
import type { WireQuote } from '@app/domain';
import { ApiClient } from '../src/data/api';
import { AppDataProvider } from '../src/data/context';
import { FeedClient, QuoteStore, type WsFactory } from '../src/data/feed';
import type { AppConfig, CandlesResp, MarketStatusResp, Mover, QuoteResp } from '../src/data/types';
import { I18nProvider, type Locale } from '../src/i18n';

export const quote = (o: Partial<WireQuote> & { key: string }): WireQuote => ({
  ltp: '1720.00', change: '20.00', volume: 123456, bid: '1719.95', ask: '1720.05', prevClose: '1700.00', open: '1705.00', high: '1725.50', low: '1698.10',
  week52High: '1867.25', week52Low: '1111.10', source: 'mock:synthetic-replay', asOf: new Date().toISOString(), ...o,
});

export class FakeWs {
  static last: FakeWs | null = null;
  readyState = 0; sent: string[] = [];
  onopen: ((e: unknown) => void) | null = null; onclose: ((e: unknown) => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null; onerror: ((e: unknown) => void) | null = null;
  constructor() { FakeWs.last = this; }
  send(d: string) { this.sent.push(d); }
  close() { this.readyState = 3; this.onclose?.({}); }
  open() { this.readyState = 1; this.onopen?.({}); }
  push(m: unknown) { this.onmessage?.({ data: JSON.stringify(m) }); }
}

export interface FakeApiData {
  config?: AppConfig; status?: MarketStatusResp; movers?: Partial<Record<string, Mover[]>>; quote?: Omit<QuoteResp, 'receivedAt'>; candles?: CandlesResp; search?: QuoteResp['instrument'][];
  fail?: Set<string>;
}
export const defaultConfig: AppConfig = { displayName: 'invest-app', staleAfterSec: 60, homeIndices: ['IDX:NIFTY 50', 'IDX:SENSEX', 'IDX:NIFTY BANK', 'IDX:NIFTY MIDCAP 100'], locales: ['en', 'hi'], stamp: 'app@x' };
export const statusOpen: MarketStatusResp = { status: 'OPEN', istTime: '10:30:00', at: '', source: 'config/market_calendar.yaml', stamp: 'market_calendar@x', asOf: '', holidaysVerified: true };

export function fakeApi(d: FakeApiData): ApiClient {
  const f = (name: string, v: unknown) => (d.fail?.has(name) ? Promise.reject(new Error(name)) : Promise.resolve(v));
  return {
    appConfig: () => f('config', d.config ?? defaultConfig),
    marketStatus: () => f('status', d.status ?? statusOpen),
    movers: (type: string) => f('movers', { type, items: d.movers?.[type] ?? [], asOf: '' }),
    quote: () => f('quote', d.quote ? { ...d.quote, receivedAt: Date.now() } : d.quote),
    candles: () => f('candles', d.candles ?? { key: 'x', range: '1D', candles: [], source: null, asOf: null }),
    fundamentals: () => f('fund', { available: false, reason: 'no_vendor' }),
    search: () => f('search', { items: d.search ?? [] }),
  } as unknown as ApiClient;
}

export function setup(d: FakeApiData = {}, locale: Locale = 'en') {
  const store = new QuoteStore();
  const makeWs: WsFactory = () => new FakeWs();
  const feed = new FeedClient('ws://test', store, makeWs);
  const api = fakeApi(d);
  const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider initial={locale}><AppDataProvider api={api} feed={feed} store={store}>{children}</AppDataProvider></I18nProvider>;
  return { store, feed, api, wrapper };
}
