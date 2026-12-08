#!/usr/bin/env node
// Deterministic SYNTHETIC replay fixtures (D-002). Not market data: prices are a seeded random
// walk in integer paise on a 5-paise tick grid. Real recordings replace these when supplied.
// Output: fixtures/replay/instruments.json, fixtures/replay/days/<date>.jsonl.gz
//   line 1: {"type":"header","source":"synthetic-replay","date":...,"prevClose":{key:"123.45"},"w52":{key:["lo","hi"]}}
//   then:   {"t":"<ISO UTC>","s":"<key>","ltp":"1543.20","v":<cumulative volume>,"b":"1543.15","a":"1543.25"}
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const SEED = 20261208;
const DAYS = ['2026-12-03', '2026-12-04', '2026-12-07'];
const OPEN_UTC = '03:45:00'; // 09:15 IST
const SESSION_S = 6 * 3600 + 15 * 60; // to 15:30 IST

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = mulberry32(SEED);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const fmt = (paise) => { const s = paise < 0 ? '-' : ''; const a = Math.abs(paise); return `${s}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`; };

// [key, name, segment, sector, base price paise, lot, every_s range]
const EQ = [
  ['RELIANCE', 'Reliance Industries', 'Energy', 154320], ['TCS', 'Tata Consultancy Services', 'IT', 318540],
  ['HDFCBANK', 'HDFC Bank', 'Financials', 99815], ['INFY', 'Infosys', 'IT', 161230],
  ['ICICIBANK', 'ICICI Bank', 'Financials', 138960], ['SBIN', 'State Bank of India', 'Financials', 97245],
  ['ITC', 'ITC', 'FMCG', 40810], ['LT', 'Larsen & Toubro', 'Industrials', 405670],
  ['BHARTIARTL', 'Bharti Airtel', 'Telecom', 210455], ['HINDUNILVR', 'Hindustan Unilever', 'FMCG', 236720],
  ['KOTAKBANK', 'Kotak Mahindra Bank', 'Financials', 213385], ['AXISBANK', 'Axis Bank', 'Financials', 126840],
  ['BAJFINANCE', 'Bajaj Finance', 'Financials', 102565], ['MARUTI', 'Maruti Suzuki', 'Auto', 1612450],
  ['SUNPHARMA', 'Sun Pharmaceutical', 'Healthcare', 182330], ['ASIANPAINT', 'Asian Paints', 'Materials', 291275],
  ['WIPRO', 'Wipro', 'IT', 25790], ['NTPC', 'NTPC', 'Utilities', 33015], ['POWERGRID', 'Power Grid Corp', 'Utilities', 27860],
  ['IRCTC', 'Indian Railway Catering', 'Consumer', 72540],
];
const instruments = [];
const series = [];
let token = 1000;
for (const [sym, name, sector, base] of EQ) {
  instruments.push({ key: `NSE:${sym}`, token: String(++token), symbol: sym, name, exchange: 'NSE', segment: 'EQ', lotSize: 1, tickSize: '0.05', sector, isin: null });
  series.push({ key: `NSE:${sym}`, base, every: [3, 12], vol: 0.0009, tick: 5 });
}
for (const sym of ['RELIANCE', 'TCS']) {
  instruments.push({ key: `BSE:${sym}`, token: String(++token), symbol: sym, name: EQ.find((e) => e[0] === sym)[1], exchange: 'BSE', segment: 'EQ', lotSize: 1, tickSize: '0.05', sector: EQ.find((e) => e[0] === sym)[2], isin: null });
  series.push({ key: `BSE:${sym}`, base: EQ.find((e) => e[0] === sym)[3], every: [6, 20], vol: 0.0009, tick: 5 });
}
for (const [key, name, exch, base] of [['NIFTY 50', 'NIFTY 50', 'NSE', 2612455], ['SENSEX', 'S&P BSE SENSEX', 'BSE', 8574120], ['NIFTY BANK', 'NIFTY BANK', 'NSE', 5934510], ['NIFTY MIDCAP 100', 'NIFTY MIDCAP 100', 'NSE', 6072085]]) {
  instruments.push({ key: `IDX:${key}`, token: String(++token), symbol: key, name, exchange: exch, segment: 'INDEX', lotSize: 1, tickSize: '0.01', sector: null, isin: null });
  series.push({ key: `IDX:${key}`, base, every: [1, 2], vol: 0.00025, tick: 1, index: true });
}

mkdirSync('fixtures/replay/days', { recursive: true });
writeFileSync('fixtures/replay/instruments.json', JSON.stringify({ source: 'synthetic-replay', generated_seed: SEED, instruments }, null, 1) + '\n');

const last = Object.fromEntries(series.map((s) => [s.key, s.base]));
for (const date of DAYS) {
  const prevClose = Object.fromEntries(series.map((s) => [s.key, fmt(last[s.key])]));
  const w52 = Object.fromEntries(series.map((s) => [s.key, [fmt(Math.round(s.base * 0.72 / s.tick) * s.tick), fmt(Math.round(s.base * 1.21 / s.tick) * s.tick)]]));
  const events = [];
  for (const s of series) {
    let p = last[s.key]; let v = 0; let t = Math.floor(rnd() * 3);
    // gap at open
    p = Math.max(s.tick, p + Math.round((gauss() * s.vol * 4 * p) / s.tick) * s.tick);
    while (t < SESSION_S) {
      p = Math.max(s.tick, p + Math.round((gauss() * s.vol * p) / s.tick) * s.tick);
      v += s.index ? 0 : 1 + Math.floor(rnd() * 900);
      const ms = Math.floor(rnd() * 1000);
      const spread = s.index ? 0 : s.tick;
      events.push({ ts: t * 1000 + ms, line: { s: s.key, ltp: fmt(p), v, ...(s.index ? {} : { b: fmt(p - spread), a: fmt(p + spread) }) } });
      t += s.every[0] + Math.floor(rnd() * (s.every[1] - s.every[0] + 1));
    }
    last[s.key] = p;
  }
  events.sort((a, b) => a.ts - b.ts || (a.line.s < b.line.s ? -1 : 1));
  const open = Date.parse(`${date}T${OPEN_UTC}Z`);
  const out = [JSON.stringify({ type: 'header', source: 'synthetic-replay', date, session_open_utc: new Date(open).toISOString(), prevClose, w52 })];
  for (const e of events) out.push(JSON.stringify({ t: new Date(open + e.ts).toISOString(), ...e.line }));
  writeFileSync(`fixtures/replay/days/${date}.jsonl.gz`, gzipSync(out.join('\n') + '\n', { level: 9 }));
  console.log(`${date}: ${events.length} ticks`);
}
