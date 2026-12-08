import { useMemo, type ReactNode } from 'react';
import { ApiClient } from './data/api';
import { AppDataProvider } from './data/context';
import { FeedClient, QuoteStore, type WsFactory } from './data/feed';
import { I18nProvider } from './i18n';

/** Server URLs come from public build config only (EXPO_PUBLIC_*); never any key (hard rule). */
const API_URL = (process.env.EXPO_PUBLIC_API_URL as string | undefined) ?? 'http://localhost:3000';
const WS_URL = (process.env.EXPO_PUBLIC_WS_URL as string | undefined) ?? 'ws://localhost:3001';

export function AppRoot({ children }: { children: ReactNode }) {
  const deps = useMemo(() => {
    const store = new QuoteStore();
    const makeWs: WsFactory = (u) => new WebSocket(u) as unknown as ReturnType<WsFactory>;
    return { api: new ApiClient(API_URL), store, feed: new FeedClient(WS_URL, store, makeWs) };
  }, []);
  return <I18nProvider><AppDataProvider {...deps}>{children}</AppDataProvider></I18nProvider>;
}
