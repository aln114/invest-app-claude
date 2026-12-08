/**
 * M1 gate, against real services on mock replay (10x):
 *  - tick-to-screen p95 < 1 s: tick as-of -> React commit of the Stock screen showing that price
 *  - stale badge at 60 s: the feed freezes 30 s after start; the screen must turn DELAYED
 *    between 60 s and 62.5 s after the last upstream heartbeat, with greyed prices and a banner.
 */
import { Profiler } from 'react';
import { render, screen } from '@testing-library/react-native';
import { ApiClient } from '../src/data/api';
import { AppDataProvider } from '../src/data/context';
import { FeedClient, QuoteStore, type WsFactory } from '../src/data/feed';
import { I18nProvider } from '../src/i18n';
import { StockScreen } from '../src/screens/StockScreen';
import { themes } from '../src/theme';

// Real services and timers: React's act() batching does not apply here.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;
const KEY = 'NSE:RELIANCE';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * 0.95))]!;

test('tick-to-screen p95 < 1 s, then stale badge at 60 s', async () => {
  const store = new QuoteStore();
  const makeWs: WsFactory = (u) => new WebSocket(u) as unknown as ReturnType<WsFactory>;
  const env = process.env as Record<string, string | undefined>; // set by test/mobile-e2e/global-setup.js
  const feed = new FeedClient(env.EXPO_PUBLIC_E2E_WS_URL ?? '', store, makeWs);
  const api = new ApiClient(env.EXPO_PUBLIC_E2E_API_URL ?? '');
  const lat: number[] = [];
  let lastAsOf = '';
  const onRender = () => {
    const q = store.get(KEY);
    if (q && q.asOf !== lastAsOf) { lastAsOf = q.asOf; lat.push(Date.now() - Date.parse(q.asOf)); }
  };
  await render(
    <I18nProvider initial="en"><AppDataProvider api={api} feed={feed} store={store}>
      <Profiler id="stock" onRender={onRender}><StockScreen instrumentKey={KEY} /></Profiler>
    </AppDataProvider></I18nProvider>,
  );

  // 1) tick-to-screen while the feed is live
  await sleep(12_000);
  const q = store.get(KEY)!;
  expect(screen.getByTestId('ltp').props.accessibilityLabel).toBe(`ltp:${q.ltp}`);
  expect(screen.getByTestId('feed-badge').props.accessibilityLabel).toBe('feed:LIVE');
  const live = lat.slice(1); // first value is the REST/cache snapshot on open
  console.log(`tick-to-screen: n=${live.length} p95=${p95(live)} ms max=${Math.max(...live)} ms`);
  expect(live.length).toBeGreaterThan(10);
  expect(p95(live)).toBeLessThan(1000);

  // 2) feed freezes; watch for DELAYED
  let delayedAt: number | null = null;
  const deadline = Date.now() + 130_000;
  while (Date.now() < deadline) {
    if (screen.getByTestId('feed-badge').props.accessibilityLabel === 'feed:DELAYED') { delayedAt = Date.now(); break; }
    await sleep(100);
  }
  expect(delayedAt).not.toBeNull();
  const lastHeartbeat = Date.parse(store.feed.heartbeatAt!);
  const after = delayedAt! - lastHeartbeat;
  console.log(`stale badge shown ${after} ms after the last heartbeat`);
  expect(after).toBeGreaterThanOrEqual(60_000);
  expect(after).toBeLessThan(62_500);
  expect(screen.getByTestId('stale-banner')).toBeTruthy();
  expect(screen.getByTestId('ltp').props.style).toEqual(expect.arrayContaining([expect.objectContaining({ color: themes.light.stale })]));
  await screen.unmount();
  feed.close();
});
