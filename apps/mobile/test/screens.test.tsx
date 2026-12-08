import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import * as RN from 'react-native';
import { HomeScreen } from '../src/screens/HomeScreen';
import { SearchScreen } from '../src/screens/SearchScreen';
import { StockScreen } from '../src/screens/StockScreen';
import { themes } from '../src/theme';
import { FakeWs, quote, setup, type FakeApiData } from './fixtures';

const candles = { key: 'NSE:RELIANCE', range: '1D' as const, source: 'mock:synthetic-replay', asOf: '2026-12-08T05:00:00.000Z',
  candles: [0, 1, 2].map((i) => ({ ts: `2026-12-08T04:0${i}:00.000Z`, open: '1700.00', high: '1710.00', low: '1690.00', close: `170${i}.00`, volume: 10 })) };
const detail = (over: Partial<FakeApiData> = {}): FakeApiData => ({
  quote: { serverTime: new Date().toISOString(), instrument: { key: 'NSE:RELIANCE', symbol: 'RELIANCE', name: 'Reliance Industries', exchange: 'NSE', segment: 'EQ', lotSize: 1, tickSize: '0.05', sector: 'Energy', source: 'mock:synthetic-replay', asOf: '' },
    quote: quote({ key: 'NSE:RELIANCE' }), depth: { bids: [{ price: '1719.95', qty: 100, orders: 1 }], asks: [{ price: '1720.05', qty: 200, orders: 2 }], source: 'mock:synthetic-replay', asOf: new Date().toISOString() } },
  candles, ...over,
});
const liveFeed = () => { FakeWs.last!.open(); FakeWs.last!.push({ type: 'feed', badge: 'LIVE', heartbeatAt: new Date().toISOString(), heartbeatAgeMs: 0, session: 'OPEN', source: 'mock' }); };

describe('StockScreen', () => {
  it('shows LTP, change, source + as-of, stats, depth, chart and the not-available fundamentals', async () => {
    const { wrapper } = setup(detail());
    await render(<StockScreen instrumentKey="NSE:RELIANCE" />, { wrapper });
    await act(() => { liveFeed(); });
    await waitFor(() => expect(screen.getByTestId('ltp').props.accessibilityLabel).toBe('ltp:1720.00'));
    expect(screen.getByText('₹1,720.00')).toBeTruthy();
    expect(screen.getAllByText('+₹20.00 (+1.18%)').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('quote-meta')[0]!.props.children).toMatch(/^Source: mock:synthetic-replay, as of \d\d:\d\d:\d\d IST$/);
    expect(screen.getByText('Reliance Industries')).toBeTruthy();
    expect(screen.getByText('₹1,111.10 – ₹1,867.25')).toBeTruthy();
    expect(screen.getByText('1.23 L')).toBeTruthy();
    expect(screen.getByTestId('depth')).toBeTruthy();
    expect(screen.getByText('Not available yet. A licensed data source is pending.')).toBeTruthy();
    expect(screen.getByTestId('demo-banner')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('price-chart-line')).toBeTruthy());
    expect(screen.getByTestId('cartesian-chart').props.accessibilityLabel).toBe('points:3');
    await fireEvent.press(screen.getByTestId('mode-candle'));
    expect(screen.getByTestId('price-chart-candle')).toBeTruthy();
  });

  it('greys numbers and shows the stale banner once the feed is older than 60 s', async () => {
    const { wrapper } = setup(detail());
    await render(<StockScreen instrumentKey="NSE:RELIANCE" />, { wrapper });
    await act(() => {
      FakeWs.last!.open();
      FakeWs.last!.push({ type: 'feed', badge: 'LIVE', heartbeatAt: new Date(Date.now() - 61_000).toISOString(), heartbeatAgeMs: 61_000, session: 'OPEN', source: 'mock' });
    });
    await waitFor(() => expect(screen.getByTestId('feed-badge').props.accessibilityLabel).toBe('feed:DELAYED'), { timeout: 2500 });
    expect(screen.getByTestId('stale-banner')).toBeTruthy();
    expect(screen.getByTestId('ltp').props.style).toEqual(expect.arrayContaining([expect.objectContaining({ color: themes.light.stale })]));
  });

  it('market closed: Closed badge, closed note, no stale warning', async () => {
    const { wrapper } = setup(detail());
    await render(<StockScreen instrumentKey="NSE:RELIANCE" />, { wrapper });
    await act(() => { FakeWs.last!.open(); FakeWs.last!.push({ type: 'feed', badge: 'CLOSED', heartbeatAt: null, heartbeatAgeMs: null, session: 'CLOSED', source: 'mock' }); });
    await waitFor(() => expect(screen.getByTestId('feed-badge').props.accessibilityLabel).toBe('feed:CLOSED'));
    expect(screen.getByText('Market closed. Showing last traded price.')).toBeTruthy();
    expect(screen.queryByTestId('stale-banner')).toBeNull();
  });

  it('empty chart history and load error with retry', async () => {
    const { wrapper } = setup({ ...detail(), candles: { ...candles, candles: [] } });
    await render(<StockScreen instrumentKey="NSE:RELIANCE" />, { wrapper });
    await waitFor(() => expect(screen.getByTestId('chart-empty')).toBeTruthy());
    await screen.unmount();
    const e = setup({ fail: new Set(['quote']) });
    await render(<StockScreen instrumentKey="NSE:RELIANCE" />, { wrapper: e.wrapper });
    await waitFor(() => expect(screen.getByTestId('state-error')).toBeTruthy());
    expect(screen.getByText('Retry')).toBeTruthy();
  });
});

