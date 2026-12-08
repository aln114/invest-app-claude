import { describe, expect, it } from 'vitest';
import { feedBadge, loadMarketCalendar } from '../src/index.js';

const cal = loadMarketCalendar().at('2026-12-08').value;
const open = new Date('2026-12-08T05:00:00Z'); // 10:30 IST Tuesday
const at = (sec: number) => new Date(open.getTime() + sec * 1000);

describe('feed badge (stale at 60 s, D-003)', () => {
  it('LIVE while the heartbeat is <= 60 s old', () => {
    expect(feedBadge({ marketClock: open, heartbeatAt: open, now: at(60) }, cal, 60).badge).toBe('LIVE');
  });
  it('DELAYED once the heartbeat is > 60 s old in market hours', () => {
    expect(feedBadge({ marketClock: open, heartbeatAt: open, now: at(60.001) }, cal, 60).badge).toBe('DELAYED');
  });
  it('DELAYED when no heartbeat ever arrived in market hours', () => {
    expect(feedBadge({ marketClock: open, heartbeatAt: null, now: open }, cal, 60).badge).toBe('DELAYED');
  });
  it('CLOSED outside sessions regardless of heartbeat', () => {
    const night = new Date('2026-12-08T14:00:00Z');
    expect(feedBadge({ marketClock: night, heartbeatAt: null, now: night }, cal, 60).badge).toBe('CLOSED');
  });
});
