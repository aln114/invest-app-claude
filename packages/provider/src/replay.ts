import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { Instrument, InstrumentKey } from './types.js';

export interface ReplayTick { t: number; s: InstrumentKey; ltp: string; v: number; b?: string; a?: string }
export interface ReplayDay {
  date: string;
  source: string;
  sessionStartMs: number;
  prevClose: Record<InstrumentKey, string>;
  w52: Record<InstrumentKey, [string, string]>;
  ticks: ReplayTick[];
}

export function findFixturesDir(start = process.cwd()): string {
  if (process.env.REPLAY_DIR) return resolve(process.env.REPLAY_DIR);
  let d = resolve(start);
  for (;;) {
    if (existsSync(join(d, 'pnpm-workspace.yaml')) && existsSync(join(d, 'fixtures/replay'))) return join(d, 'fixtures/replay');
    const up = dirname(d);
    if (up === d) throw new Error('fixtures/replay not found (set REPLAY_DIR)');
    d = up;
  }
}

const cache = new Map<string, ReplayDay>();
export function loadDay(dir: string, date: string): ReplayDay {
  const k = `${dir}|${date}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const lines = gunzipSync(readFileSync(join(dir, 'days', `${date}.jsonl.gz`))).toString('utf8').split('\n').filter(Boolean);
  const header = JSON.parse(lines[0]!) as { type: string; source: string; date: string; session_open_utc: string; prevClose: Record<string, string>; w52: Record<string, [string, string]> };
  if (header.type !== 'header') throw new Error(`${date}: missing header`);
  const ticks: ReplayTick[] = [];
  for (let i = 1; i < lines.length; i++) {
    const r = JSON.parse(lines[i]!) as { t: string; s: string; ltp: string; v: number; b?: string; a?: string };
    ticks.push({ ...r, t: Date.parse(r.t) });
  }
  const day: ReplayDay = { date, source: header.source, sessionStartMs: Date.parse(header.session_open_utc), prevClose: header.prevClose, w52: header.w52, ticks };
  cache.set(k, day);
  return day;
}

export function listDays(dir: string): string[] {
  const sums = readFileSync(join(dir, 'SHA256SUMS'), 'utf8');
  return [...sums.matchAll(/days\/(\d{4}-\d{2}-\d{2})\.jsonl\.gz/g)].map((m) => m[1]!).sort();
}

export function loadInstruments(dir: string, asOf: string): Instrument[] {
  const f = JSON.parse(readFileSync(join(dir, 'instruments.json'), 'utf8')) as { source: string; instruments: Omit<Instrument, 'source' | 'asOf'>[] };
  return f.instruments.map((i) => ({ ...i, source: `mock:${f.source}`, asOf }));
}
