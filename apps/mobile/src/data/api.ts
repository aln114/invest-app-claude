/** Typed client for our API. The app talks only to our servers, never to a market-data provider. */
import type { AppConfig, CandlesResp, ChartRange, FundamentalsResp, Instrument, MarketStatusResp, Mover, MoverType, QuoteResp } from './types';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string) { super(`${status} ${code}`); }
}

export class ApiClient {
  // Browsers throw "Illegal invocation" if fetch is called with `this` other than the global
  // object, so never call it as a method of this class.
  private readonly fetchImpl: (url: string) => Promise<Response>;
  constructor(private readonly baseUrl: string, fetchImpl?: (url: string) => Promise<Response>) {
    this.fetchImpl = fetchImpl ?? ((url) => globalThis.fetch(url));
  }

  private async get<T>(path: string): Promise<T> {
    const r = await this.fetchImpl(`${this.baseUrl}${path}`);
    if (!r.ok) {
      const body = (await r.json().catch(() => ({}))) as { code?: string };
      throw new ApiError(r.status, body.code ?? 'error');
    }
    return (await r.json()) as T;
  }

  appConfig() { return this.get<AppConfig>('/app-config'); }
  marketStatus() { return this.get<MarketStatusResp>('/market/status'); }
  movers(type: MoverType, limit = 5) { return this.get<{ type: MoverType; items: Mover[]; asOf: string }>(`/market/movers?type=${type}&limit=${limit}`); }
  async quote(key: string): Promise<QuoteResp> { return { ...(await this.get<Omit<QuoteResp, 'receivedAt'>>(`/quotes/${encodeURIComponent(key)}`)), receivedAt: Date.now() }; }
  candles(key: string, range: ChartRange) { return this.get<CandlesResp>(`/candles/${encodeURIComponent(key)}?range=${range}`); }
  fundamentals(key: string) { return this.get<FundamentalsResp>(`/instruments/${encodeURIComponent(key)}/fundamentals`); }
  search(q: string, limit = 20) { return this.get<{ items: Instrument[] }>(`/instruments?q=${encodeURIComponent(q)}&limit=${limit}`); }
}
