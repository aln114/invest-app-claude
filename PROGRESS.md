# PROGRESS (max 80 lines; archive to docs/history/)

Milestone: M0 — scaffold + harness + context + mock provider + auth + instrument master
Status: IN PROGRESS

## Done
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

## Next
T0.1 skeleton/context/gate -> T0.2 Money+config -> T0.3 guards -> T0.4 mock provider ->
T0.5 DB/compose/CI -> T0.6 stream e2e -> T0.7 auth -> T0.8 instruments/health/logs -> T0.9 review

## Blocked / escalations open
- App name; git remote/repo home; OTP provider; Google OAuth client ID (D-008, D-011)
- tax.yaml + charges.yaml values (before M3); holiday circulars (D-010)
- Real tick recordings (D-002); vendor docs before M2; Hindi banned-list review (D-009)
- Confirm D-001 (goldens per milestone)

## Last gate output
2026-12-08 T0.8: GREEN, 7 guards + build + 96 tests + 26 e2e (schema, stream, auth, health, IM).

## Notes for next session
