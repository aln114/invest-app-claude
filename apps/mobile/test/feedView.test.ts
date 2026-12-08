import { ageMs, feedView, type FeedState } from '../src/data/feedView';

const t0 = Date.parse('2026-12-08T05:00:00.000Z');
// Heartbeat 0 ms old (server clock) when the feed message arrived at local time t0.
const base: FeedState = { serverBadge: 'LIVE', session: 'OPEN', heartbeatAt: new Date(t0).toISOString(), heartbeatAgeMs: 0, feedReceivedAt: t0, lastMessageAt: t0, connected: true };

describe('feed badge: stale at 60 s (M1 gate)', () => {
  it('LIVE at exactly 60.000 s, DELAYED at 60.001 s', () => {
    const f = { ...base, lastMessageAt: t0 + 60_000 };
    expect(feedView(t0 + 60_000, f, 60)).toBe('LIVE');
    expect(feedView(t0 + 60_001, f, 60)).toBe('DELAYED');
  });
  it('server-measured age counts: a heartbeat already 59 s old goes stale 1.001 s later', () => {
    const f = { ...base, heartbeatAgeMs: 59_000 };
    expect(feedView(t0 + 1000, f, 60)).toBe('LIVE');
    expect(feedView(t0 + 1001, f, 60)).toBe('DELAYED');
  });
  it('is immune to a wrong phone clock (absolute heartbeat time is not used)', () => {
    const skewed = { ...base, heartbeatAt: new Date(t0 - 10 * 60_000).toISOString() }; // server/phone 10 min apart
    expect(feedView(t0 + 2000, skewed, 60)).toBe('LIVE');
  });
  it('DELAYED when the app hears nothing for > 60 s', () => {
    expect(feedView(t0 + 61_000, { ...base, heartbeatAgeMs: 0, feedReceivedAt: t0 + 59_000, lastMessageAt: t0 - 2000 }, 60)).toBe('DELAYED');
  });
  it('DELAYED when the gateway says so, or no heartbeat was ever seen', () => {
    expect(feedView(t0 + 1000, { ...base, serverBadge: 'DELAYED' }, 60)).toBe('DELAYED');
    expect(feedView(t0 + 1000, { ...base, heartbeatAgeMs: null }, 60)).toBe('DELAYED');
  });
  it.each(['CLOSED', 'POST_CLOSE', 'HOLIDAY'])('never stale-warns outside live sessions (%s)', (session) => {
    expect(feedView(t0 + 3_600_000, { ...base, session }, 60)).toBe('CLOSED');
  });
  it.each(['PRE_OPEN', 'SPECIAL'])('%s counts as live', (session) => {
    expect(feedView(t0 + 1000, { ...base, session }, 60)).toBe('LIVE');
  });
  it('uses the configured threshold', () => { expect(feedView(t0 + 31_000, base, 30)).toBe('DELAYED'); });
  it('ageMs combines server-side age with local elapsed time', () => {
    expect(ageMs('2026-12-08T05:00:00.000Z', '2026-12-08T05:00:30.000Z', 1_000, 11_000)).toBe(40_000);
  });
});
