import type { WireQuote } from '@app/domain';

export type MarketStatus = 'PRE_OPEN' | 'OPEN' | 'POST_CLOSE' | 'CLOSED' | 'HOLIDAY' | 'SPECIAL';
export interface MarketStatusResp { status: MarketStatus; orderEntry?: boolean; label?: string; istTime: string; at: string; source: string; stamp: string; asOf: string; holidaysVerified: boolean }
export interface AppConfig { displayName: string; staleAfterSec: number; homeIndices: string[]; locales: string[]; stamp: string }
export interface Instrument { key: string; symbol: string; name: string; exchange: string; segment: string; lotSize: number; tickSize: string; sector: string | null; source: string; asOf: string }
export type MoverType = 'gainers' | 'losers' | 'active' | 'high52' | 'low52';
export type Mover = WireQuote & { name: string; symbol: string };
export interface DepthLevel { price: string; qty: number; orders: number }
export interface Depth { bids: DepthLevel[]; asks: DepthLevel[]; source: string; asOf: string }
export interface QuoteResp { serverTime: string; instrument: Instrument; quote: WireQuote | null; depth: Depth | null; /** local receipt time (added by ApiClient) */ receivedAt: number }
export type ChartRange = '1D' | '1W' | '1M' | '3M' | '1Y' | '5Y';
export interface Candle { ts: string; open: string; high: string; low: string; close: string; volume: number }
export interface CandlesResp { key: string; range: ChartRange; candles: Candle[]; source: string | null; asOf: string | null }
export interface FundamentalsResp { available: boolean; reason?: string }
