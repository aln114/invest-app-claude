# CLAUDE.md — read first, every session (max 150 lines)

App working name: "invest-app" (display name comes from config/app.yaml; real name pending, see DECISIONS D-008).
Indian retail investor tracker: NSE/BSE stocks + IPOs, live P&L, explainable 0-100 scores.

## Priorities (higher wins)
1 money maths  2 compliance + data licensing  3 security/privacy (DPDP 2023)
4 real-time reliability (tick-to-screen < 1 s)  5 UX clarity  6 breadth

## Hard rules
ALWAYS
- Money = decimal end to end: NUMERIC(18,4) in Postgres; `Money` (packages/domain/src/money.ts,
  branded over decimal.js) in TS. Quantities are integers. Round only in display (`formatINR`).
- Rates, charges, tax rules, market hours, holidays, score weights: versioned YAML in /config
  with effective_from. Read via `@app/config`. Never hard-code.
- Every market number on screen shows source + "as of". In market hours, >60 s stale -> greyed.
  Staleness = feed heartbeat/snapshot time, not last trade (D-003).
- Store UTC (timestamptz), show IST (Asia/Kolkata).
- Money/charge/FIFO/XIRR/score functions: failing test first, from docs/DOMAIN.md.
- Dev + CI use the mock provider (replay) only.
NEVER
- JS number/float for money; parseFloat/Number() on prices.
- UI words (en or hi): "Buy now", "Sure-shot", "Guaranteed", "Multibagger", "Target price".
  Allowed: "Top-scored", "Strong on <quality>", "Watch", "Low score". List: config/banned-copy.yaml
- Call a market-data provider from the client or send any key to it.
- Log/commit tokens, keys, OTPs, PAN, phones, emails.
- Delete/skip/loosen/comment-out a test to pass a gate.
- Invent an endpoint, field, rate limit, tax rate or charge. Not in docs/vendors/ or /config
  => unknown => stop and escalate.
- Fill a value in config/tax.yaml or config/charges.yaml (human only).

## Repo map
packages/domain          Money, (later) FIFO/charges/tax/XIRR/scores. domain/src/{charges,tax}: no literals.
packages/config          versioned YAML loader (effective_from), zod schemas, market calendar/session
packages/provider        MarketDataProvider interface, MockProvider (replay), contract test suite
packages/observability   JSON logger with field allowlist + redaction, prom metrics
packages/eslint-plugin-local  rule `local/no-float-money`
services/api             NestJS: auth (OTP + JWT/refresh), instruments, /health/feed, /metrics
services/gateway         client WebSocket gateway (Redis -> clients, 500 ms/symbol batching)
services/workers         ingest (provider -> Redis), instrument-master job (BullMQ, 08:00 IST)
apps/mobile              Expo app (M1). May import only @app/domain (guarded).
config/                  app, market_calendar, tax, charges, score_weights, banned-copy, log-allowlist
fixtures/replay/         replay days (synthetic until real recordings, D-002)
db/migrations/           plain SQL, applied in order by scripts/migrate.mjs
scripts/gate.mjs         the gate; scripts/guards/* guard scripts
docs/                    SPEC DOMAIN DATA COMPLIANCE LOOP DECISIONS vendors/ tasks/ history/

## Commands
pnpm install
pnpm services:up      # local Postgres 16 + Redis 7 (native here; docker compose elsewhere)
pnpm db:migrate
pnpm gate             # guards, typecheck, tests (unit/golden/property/contract/guard-plants), e2e
git config core.hooksPath .githooks   # pre-commit runs the gate (D-018)
pnpm dev:mock         # api + gateway + workers on replay; REPLAY_SPEED=1|10|100, REPLAY_SCRIPT=gaps
pnpm replay:generate  # regenerate synthetic replay fixtures (deterministic seed)
pnpm --filter @app/mobile test       # app unit/screen tests (jest-expo)
pnpm --filter @app/mobile test:e2e   # app e2e on real services: tick-to-screen + stale badge
pnpm --filter @app/mobile web        # run the app in a browser (needs dev:mock running)

## Gate
`pnpm gate` must pass before every commit; CI runs the same. Paste its summary into the task reply.
Each guard has a test in test/guards/ that plants a violation and proves the guard fails.
Golden tests for domain_truth join the gate in the milestone that implements them (D-001).

## Session protocol (docs/LOOP.md is authoritative)
Start: read CLAUDE.md, PROGRESS.md, docs/LOOP.md, current docs/tasks/Mx.md. Load others just in time.
End of task: 5-line summary into PROGRESS.md, DECISIONS.md if a choice was made, one conventional commit.
Milestone end: reviewer pass, tag mX-done, 10-line release note, STOP for human approval.
Escalate: paid plan/licence/key, legal/compliance, tax/charges values, breaking schema change,
task BLOCKED twice, spec contradiction. Otherwise: simplest option, log in DECISIONS.md.
Facts > 90 days old (vendor docs, rates) are re-verified before use.
