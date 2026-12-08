import { FeedClient, QuoteStore } from '../src/data/feed';
import { FakeWs, quote } from './fixtures';

describe('QuoteStore + FeedClient', () => {
  it('never replaces a newer quote with an older one', () => {
    const s = new QuoteStore();
    s.applyQuotes([quote({ key: 'NSE:A', ltp: '2.00', asOf: '2026-12-08T05:00:02.000Z' })]);
    s.applyQuotes([quote({ key: 'NSE:A', ltp: '1.00', asOf: '2026-12-08T05:00:01.000Z' })]);
    expect(s.get('NSE:A')?.ltp).toBe('2.00');
  });

  it('ref-counts subscriptions and re-subscribes after a reconnect', () => {
    jest.useFakeTimers();
    const s = new QuoteStore();
    const f = new FeedClient('ws://x', s, () => new FakeWs());
    f.connect();
    const ws1 = FakeWs.last!;
    ws1.open();
    const u1 = f.watch(['NSE:A', 'NSE:B']);
    const u2 = f.watch(['NSE:A']);
    expect(ws1.sent.map((x) => JSON.parse(x))).toEqual([{ op: 'sub', keys: ['NSE:A', 'NSE:B'] }]);
    u1();
    expect(JSON.parse(ws1.sent.at(-1)!)).toEqual({ op: 'unsub', keys: ['NSE:B'] });
    ws1.close(); // drop
    expect(s.feed.connected).toBe(false);
    jest.advanceTimersByTime(1000);
    const ws2 = FakeWs.last!;
    expect(ws2).not.toBe(ws1);
    ws2.open();
    expect(JSON.parse(ws2.sent[0]!)).toEqual({ op: 'sub', keys: ['NSE:A'] });
    u2();
    f.close();
    jest.useRealTimers();
  });

  it('applies batches and feed messages', () => {
    const s = new QuoteStore();
    const f = new FeedClient('ws://x', s, () => new FakeWs());
    f.connect(); FakeWs.last!.open();
    FakeWs.last!.push({ type: 'batch', sentAt: '', quotes: [quote({ key: 'NSE:C', ltp: '9.95' })] });
    FakeWs.last!.push({ type: 'feed', badge: 'LIVE', heartbeatAt: '2026-12-08T05:00:00.000Z', session: 'OPEN', source: 'mock' });
    FakeWs.last!.onmessage?.({ data: 'garbage' });
    expect(s.get('NSE:C')?.ltp).toBe('9.95');
    expect(s.feed).toMatchObject({ serverBadge: 'LIVE', session: 'OPEN', connected: true });
  });
});
