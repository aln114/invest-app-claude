import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { FeedBadgeWire } from '@app/domain';
import type { ApiClient } from './api';
import type { FeedClient, QuoteStore, StoredQuote } from './feed';
import { feedView } from './feedView';
import type { AppConfig, MarketStatusResp } from './types';

interface Ctx { api: ApiClient; feed: FeedClient; store: QuoteStore; config: AppConfig | null }
const DataCtx = createContext<Ctx | null>(null);
const DEFAULT_STALE_SEC = 60; // only until /app-config answers; the value itself comes from config/app.yaml

export function AppDataProvider({ api, feed, store, children }: { api: ApiClient; feed: FeedClient; store: QuoteStore; children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  useEffect(() => {
    let alive = true;
    const load = (): void => { api.appConfig().then((c) => { if (alive) setConfig(c); }).catch(() => { if (alive) setTimeout(load, 3000); }); };
    load();
    feed.connect();
    return () => { alive = false; feed.close(); };
  }, [api, feed]);
  const v = useMemo(() => ({ api, feed, store, config }), [api, feed, store, config]);
  return <DataCtx.Provider value={v}>{children}</DataCtx.Provider>;
}

export function useData(): Ctx {
  const c = useContext(DataCtx);
  if (!c) throw new Error('AppDataProvider missing');
  return c;
}

/** Live quote for one key: subscribes on mount, unsubscribes on unmount. */
export function useQuote(key: string): StoredQuote | undefined {
  const { feed, store } = useData();
  useEffect(() => feed.watch([key]), [feed, key]);
  return useSyncExternalStore(store.subscribe, () => store.get(key));
}

export function useNow(everyMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), everyMs); return () => clearInterval(t); }, [everyMs]);
  return now;
}

/** LIVE / DELAYED / CLOSED for the whole screen (stale after config stale_after_seconds). */
export function useFeedBadge(): FeedBadgeWire {
  const { store, config } = useData();
  const feed = useSyncExternalStore(store.subscribe, () => store.feed);
  const now = useNow(1000);
  return feedView(now, feed, config?.staleAfterSec ?? DEFAULT_STALE_SEC);
}

export type Async<T> = { state: 'loading' } | { state: 'ready'; data: T } | { state: 'error'; error: Error };

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], refreshMs?: number): Async<T> & { reload: () => void } {
  const [s, setS] = useState<Async<T>>({ state: 'loading' });
  const fnRef = useRef(fn);
  const seq = useRef(0);
  fnRef.current = fn;
  const run = useCallback(() => {
    let alive = true;
    const mine = ++seq.current; // a slower, older request must not overwrite a newer one
    const ok = () => alive && mine === seq.current;
    fnRef.current().then((data) => { if (ok()) setS({ state: 'ready', data }); }).catch((error: unknown) => { if (ok()) setS((p) => (p.state === 'ready' ? p : { state: 'error', error: error as Error })); });
    return () => { alive = false; };
  }, deps);
  useEffect(() => {
    setS({ state: 'loading' });
    const cancel = run();
    if (!refreshMs) return cancel;
    const t = setInterval(run, refreshMs);
    return () => { cancel(); clearInterval(t); };
  }, [run, refreshMs]);
  return { ...s, reload: () => { setS({ state: 'loading' }); run(); } };
}

export function useMarketStatus(): Async<MarketStatusResp> {
  const { api } = useData();
  return useAsync(() => api.marketStatus(), [api], 15_000);
}
