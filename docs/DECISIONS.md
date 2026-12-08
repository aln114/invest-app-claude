# Decisions (append-only)

Format: number | date | context | choice | alternatives. "PENDING HUMAN" = interim, needs confirmation.

D-001 | 2026-12-08 | Gate must contain golden tests for every domain_truth number and be green, but
FIFO/XIRR/IPO/score code lands in M3-M5; skipping tests is banned. | Each domain_truth golden joins
the gate in the milestone that implements it; full set mandatory from M5. M0 goldens: Money
arithmetic + display rounding. | Implement all domain maths in M0 (reorders milestones); commit
red tests (violates gate). CONFIRMED by human 2026-12-08 (D-025).

D-002 | 2026-12-08 | Mock needs "3 recorded days" but no recorder/keys exist in dev. | Deterministic
synthetic sessions (seeded random walk) in fixtures/replay, every tick tagged
source="synthetic-replay". Same file format a real recorder will write. | Wait for real
recordings (blocks M0). PENDING HUMAN: supply recordings.

D-003 | 2026-12-08 | ">60 s old -> grey" would flag illiquid but healthy symbols. | Staleness is
measured from the provider's last heartbeat/snapshot for that symbol's feed, not last trade time.
| Last-trade age (false positives on illiquid stocks).

D-004 | 2026-12-08 | Rounding mode unspecified. | Display rounding ROUND_HALF_UP (all domain_truth
values agree: 2463.8667->2463.87, 63.5->64, 71.33->71). No rounding in storage/compute; DB
NUMERIC(18,4). | Banker's rounding.

D-005 | 2026-12-08 | Docker Hub unreachable from the build workspace. | docker-compose.yml targets
timescale/timescaledb + redis images for local/CI; workspace gate runs on native PG16 + Redis 7.
Timescale-only DDL is guarded by `IF EXISTS (pg_extension timescaledb)`. CI uses the Timescale
image so hypertables are exercised there. | None viable here.

D-006 | 2026-12-08 | "NestJS API + WS gateway": gateway framework unspecified. | API on NestJS;
gateway is a small `ws` server process (one job: fan-out, easier to load-test). | Nest WS gateway.

D-007 | 2026-12-08 | Expo install is heavy and M0 has no screens. | apps/mobile in M0 is a typed
package (client-import guard target, i18n strings, Money display); Expo/RN deps added in M1. |
Full Expo scaffold now.

D-008 | 2026-12-08 | <APP_NAME> unfilled. | Working name "invest-app"; display name read from
config/app.yaml. PENDING HUMAN.

D-009 | 2026-12-08 | Hindi banned-copy list not given. | Seeded Hindi/Hinglish equivalents in
config/banned-copy.yaml (incl. Devanagari forms). PENDING HUMAN: native-speaker review.

D-010 | 2026-12-08 | Holidays must come from config but none are supplied. | Calendar ships with
the spec's session times and an empty holiday list flagged `verified: false`; status badge shows
"Holiday" only for listed dates. PENDING HUMAN: NSE/BSE circulars for 2026-2027.

D-011 | 2026-12-08 | OTP delivery provider + Google OAuth client unknown. | OTP behind an
`OtpSender` port; dev/CI sender writes to an in-memory outbox (never logs the code). Google
sign-in BLOCKED pending client ID. PENDING HUMAN.

D-012 | 2026-12-08 | "Branded Money type over decimal.js". | Opaque class with a unique-symbol
brand wrapping a decimal.js clone (precision 60). valueOf/toString/toJSON/toPrimitive throw, so
`+`, `<`, template strings and JSON cannot silently coerce. Money.of accepts strings only.
| Intersection-branded Decimal (Decimal ops return unbranded Decimal; `+` concatenates strings).

D-013 | 2026-12-08 | NUMERIC(18,4) storage vs "round only in display": derived values such as
pro-rata net proceeds (17,479.1666...) have > 4 dp. | Store only inputs (prices, charges,
quantities), which are <= 4 dp; derived values are recomputed on read. toStorageString() throws
on > 4 dp instead of rounding. | Store derived values rounded (violates rule) or as TEXT.

D-014 | 2026-12-08 | Spec tile "NIFTY MIDCAP" names no specific index. | NIFTY MIDCAP 100 (key
"IDX:NIFTY MIDCAP 100"). | NIFTY Midcap 150 / Midcap Select. Changeable in instrument master.

