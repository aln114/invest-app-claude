import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { findConfigDir } from '@app/config';

const PATTERNS: [RegExp, string][] = [
  [/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '[jwt]'],
  [/\b(bearer|token|apikey|api_key|secret|password)\b(\s*[:=]\s*|\s+)\S+/gi, '$1$2[redacted]'],
  // OTP-like codes (4-8 digits, optionally spaced) shortly after the words otp/code/pin/passcode
  [/\b(otp|code|pin|passcode)\b([^\d\n]{0,20})\d(?:[\s-]?\d){3,7}\b/gi, '$1$2[otp]'],
  // unlabelled opaque tokens (base64url, >= 32 chars)
  [/(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{32,}(?![A-Za-z0-9_-])/g, '[token]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  [/\b[A-Z]{3}[ABCFGHLJPT][A-Z][0-9]{4}[A-Z]\b/g, '[pan]'],
  [/(?<![\d.])(\+?91[\s-]?)?[6-9]\d{9}(?![\d.])/g, '[phone]'],
  [/\b[A-Fa-f0-9]{32,}\b/g, '[hex-secret]'],
];

export function scrubString(s: string): string {
  let out = s;
  for (const [re, rep] of PATTERNS) out = out.replace(re, rep);
  return out;
}

let allow: Set<string> | null = null;
export function allowedFields(): Set<string> {
  if (!allow) {
    const doc = parse(readFileSync(join(findConfigDir(), 'log-allowlist.yaml'), 'utf8')) as { fields: string[] };
    allow = new Set(doc.fields);
  }
  return allow;
}

/** Drop non-allowlisted keys (top level) and scrub every string value, recursively. */
export function sanitize(obj: Record<string, unknown>, fields = allowedFields()): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!fields.has(k)) continue;
    out[k] = scrubValue(v, 0);
  }
  return out;
}

function scrubValue(v: unknown, depth: number): unknown {
  if (depth > 4) return '[depth]';
  if (typeof v === 'string') return scrubString(v);
  if (Array.isArray(v)) return v.slice(0, 50).map((x) => scrubValue(x, depth + 1));
  if (v instanceof Error) return { name: v.name, message: scrubString(v.message) };
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      if (/(token|secret|password|otp|phone|email|pan|key|authorization|cookie)/i.test(k)) continue;
      o[k] = scrubValue(x, depth + 1);
    }
    return o;
  }
  return v;
}
