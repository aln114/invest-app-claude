import { describe, expect, it } from 'vitest';
import { marketStatus, loadMarketCalendar, type CalendarVersion } from '../src/index.js';

// Helper: IST wall-clock -> Date (IST = UTC+05:30, no DST)
const ist = (s: string) => new Date(`${s}+05:30`);
const cal = loadMarketCalendar().at('2026-12-08').value;

describe('market status from config/market_calendar.yaml', () => {
  const day = '2026-12-08'; // Tuesday
  const cases: [string, string, boolean?][] = [
    ['08:59:59', 'CLOSED'],
    ['09:00:00', 'PRE_OPEN', true],
    ['09:07:59', 'PRE_OPEN', true],
    ['09:08:00', 'PRE_OPEN', false],
    ['09:14:59', 'PRE_OPEN', false],
    ['09:15:00', 'OPEN'],
    ['15:29:59', 'OPEN'],
    ['15:30:00', 'CLOSED'],
    ['15:40:00', 'POST_CLOSE'],
    ['15:59:59', 'POST_CLOSE'],
    ['16:00:00', 'CLOSED'],
  ];
  for (const [t, status, orderEntry] of cases) {
    it(`${t} IST -> ${status}`, () => {
      const s = marketStatus(ist(`${day}T${t}`), cal);
      expect(s.status).toBe(status);
      if (orderEntry !== undefined) expect(s.orderEntry).toBe(orderEntry);
    });
  }
  it('weekend is CLOSED', () => {
    expect(marketStatus(ist('2026-12-12T10:00:00'), cal).status).toBe('CLOSED');
  });
  it('listed holiday is HOLIDAY with its name', () => {
    const c: CalendarVersion = { ...cal, holidays: [{ date: '2026-12-25', name: 'Christmas' }] };
    expect(marketStatus(ist('2026-12-25T10:00:00'), c)).toMatchObject({ status: 'HOLIDAY', label: 'Christmas' });
  });
  it('special session (e.g. Muhurat) opens on a holiday/weekend within its window only', () => {
    const c: CalendarVersion = {
      ...cal,
      holidays: [{ date: '2026-11-08', name: 'Diwali' }],
      special_sessions: [{ date: '2026-11-08', name: 'Muhurat Trading', open: { start: '18:15', end: '19:15' } }],
    };
    expect(marketStatus(ist('2026-11-08T18:30:00'), c)).toMatchObject({ status: 'SPECIAL', label: 'Muhurat Trading' });
    expect(marketStatus(ist('2026-11-08T10:00:00'), c).status).toBe('HOLIDAY');
  });
  it('computes from UTC instants regardless of host timezone', () => {
    expect(marketStatus(new Date('2026-12-08T03:45:00Z'), cal).status).toBe('OPEN'); // 09:15 IST
  });
});