describe('StockScreen depth staleness', () => {
  it('greys depth and warns when the snapshot is over 60 s old in a live session', async () => {
    const d = detail();
    d.quote!.depth!.asOf = new Date(Date.parse(d.quote!.serverTime) - 120_000).toISOString(); // 2 min old on the server clock
    const { wrapper } = setup(d);
    await render(<StockScreen instrumentKey="NSE:RELIANCE" />, { wrapper });
    await act(() => { liveFeed(); });
    await waitFor(() => expect(screen.getByTestId('depth-stale')).toBeTruthy(), { timeout: 2500 });
    expect(screen.getByText('₹1,719.95').props.style).toEqual(expect.arrayContaining([expect.objectContaining({ color: themes.light.stale })]));
  });

  it('fresh depth is not flagged', async () => {
    const { wrapper } = setup(detail());
    await render(<StockScreen instrumentKey="NSE:RELIANCE" />, { wrapper });
    await act(() => { liveFeed(); });
    await waitFor(() => expect(screen.getByTestId('depth')).toBeTruthy());
    expect(screen.queryByTestId('depth-stale')).toBeNull();
  });
});

describe('HomeScreen', () => {
  const movers = { gainers: [{ ...quote({ key: 'NSE:TCS', change: '30.00', prevClose: '3000.00', ltp: '3030.00' }), name: 'Tata Consultancy Services', symbol: 'TCS' }] };

  it('index tiles, movers, empty movers state, portfolio empty card, badges', async () => {
    const { wrapper, store } = setup({ movers, candles });
    await render(<HomeScreen />, { wrapper });
    await act(() => { liveFeed(); store.applyQuotes([quote({ key: 'IDX:NIFTY 50', ltp: '26138.45', change: '-12.30', prevClose: '26150.75' })]); });
    await waitFor(() => expect(screen.getByText('26,138.45')).toBeTruthy());
    expect(screen.getByText('-12.30 (-0.05%)')).toBeTruthy();
    expect(screen.getByTestId('tile-IDX:SENSEX')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('TCS')).toBeTruthy());
    expect(screen.getAllByText('Nothing to show right now').length).toBe(4);
    expect(screen.getByText("Add your holdings to see today's P&L here.")).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('market-status').props.accessibilityLabel).toBe('Market open'));
    expect(screen.getByTestId('feed-badge').props.accessibilityLabel).toBe('feed:LIVE');
    // a mover card with rows carries source + as-of
    expect(within(screen.getByTestId('movers-gainers')).getByTestId('quote-meta').props.children).toMatch(/^Source: mock:synthetic-replay, as of /);
  });

  it('flags an unverified holiday list next to the market badge', async () => {
    const { wrapper } = setup({ movers, status: { status: 'OPEN', istTime: '', at: '', source: '', stamp: '', asOf: '', holidaysVerified: false } });
    await render(<HomeScreen />, { wrapper });
    await waitFor(() => expect(screen.getByTestId('holidays-unverified')).toBeTruthy());
    expect(screen.getByText('Holiday list not yet verified')).toBeTruthy();
  });

  it('switches to Hindi', async () => {
    const { wrapper } = setup({ movers });
    await render(<HomeScreen />, { wrapper });
    await fireEvent.press(screen.getByTestId('lang-toggle'));
    expect(screen.getByText('आज आपका पोर्टफोलियो')).toBeTruthy();
    expect(screen.getByText('English')).toBeTruthy();
  });

  it('dark mode uses the dark palette', async () => {
    const spy = jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
    const { wrapper } = setup({ movers });
    await render(<HomeScreen />, { wrapper });
    expect(screen.getByTestId('home').props.style).toEqual(expect.objectContaining({ backgroundColor: themes.dark.bg }));
    spy.mockRestore();
  });
});

describe('SearchScreen', () => {
  it('debounced search shows results, and a no-results message', async () => {
    const { wrapper } = setup({ search: [{ key: 'NSE:INFY', symbol: 'INFY', name: 'Infosys', exchange: 'NSE', segment: 'EQ', lotSize: 1, tickSize: '0.05', sector: 'IT', source: 's', asOf: '' }] });
    await render(<SearchScreen />, { wrapper });
    expect(screen.getByText('Type a stock, ETF or index name or symbol')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('search-input'), 'infosys');
    await waitFor(() => expect(screen.getByTestId('result-NSE:INFY')).toBeTruthy());
    await screen.unmount();
    const e = setup({ search: [] });
    await render(<SearchScreen />, { wrapper: e.wrapper });
    await fireEvent.changeText(screen.getByTestId('search-input'), 'zzz');
    await waitFor(() => expect(screen.getByText('No matches for "zzz"')).toBeTruthy());
  });
});