D-015 | 2026-12-08 | Provider Tick/Quote shape. | Prices are canonical decimal strings at the
provider boundary; `change` is exact (ltp - prevClose); percentages are computed only in the
display layer (no rounding outside display). Staleness hooks: onStatus + onHeartbeat (D-003).
Instrument key format "<NSE|BSE|IDX>:<SYMBOL>". | Provider-computed rounded change %.

D-016 | 2026-12-08 | DPDP + "never log PII": how to store phone/email. | users holds HMAC-SHA256
(keyed, for lookup/uniqueness) + AES-256-GCM ciphertext (for sending OTPs). Keys from env, never
in repo. | Plain text with column encryption at the DB layer only.

D-017 | 2026-12-08 | M0 schema scope. | M0 creates users, consents, refresh_sessions,
config_versions, instruments, quotes_latest, candles_1m. Remaining tables arrive with their
milestone as new migrations (applied migrations are checksum-locked). | All tables now.

D-018 | 2026-12-08 | Incident: commit 28fb505 was created while the gate was red (gate output was
piped through `tail`, masking the exit code). | Fixed the lint error and amended that unpushed
commit after a green gate; added .githooks/pre-commit that runs `pnpm gate` and refuses the
commit on red (`git config core.hooksPath .githooks`; documented in CLAUDE.md). | Rely on discipline.

D-019 | 2026-12-08 | Market session for the mock in dev/CI (wall clock is often outside hours). |
Ingest writes `marketClock` to feed:state: replay time for the mock, wall clock for real
providers. Badge/health use it. | Always wall clock (mock would show CLOSED most of the day).

D-020 | 2026-12-08 | Gateway throttle scope. | Per symbol globally (not per socket): a symbol
is flushed at most once per 500 ms to every subscriber; pending updates are coalesced to the
newest. Newly watched symbols get an immediate snapshot from ingest. Max 200 keys/socket.
Anonymous sockets allowed in M0 (public quotes; licensing per D-002/M7). | Per-socket throttles.

D-021 | 2026-12-08 | OTP/JWT parameters (TTL, attempts, cooldown, quotas, token lifetimes) are
not given. | config/auth.yaml (versioned): 6-digit OTP, 5 min TTL, 5 attempts, 30 s resend
cooldown, 5/hour per identifier, 20/hour per IP, access JWT 15 min (HS256), refresh 30 days,
rotating with family revoke on reuse; logout/reuse revocation checked on every request. OTPs live
only in Redis as keyed HMACs. Sign-in records DPDP consent against a notice version. | Longer
sessions; stateless access tokens (revocation lag).

D-022 | 2026-12-08 | Compliance snapshot tests before any screen exists. | apps/mobile/src/i18n
holds en/hi copy for disclaimer, GMP label, tax label, score labels and feed states; tests assert
the English text is verbatim from docs/COMPLIANCE.md / SPEC / DOMAIN and that Hindi has every key
with matching placeholders. Hindi wording PENDING native review (with D-009). Screen-level
snapshots are added per screen from M1. | Wait for M1.

D-023 | 2026-12-08 | M0 fresh-eyes review (independent reviewer agent): 2 blockers, 7
should-fix, 4 nits. | Fixed all blockers and should-fixes: gateway validates messages and never
crashes on bad input; unknown keys rejected (instruments:keys set) and ingest snapshots use
allSettled; subscribe snapshot counts against the per-client 500 ms budget; cache writes are
newer-only (Lua); OTP/opaque-token redaction widened; money-name lint list widened (+change,
value, tick_size, mtm) and plant test asserts only the local rule; metrics served per process on
internal ports (not the public API) with value-asserting tests; migration re-run + checksum lock
tested; tax/charges reject YAML floats; Instrument/Candle carry source+asOf; OTP_SENDER must be
explicit; refresh rotation is one transaction; repeated query params -> 400; calendar uses its
configured timezone and is re-picked per day; home indices moved to config/app.yaml. |
Deferred: none.

D-025 | 2026-12-08 | Human approval. | M0 APPROVED by the human on 2026-12-08 17:29 IST. D-001
CONFIRMED: domain-truth goldens join the gate in the milestone that implements them (M3
portfolio, M4 IPO, M5 scores); full set mandatory from M5. | -

D-026 | 2026-12-08 | Where the app gets market status, movers, quotes and charts (it may import
only @app/domain). | API endpoints over Redis cache + candles_1m: /app-config, /market/status
(replay clock for the mock), /market/movers, /quotes/:key (+ depth snapshot), /candles/:key
(1D = 1-min bars of the latest IST session; 1W 15-min, 1M 1-hour, 3M/1Y daily, 5Y weekly via
date_bin), /instruments/:key/fundamentals (available:false until a vendor is documented). | App
computes status from config (would need the config package on device).

