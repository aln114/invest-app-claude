import { loadVersioned } from './loader.js';
import { appSchema, authSchema, calendarSchema, chargesSchema, scoreWeightsSchema, taxSchema } from './schemas.js';

export { loadVersioned, ConfigUnfilledError, findConfigDir, istDate } from './loader.js';
export type { Versioned, VersionedValue } from './loader.js';
export type { CalendarVersion, AuthConfig } from './schemas.js';
export { marketStatus, isLiveSession } from './market-calendar.js';
export type { MarketStatus, MarketStatusResult } from './market-calendar.js';

export const loadApp = (dir?: string) => loadVersioned('app', appSchema, dir ? { dir } : {});
export const loadMarketCalendar = (dir?: string) => loadVersioned('market_calendar', calendarSchema, dir ? { dir } : {});
export const loadScoreWeights = (dir?: string) => loadVersioned('score_weights', scoreWeightsSchema, dir ? { dir } : {});
export const loadTax = (dir?: string) => loadVersioned('tax', taxSchema, dir ? { dir } : {});
export const loadCharges = (dir?: string) => loadVersioned('charges', chargesSchema, dir ? { dir } : {});
export { feedBadge } from './feed-badge.js';
export type { FeedBadge, FeedState } from './feed-badge.js';
export const loadAuth = (dir?: string) => loadVersioned('auth', authSchema, dir ? { dir } : {});
export { taxSchema as taxSchemaForTest } from './schemas.js';
