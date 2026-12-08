# Product spec

Source: build prompt <product_spec>. Milestone mapping in docs/tasks/.

```
HOME: live tiles for NIFTY 50, SENSEX, BANK NIFTY, NIFTY MIDCAP (value, change, %,
sparkline); market-status badge from config/market_calendar.yaml (Pre-open 09:00-09:15
with order entry to 09:08, Open 09:15-15:30, Post-close 15:40-16:00, Closed, Holiday,
special sessions such as Muhurat); top gainers, losers, most active, 52-week high/low
movers; "Your portfolio today" card (value, day P&L Rs and %, overall P&L).
STOCK DETAIL: live LTP with green/red tick flash; charts 1D (1-min), 1W, 1M, 3M, 1Y, 5Y,
line/candle toggle; OHLC, volume, 52w range, market cap, P/E, P/B, dividend yield, EPS,
ROE, debt/equity; top-5 depth when available; quarterly results; shareholding
(promoter/FII/DII/retail, pledge %); corporate actions; news; add to watchlist, add
holding, set alert.
PORTFOLIO: manual lots (symbol, qty, price, date, charges), broker CSV import with
row-level errors, optional broker sync through official APIs. On every tick: current
value, invested, unrealised P&L, day P&L, FIFO realised P&L, net P&L after charges from
a per-broker charge profile, STCG/LTCG tax view, XIRR (portfolio and per stock),
allocation donut (stock, sector, market cap), best/worst, sortable holdings list.
Splits and bonuses adjust lots automatically.
IPO: tabs Upcoming / Open / Closed-awaiting-listing / Listed; detail (price band, lot,
minimum investment, issue size, fresh vs OFS, all dates, registrar, lead managers,
RHP/DRHP link, financials, objects of issue); live subscription by category (QIB, bNII,
sNII, Retail, Employee, Total) with last-updated time; GMP trend and estimated listing
labelled "Unofficial, indicative only" on every surface; allotment deep links to the
registrar and to BSE/NSE; IPO P&L (applied / allotted n lots / not allotted, listing
gain, live P&L); alerts for open, last day, allotment, listing, GMP move > X%.
SCORES: Stock Score and IPO Score with expandable sub-scores, weight sliders, saved
screeners (e.g. P/E < 20 AND ROE > 15 AND price > 200-DMA), "Why this score" in plain
language, and the disclaimer from <compliance> on every ranking screen.
WATCHLISTS AND ALERTS: multiple lists, drag to reorder, live prices; alerts for price
above/below, % move, 52w break, volume spike, score change; evaluated on the server and
delivered by FCM/APNs push + in-app inbox, with a cooldown to prevent duplicates.
OTHER: fuzzy search (stocks, ETFs, indices, IPOs); dark mode; English + Hindi; optional
login (phone/email OTP, Google); DPDP consent, data export, account deletion.
```

## Mission
```
Build "<APP_NAME>": a mobile-first app for Indian retail investors that tracks NSE/BSE
stocks and IPOs in real time, shows live profit and loss as prices move, and ranks
stocks and IPOs with a transparent, explainable 0-100 score.
Look and feel: calm and simple, lots of white space, green = gain, red = loss,
one-tap navigation. The simplicity of apps like Groww is a reference only: never copy
any brand's name, logo, icons, colours or screens.
Users: beginner and intermediate investors; NSE + BSE; mainboard + SME IPOs.
Locale: INR (Rs/₹), Indian grouping (1,23,45,678; lakh/crore), Asia/Kolkata, English + Hindi.
```

## Priorities
```
When goals conflict, the higher one wins, always:
1. Correct money maths (P&L, charges, FIFO, tax split, XIRR, scores)
2. Compliance and data licensing
3. Security and privacy (secrets, tokens, DPDP Act 2023)
4. Real-time reliability (tick-to-screen < 1 s, stale marking, reconnects)
5. UX clarity
6. Feature breadth
```

## Harness
```
Build this in M0, before any feature code, and keep it green:
- Docker Compose for Postgres/Timescale, Redis, API, gateway, workers. `pnpm dev:mock`
  runs everything on replayed ticks (1x/10x/100x, with scripted gaps, reconnects and a
  stale feed).
- Only .env.example in the repo. You never see real keys; live adapters are proven with
  recorded fixtures and smoke-tested by a human.
- Guards (run after every edit and in CI): an ESLint rule that blocks float maths on
  Money; a copy guard for banned words in en + hi strings; a no-literals guard in
  domain/charges and domain/tax; a client-import guard (the app cannot import services or
  vendor SDKs); gitleaks; a log-redaction test.
- Gates: golden tests (every <domain_truth> number); property tests (fast-check,
  1,000 runs: quantity never negative, realised + remaining cost = total cost, split
  invariance); adapter contract tests; replay e2e (tick-to-screen p95 < 1 s, stale badge
  at 60 s, gap fill after reconnect); compliance snapshot tests (disclaimers, GMP labels).
- `pnpm gate` runs all of them. You may not commit unless it passes; CI runs the same.
- Each guard has a test that plants a violation and proves the guard catches it.
- Observability: JSON logs with a field allowlist; metrics for tick lag, sockets,
  fan-out time, alert lag, stale symbols; /health/feed drives the Live/Delayed/Closed badge.
```