D-027 | 2026-12-08 | Movers need quotes for the whole universe, but real providers stream only
watched symbols (licence + rate limits). | Mock streams its whole universe (26 instruments);
real providers stream watched keys + home indices; vendor movers endpoints decide the real-feed
design in M2/M7. Quotes now carry prev close, session OHLC and 52-week range (ingest-maintained;
prev close = ltp - change, exact). | Separate snapshot polling per symbol.

D-028 | 2026-12-08 | M1 charts need 1-minute candles, listed under M2 (T2.5). | Pulled the candle
writer forward: ingest ticks -> 1-min buckets (as-of minute, cumulative-volume deltas, late ticks
from older minutes ignored) upserted every 2 s; provider history backfilled on start. Timescale
hypertable/continuous aggregates remain M2. | Static fixture charts.

D-029 | 2026-12-08 | M1 app structure and gate measurement. | Expo SDK 58 + expo-router; screens
in apps/mobile/src/screens, data layer (ApiClient, FeedClient with ref-counted subs + backoff
reconnect, QuoteStore via useSyncExternalStore). Main chart = Victory Native (Skia), mocked under
Jest; sparklines = react-native-svg (tiny). Tick-to-screen is measured in a real-services e2e
(api + gateway + workers on mock 10x) from the tick's as-of to the React commit of the Stock
screen showing it (Profiler). Stale badge e2e: feed freezes (scenario `e2e`), the screen must turn
DELAYED 60.0-62.5 s after the last upstream heartbeat. App-side rule: DELAYED when heartbeat or
last gateway message is > stale_after_seconds old in a live session (60.000 s is still LIVE). |
Detox/device e2e (needs simulators; not available in CI here).

D-030 | 2026-12-08 | RN Testing Library v14 (async render/fireEvent) and jest-expo; app tests run
in the gate (`pnpm --filter @app/mobile test` / `test:e2e`); the e2e launcher lives in
test/mobile-e2e (it needs Node/pg, which the client-import guard forbids under apps/). | -

D-031 | 2026-12-08 | Victory Native 44 depends on the renamed `react-native-skia` 2.15, while Expo
SDK 58 bundles `@shopify/react-native-skia` 2.14: two native Skia libraries in one app. | Pinned
victory-native 42.0.1 (peer @shopify/react-native-skia >=2.6 <3) and a workspace override to
Skia 2.14.0. The chart is lazy-loaded so web can load CanvasKit first (src/skiaReady.web.ts). |
Upgrade Skia past Expo's bundled version (unsupported native module mismatch).

D-032 | 2026-12-08 | Depth is a snapshot, not a stream (mock and broker REST). | Ingest refreshes
depth every 5 s for user-watched equities; the app greys depth and warns when its as-of is older
than stale_after_seconds during a live session (hard rule: >60 s stale -> greyed). Chart colour
follows the day's change, not the first/last candle in the window. | Hide depth.

D-033 | 2026-12-08 | M1 fresh-eyes review: 2 blockers, 10 should-fix, 4 nits. | Fixed: source +
as-of on every mover card (oldest value shown); compliance snapshots for Home/Stock/Search in
en/hi x light/dark, scanned by the copy guard (.snap); 52-week range extends on breakouts;
session OHLC resets on the IST date of the market clock; feed socket race (stale handlers
detached); staleness is clock-skew safe (server-measured heartbeat age + local elapsed; depth age
uses API serverTime); unverified holiday list shown next to the badge; charts/sparklines greyed
when stale; movers skip bad cache entries and de-duplicate NSE/BSE listings; 1D candle query uses
a ts range, trailing windows aligned to buckets; candle writer single-flight with re-queue on
failure; CORS off unless CORS_ORIGINS lists origins; Muhurat pre-open label; useAsync ignores
out-of-order responses. Accepted as-is: tick-to-screen is a renderer commit, not a device paint
(device measurement needs Detox/simulators, M7); /market/status polls every 15 s while the feed
session updates every 1 s.

D-034 | 2026-12-08 | Quarterly results, shareholding, corporate actions and news have no source.
| Shown as "Not available yet" (no_vendor) on the Stock screen. ESCALATION: a licensed
fundamentals/corporate-actions/news vendor is needed; corporate actions block M3 automatic
split/bonus adjustment (manual entry possible meanwhile). | Scraping (licence risk).
