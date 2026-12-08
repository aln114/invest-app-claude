import { z } from 'zod';

const decStr = z.string().regex(/^-?\d+(\.\d+)?$/, 'decimal string (never a YAML float)');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const window = z.object({ start: hhmm, end: hhmm });

export const appSchema = z.object({
  display_name: z.string(),
  timezone: z.literal('Asia/Kolkata'),
  locales: z.array(z.enum(['en', 'hi'])),
  currency: z.literal('INR'),
  stale_after_seconds: z.number().int().positive(),
  gateway_min_interval_ms: z.number().int().positive(),
  home_indices: z.array(z.string().regex(/^IDX:.+/)).min(1),
});

export const calendarSchema = z.object({
  timezone: z.literal('Asia/Kolkata'),
  exchanges: z.array(z.enum(['NSE', 'BSE'])),
  weekly_off: z.array(z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])),
  sessions: z.object({
    pre_open: window.extend({ order_entry_end: hhmm }),
    open: window,
    post_close: window,
  }),
  holidays: z.array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), name: z.string() })),
  special_sessions: z.array(
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      name: z.string(),
      pre_open: window.optional(),
      open: window,
    }),
  ),
});
export type CalendarVersion = z.infer<typeof calendarSchema>;

export const scoreWeightsSchema = z.object({
  stock: z.object({
    weights: z.object({ quality: decStr, valuation: decStr, momentum: decStr, risk: decStr }),
    required_subscores: z.array(z.string()),
    min_subscores: z.number().int(),
    metric_availability_min: decStr,
    min_sector_peers: z.number().int(),
    lower_is_better: z.array(z.string()),
    labels: z.array(z.object({ min: z.number().int(), key: z.string() })),
  }),
  ipo: z.object({ gmp_weight_cap: decStr, min_subscription_full_days: z.number().int() }),
});

// Tax/charges: permissive about shape (a human designs it) but strict about numbers: any
// non-integer number anywhere is rejected, so rates must be written as decimal strings.
type Leaf = string | number | boolean | null | Leaf[] | { [k: string]: Leaf };
const noFloat: z.ZodType<Leaf> = z.lazy(() =>
  z.union([
    z.string(), z.boolean(), z.null(),
    z.number().int({ message: 'rates must be decimal strings (e.g. "0.001"), never YAML floats' }),
    z.array(noFloat), z.record(noFloat),
  ]),
);
export const taxSchema = z.record(noFloat);
export const chargesSchema = z.record(noFloat);

export const authSchema = z.object({
  otp_digits: z.number().int().min(6).max(8),
  otp_ttl_seconds: z.number().int().positive(),
  otp_max_verify_attempts: z.number().int().positive(),
  otp_resend_cooldown_seconds: z.number().int().positive(),
  otp_max_requests_per_hour: z.number().int().positive(),
  otp_max_requests_per_ip_per_hour: z.number().int().positive(),
  access_token_ttl_seconds: z.number().int().positive(),
  refresh_token_ttl_days: z.number().int().positive(),
  consent_notice_version: z.string(),
});
export type AuthConfig = z.infer<typeof authSchema>;
