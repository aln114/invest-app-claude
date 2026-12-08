import { describe, expect, it } from 'vitest';
import { ManualScheduler, MockProvider, type Tick } from '../src/index.js';

function rig(opts: ConstructorParameters<typeof MockProvider>[0] = {}) {
  const sch = new ManualScheduler();
  const p = new MockProvider({ scheduler: sch, ...opts });
  const ticks: Tick[] = [];
  const status: { t: number; s: string }[] = [];
  const hbs: number[] = [];
  const h = p.connectStream(['NSE:RELIANCE', 'IDX:NIFTY 50'], (t) => ticks.push(t), {
    onStatus: (s) => status.push({ t: sch.now(), s }),
    onHeartbeat: () => hbs.push(sch.now()),
  });
  return { sch, p, ticks, status, hbs, h };
}

describe('MockProvider replay', () => {
  it('ships 3 replay days and loops', () => {
    const { p, sch } = rig({ speed: 100 });
    expect(p.replayDate).toBe('2026-12-03');
    sch.advance(240_000); // 240 s x 100 = 6.7 h of replay -> day 2
    expect(p.replayDate).toBe('2026-12-04');
  });

  it.each([1, 10, 100] as const)('speed %ix advances replay time proportionally', (speed) => {
    const { p, sch } = rig({ speed });
    const t0 = p.replayTime.getTime();
    sch.advance(10_000);
    expect(p.replayTime.getTime() - t0).toBeGreaterThanOrEqual(10_000 * speed - 50 * speed);
    expect(p.replayTime.getTime() - t0).toBeLessThanOrEqual(10_000 * speed + 50 * speed);
  });

  it('every tick is labelled synthetic replay with source and as-of', () => {
    const { ticks, sch } = rig({ speed: 10 });
    sch.advance(5_000);
    expect(ticks.length).toBeGreaterThan(0);
    for (const t of ticks) { expect(t.source).toBe('mock:synthetic-replay'); expect(t.asOf).toBeTruthy(); }
  });

  it('is deterministic across runs', () => {
    const a = rig({ speed: 100 }); a.sch.advance(20_000);
    const b = rig({ speed: 100 }); b.sch.advance(20_000);
    expect(a.ticks.map((t) => `${t.key}:${t.ltp}:${t.volume}`)).toEqual(b.ticks.map((t) => `${t.key}:${t.ltp}:${t.volume}`));
  });

  it('reconnect scenario: disconnect at 10 s for 3 s, no ticks while down, snapshot shows the gap moved', async () => {
    const { sch, p, ticks, status } = rig({ speed: 10, scenario: 'reconnect' });
    sch.advance(10_000);
    const before = ticks.length;
    expect(status.at(-1)?.s).toBe('disconnected');
    const during = await p.getQuote('NSE:RELIANCE');
    sch.advance(2_900);
    expect(ticks.length).toBe(before);
    const snap = await p.getQuote('NSE:RELIANCE'); // what a gap-fill would fetch
    expect(snap.volume).toBeGreaterThan(during.volume);
    sch.advance(200);
    expect(status.at(-1)?.s).toBe('connected');
    sch.advance(2_000);
    expect(ticks.length).toBeGreaterThan(before);
  });

  it('stale scenario: heartbeats and ticks stop for 75 s while status stays connected', () => {
    const { sch, ticks, hbs, status } = rig({ speed: 1, scenario: 'stale' });
    sch.advance(20_000);
    const n = ticks.length; const h = hbs.length;
    sch.advance(74_000);
    expect(ticks.length).toBe(n);
    expect(hbs.length).toBe(h);
    expect(status.at(-1)?.s).toBe('connected');
    sch.advance(3_000);
    expect(hbs.length).toBeGreaterThan(h);
  });

  it('gaps scenario has two disconnect windows', () => {
    const { sch, status } = rig({ speed: 10, scenario: 'gaps' });
    sch.advance(120_000);
    expect(status.filter((s) => s.s === 'disconnected')).toHaveLength(2);
  });
});
