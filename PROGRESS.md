# PROGRESS (max 80 lines; archive to docs/history/)

Milestone: M1 — Home + stock detail on mock (M0 approved 2026-12-08, D-025)
Status: IN PROGRESS

## Done
- M1 (in progress): server endpoints (status, movers, quotes, candles, fuzzy search) + candle writer;
  Expo app: Home, Stock detail, Search; data layer; en/hi; dark mode; 32 app tests; app e2e
  (tick-to-screen p95 ~300-500 ms; stale badge 60.6-60.7 s after last heartbeat)
- T0.1 skeleton, context files, task cards M0-M7, gate runner (scripts/gate.mjs)
- T0.2 Money (opaque decimal, D-012/13), display formatting (HALF_UP, Indian grouping), versioned
  config loader (effective_from + stamp), market status, seed configs; tax/charges UNFILLED
- T0.3 guards: local/no-float-money (typed ESLint), copy (en+hi), no-literals, client-import,
  gitleaks (+PAN/phone/OTP/email/broker-key rules), log redaction; 37 planted-violation tests
- T0.4 MockProvider: 3 synthetic days (D-002), 1/10/100x, scenarios normal/reconnect/gaps/stale,
  manual scheduler; provider contract suite (packages/provider/test/contract.ts)
- T0.5 migrations 0001 (+checksum-locked runner), services-up (compose or native, D-005),
  docker-compose, Dockerfile, .env.example, CI workflow; schema-convention e2e tests
- T0.6 stream path: Ingest (union of watched keys, cache+pubsub, reconnect gap fill, first-paint
  snapshot) -> Gateway (500 ms/symbol, batched, feed badge). e2e p95 tick-to-client ~250 ms @10x
- T0.7 auth (NestJS): phone/email OTP (Redis HMAC, TTL, attempts, cooldown, quotas), JWT +
  rotating refresh with reuse detection, logout, /auth/me, PII HMAC+AES-GCM, consent row.
  Google sign-in BLOCKED (client ID, D-011)
- T0.8 instrument master (BullMQ 08:00 IST + on start, upsert/deactivate), /health/feed
  (Live/Delayed/Closed), /metrics, /instruments search, en/hi compliance copy + snapshot tests
- T0.9 milestone gate + scripted demo (pnpm demo:m0: PASS) + reviewer pass: 13 findings fixed (D-023)

## Next
T1.1 Expo scaffold -> T1.2 status badge -> T1.3 home -> T1.4 stock detail -> T1.5 states -> T1.6 search

## Blocked / escalations open
- App name; git remote/repo home; OTP provider; Google OAuth client ID (D-008, D-011)
- tax.yaml + charges.yaml values (before M3); holiday circulars (D-010)
- Real tick recordings (D-002); vendor docs before M2; Hindi banned-list review (D-009)

## Last gate output
2026-12-08 M0: GREEN, 7 guards + build + 100 tests + 33 e2e. Demo PASS (p95 tick-to-client ~250-460 ms).

## Notes for next session
- Start M1 in a fresh session: CLAUDE.md, PROGRESS.md, docs/LOOP.md, docs/tasks/M1.md.
- Run `pnpm services:up` first (native PG16+Redis here; compose where Docker Hub is reachable).
- Gateway protocol: packages/domain/src/wire.ts. Feed badge: GET /health/feed or WS `feed` msgs.
