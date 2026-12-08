/**
 * Compliance snapshots for every M1 screen (en/hi x light/dark). The rendered text is committed in
 * __snapshots__ and scanned by the repo copy guard (scripts/guards/copy-guard.mjs scans .snap),
 * so banned words are checked in what users actually see. Each render must also show source +
 * as-of and the demo-data banner.
 */
import { act, render, screen, waitFor } from '@testing-library/react-native';
import * as RN from 'react-native';
import { HomeScreen } from '../src/screens/HomeScreen';
import { SearchScreen } from '../src/screens/SearchScreen';
import { StockScreen } from '../src/screens/StockScreen';
import type { Locale } from '../src/i18n';
import { FakeWs, quote, setup, type FakeApiData } from './fixtures';

const NOW = Date.parse('2026-12-08T05:00:00.000Z'); // 10:30 IST
const asOf = new Date(NOW - 2000).toISOString();
const data: FakeApiData = {
  quote: {
    serverTime: new Date(NOW).toISOString(),
    instrument: { key: 'NSE:RELIANCE', symbol: 'RELIANCE', name: 'Reliance Industries', exchange: 'NSE', segment: 'EQ', lotSize: 1, tickSize: '0.05', sector: 'Energy', source: 'mock:synthetic-replay', asOf },
    quote: quote({ key: 'NSE:RELIANCE', asOf }),
    depth: { bids: [{ price: '1719.95', qty: 100, orders: 1 }], asks: [{ price: '1720.05', qty: 200, orders: 2 }], source: 'mock:synthetic-replay', asOf },
  },
  candles: { key: 'NSE:RELIANCE', range: '1D', source: 'mock:synthetic-replay', asOf, candles: [0, 1, 2].map((i) => ({ ts: new Date(NOW - (3 - i) * 60_000).toISOString(), open: '1700.00', high: '1710.00', low: '1690.00', close: `170${i}.00`, volume: 10 })) },
  movers: { gainers: [{ ...quote({ key: 'NSE:TCS', change: '30.00', prevClose: '3000.00', ltp: '3030.00', asOf }), name: 'Tata Consultancy Services', symbol: 'TCS' }] },
  search: [{ key: 'NSE:INFY', symbol: 'INFY', name: 'Infosys', exchange: 'NSE', segment: 'EQ', lotSize: 1, tickSize: '0.05', sector: 'IT', source: 's', asOf }],
};

beforeEach(() => { jest.useFakeTimers({ now: NOW, doNotFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'setImmediate', 'nextTick', 'queueMicrotask'] }); });
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

const cases: [Locale, 'light' | 'dark'][] = [['en', 'light'], ['en', 'dark'], ['hi', 'light'], ['hi', 'dark']];

describe.each(cases)('%s / %s', (locale, scheme) => {
  beforeEach(() => { jest.spyOn(RN, 'useColorScheme').mockReturnValue(scheme); });
  const live = () => {
    FakeWs.last!.open();
    FakeWs.last!.push({ type: 'feed', badge: 'LIVE', heartbeatAt: asOf, heartbeatAgeMs: 2000, session: 'OPEN', source: 'mock' });
  };

  it('Home', async () => {
    const { wrapper, store } = setup(data, locale);
    await render(<HomeScreen />, { wrapper });
    await act(() => { live(); store.applyQuotes(['IDX:NIFTY 50', 'IDX:SENSEX', 'IDX:NIFTY BANK', 'IDX:NIFTY MIDCAP 100'].map((key) => quote({ key, ltp: '26138.45', change: '-12.30', prevClose: '26150.75', asOf }))); });
    await waitFor(() => expect(screen.getByTestId('movers-gainers')).toBeTruthy());
    await waitFor(() => expect(screen.getAllByTestId('sparkline').length).toBe(4));
    expect(screen.getByTestId('demo-banner')).toBeTruthy();
    expect(screen.getAllByTestId('quote-meta').length).toBeGreaterThanOrEqual(5);
    expect(screen.toJSON()).toMatchSnapshot();
  });

  it('Stock', async () => {
    const { wrapper } = setup(data, locale);
    await render(<StockScreen instrumentKey="NSE:RELIANCE" />, { wrapper });
    await act(() => { live(); });
    await waitFor(() => expect(screen.getByTestId('price-chart-line')).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId('depth')).toBeTruthy());
    expect(screen.getByTestId('demo-banner')).toBeTruthy();
    expect(screen.getAllByTestId('quote-meta').length).toBeGreaterThanOrEqual(4);
    expect(screen.toJSON()).toMatchSnapshot();
  });

  it('Search', async () => {
    const { wrapper } = setup(data, locale);
    await render(<SearchScreen />, { wrapper });
    await waitFor(() => expect(screen.getByTestId('search-input')).toBeTruthy());
    expect(screen.toJSON()).toMatchSnapshot();
  });
});
