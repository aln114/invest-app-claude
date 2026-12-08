import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';

export class ConfigUnfilledError extends Error {
  constructor(name: string) {
    super(`config/${name}.yaml is UNFILLED. A human must supply its values (hard rule). Escalate.`);
    this.name = 'ConfigUnfilledError';
  }
}

export interface VersionedValue<T> {
  name: string;
  effective_from: string; // YYYY-MM-DD (IST calendar date)
  source: string;
  value: T;
  /** false when the file marks this version unverified (e.g. holidays pending a human). */
  verified: boolean;
  /** `<name>@<effective_from>#<sha256(value)[0..12]>`: stored with every computed result. */
  stamp: string;
}

export interface Versioned<T> {
  name: string;
  versions: readonly VersionedValue<T>[];
  /** Version in force on an IST calendar date (YYYY-MM-DD) or at an instant. */
  at(date: string | Date): VersionedValue<T>;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function findConfigDir(start = process.cwd()): string {
  if (process.env.CONFIG_DIR) return resolve(process.env.CONFIG_DIR);
  let d = resolve(start);
  for (;;) {
    if (existsSync(join(d, 'pnpm-workspace.yaml')) && existsSync(join(d, 'config'))) return join(d, 'config');
    const up = dirname(d);
    if (up === d) throw new Error('config dir not found (set CONFIG_DIR)');
    d = up;
  }
}

/** IST calendar date of an instant. */
export function istDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

const fileSchema = z.object({
  schema: z.string(),
  versions: z
    .array(
      z.object({
        effective_from: z.union([z.string(), z.date(), z.null()]),
        status: z.string().optional(),
        source: z.string().nullable(),
        verified: z.boolean().optional(),
        verified_on: z.union([z.string(), z.date(), z.null()]).optional(),
        value: z.unknown(),
      }),
    )
    .min(1),
});

function normDate(v: string | Date | null): string | null {
  if (v === null) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v;
}

export function loadVersioned<T>(name: string, schema: z.ZodType<T>, opts: { dir?: string } = {}): Versioned<T> {
  const file = join(opts.dir ?? findConfigDir(), `${name}.yaml`);
  // yaml 'core' schema would turn 2026-01-01 into a string anyway; keep strings.
  const raw = fileSchema.parse(parse(readFileSync(file, 'utf8')));
  if (raw.versions.some((v) => v.status === 'UNFILLED')) {
    const unfilled: Versioned<T> = {
      name,
      versions: [],
      at() { throw new ConfigUnfilledError(name); },
    };
    return unfilled;
  }
  const versions: VersionedValue<T>[] = raw.versions.map((v, i) => {
    const ef = normDate(v.effective_from);
    if (!ef || !ISO_DATE.test(ef)) throw new Error(`${name}.yaml version ${i}: effective_from must be YYYY-MM-DD`);
    if (!v.source) throw new Error(`${name}.yaml version ${i}: source is required`);
    const value = schema.parse(v.value);
    const hash = createHash('sha256').update(JSON.stringify(v.value)).digest('hex').slice(0, 12);
    return { name, effective_from: ef, source: v.source, value, verified: v.verified !== false, stamp: `${name}@${ef}#${hash}` };
  });
  for (let i = 1; i < versions.length; i++) {
    if (versions[i]!.effective_from <= versions[i - 1]!.effective_from) throw new Error(`${name}.yaml: effective_from must be strictly ascending`);
  }
  return {
    name,
    versions,
    at(date) {
      const d = typeof date === 'string' ? date : istDate(date);
      if (!ISO_DATE.test(d)) throw new Error(`bad date ${d}`);
      let hit: VersionedValue<T> | undefined;
      for (const v of versions) if (v.effective_from <= d) hit = v;
      if (!hit) throw new Error(`${name}: no version in force on ${d}`);
      return hit;
    },
  };
}
