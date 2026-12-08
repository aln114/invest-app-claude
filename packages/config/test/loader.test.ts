import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { loadVersioned, taxSchemaForTest, loadTax, loadCharges, loadApp, loadScoreWeights, ConfigUnfilledError } from '../src/index.js';

const fx = (d: string) => fileURLToPath(new URL(`./fixtures/${d}`, import.meta.url));
const demo = z.object({ rate: z.string() });

describe('versioned config loader', () => {
  it('picks the latest version whose effective_from <= date and stamps it', () => {
    const c = loadVersioned('demo', demo, { dir: fx('multi') });
    expect(c.at('2026-03-31').value.rate).toBe('0.10');
    const v = c.at('2026-04-01');
    expect(v.value.rate).toBe('0.125');
    expect(v.stamp).toMatch(/^demo@2026-04-01#[0-9a-f]{12}$/);
  });
  it('refuses dates before the first version', () => {
    const c = loadVersioned('demo', demo, { dir: fx('multi') });
    expect(() => c.at('2025-12-31')).toThrow(/no version/);
  });
  it('rejects versions that are not strictly ascending', () => {
    expect(() => loadVersioned('demo', demo, { dir: fx('bad') })).toThrow(/ascending/);
  });
  it('tax and charges are human-only and currently unfilled: loading them escalates', () => {
    expect(() => loadTax().at('2026-12-08')).toThrow(ConfigUnfilledError);
    expect(() => loadCharges().at('2026-12-08')).toThrow(ConfigUnfilledError);
  });
  it('repo configs parse', () => {
    expect(loadApp().at('2026-12-08').value.stale_after_seconds).toBe(60);
    const w = loadScoreWeights().at('2026-12-08').value.stock.weights;
    expect(Object.values(w).sort()).toEqual(['0.20', '0.25', '0.25', '0.30']);
  });
});

describe('tax/charges schema (review finding 9)', () => {
  it('rejects YAML floats anywhere and accepts decimal strings + integers', () => {
    expect(taxSchemaForTest.safeParse({ stcg_rate: '0.20', ltcg_holding_months: 12, nested: { list: ['0.001'] } }).success).toBe(true);
    expect(taxSchemaForTest.safeParse({ stcg_rate: 0.2 }).success).toBe(false);
    expect(taxSchemaForTest.safeParse({ statutory: { stt: [0.001] } }).success).toBe(false);
  });
});
