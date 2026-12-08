# M0 release note (tag m0-done)
1. pnpm monorepo: domain, config, provider, observability, eslint plugin; api (NestJS), gateway, workers.
2. Money is an opaque decimal.js type; display-only HALF_UP rounding with Indian grouping; NUMERIC(18,4).
3. Versioned /config with effective_from + stamps; tax.yaml and charges.yaml UNFILLED (human only).
4. Guards in `pnpm gate` + pre-commit hook: float-on-Money lint, en/hi copy, no-literals, client-import,
   gitleaks (+Indian PII rules), log redaction; each proven by planted-violation tests.
5. MockProvider: 3 synthetic replay days, 1/10/100x, reconnect/gaps/stale scenarios, contract suite.
6. Stream path: ingest -> Redis cache + pub/sub -> WS gateway (<= 1 update/symbol/500 ms, batched).
7. Live/Delayed/Closed badge from heartbeat + market calendar; /health/feed; per-process metrics.
8. Phone/email OTP + JWT with rotating refresh (reuse detection); PII stored HMAC + AES-GCM; consent row.
9. Instrument master at 08:00 IST (BullMQ). Gate: 100 unit + 33 e2e green; demo:m0 PASS.
10. Open: Google sign-in, real OTP sender, recordings, vendor docs, tax/charges, holidays (PROGRESS.md).
