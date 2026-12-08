import { feedView, type FeedState } from '../src/data/feedView';

const t0 = Date.parse('2026-12-08T05:00:00.000Z');
const base: FeedState = { serverBadge: 'LIVE', session: 'OPEN', heartbeatAt: new Date(t0).toISOString(), lastMessageAt: t0, connected: true };

describe('feed badge: stale at 60 s (M1 gate)', () => {
  it('LIVE at exactly 60.000 s, DELAYED at 60.001 s', () => {
    const f = { ...base, lastMessageAt: t0 + 60_000 };
    expect(feedView(t0 + 60_000, f, 60)).toBe('LIVE');
    expect(feedView(t0 + 60_001, f, 60)).toBe('DELAYED');
  });
  it('DELAYED when the app hears nothing for > 60 s even if the last heartbeat looked fresh', () => {
    expect(feedView(t0 + 61_000, { ...base, heartbeatAt: new Date(t0 + 59_000).toISOString() }, 60)).toBe('DELAYED');
  });
  it('DELAYED when the gateway says so', () => {
    expect(feedView(t0 + 1000, { ...base, serverBadge: 'DELAYED' }, 60)).toBe('DELAYED');
  });
  it.each(['CLOSED', 'POST_CLOSE', 'HOLIDAY'])('never stale-warns outside live sessions (%s)', (session) => {
    expect(feedView(t0 + 3_600_000, { ...base, session }, 60)).toBe('CLOSED');
  });
  it.each(['PRE_OPEN', 'SPECIAL'])('%s counts as live', (session) => {
    expect(feedView(t0 + 1000, { ...base, session }, 60)).toBe('LIVE');
  });
  it('uses the configured threshold', () => {
    expect(feedView(t0 + 31_000, base, 30)).toBe('DELAYED');
  });
});
