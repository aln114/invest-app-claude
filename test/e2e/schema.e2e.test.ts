import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';

const db = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
beforeAll(() => db.connect());
afterAll(() => db.end());

const MONEY_COL = /^(ltp|prev_close|open|high|low|close|price|amount|charges?|cost|tick_size|.*_price|.*_amount|.*_charges?)$/;

describe('schema conventions', () => {
  it('every money column is NUMERIC(18,4)', async () => {
    const { rows } = await db.query<{ table_name: string; column_name: string; data_type: string; numeric_precision: number | null; numeric_scale: number | null }>(
      `SELECT table_name, column_name, data_type, numeric_precision, numeric_scale FROM information_schema.columns WHERE table_schema='public'`,
    );
    const money = rows.filter((r) => MONEY_COL.test(r.column_name));
    expect(money.length).toBeGreaterThan(5);
    for (const r of money) expect(`${r.table_name}.${r.column_name}:${r.data_type}(${r.numeric_precision},${r.numeric_scale})`).toBe(`${r.table_name}.${r.column_name}:numeric(18,4)`);
    const floats = rows.filter((r) => ['real', 'double precision'].includes(r.data_type));
    expect(floats).toEqual([]);
  });
  it('every timestamp is timestamptz', async () => {
    const { rows } = await db.query<{ c: string }>(
      `SELECT table_name||'.'||column_name AS c FROM information_schema.columns WHERE table_schema='public' AND data_type='timestamp without time zone'`,
    );
    expect(rows).toEqual([]);
  });
  it('market rows carry source and as_of', async () => {
    for (const t of ['instruments', 'quotes_latest', 'candles_1m']) {
      const { rows } = await db.query<{ column_name: string }>(`SELECT column_name FROM information_schema.columns WHERE table_name=$1`, [t]);
      const cols = rows.map((r) => r.column_name);
      expect(cols).toContain('source');
      expect(cols).toContain('as_of');
    }
  });
  it('users hold no plain-text phone or email', async () => {
    const { rows } = await db.query<{ column_name: string; data_type: string }>(`SELECT column_name, data_type FROM information_schema.columns WHERE table_name='users'`);
    for (const r of rows) if (/phone|email/.test(r.column_name)) expect(r.data_type).toBe('bytea');
  });
  it('a NUMERIC(18,4) round-trip is exact (no float in the driver path)', async () => {
    const { rows } = await db.query<{ v: string }>(`SELECT ($1::numeric(18,4) + $2::numeric(18,4))::text AS v`, ['17479.1667', '0.0001']);
    expect(rows[0]!.v).toBe('17479.1668');
  });
});
