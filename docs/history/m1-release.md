# M1 release note (tag m1-done)
1. Expo app (SDK 58, expo-router): Home, Stock detail, Search; English/Hindi; light/dark.
2. Home: 4 index tiles with sparklines, market-session + Live/Delayed/Closed badges, portfolio card
   (empty until M3), top gainers/losers/most active/52-week highs/lows; source + as-of everywhere.
3. Stock: live LTP with tick flash, change, 1D-5Y charts (line/candle, Victory Native), OHLC,
   volume, 52-week range, top-5 depth (greyed when stale), fundamentals "not available" (D-034).
4. Search: typo-tolerant (pg_trgm) over stocks, ETFs, indices.
5. Server: /market/status, /market/movers, /quotes, /candles, /app-config; 1-minute candle writer
   + history backfill; ingest keeps prev close, session OHLC, 52-week range; depth refresh.
6. Staleness: DELAYED after 60 s without upstream heartbeat, clock-skew safe; greyed numbers + banner.
7. Gate adds app typecheck, 42 app tests, 12 compliance snapshots, real-services app e2e.
8. Measured: tick-to-screen p95 300-860 ms (< 1 s); stale badge 60.4-60.8 s after last heartbeat.
9. Review: 16 findings; all blockers/should-fixes fixed (D-033). Web preview renders (screenshots).
10. Open: vendor docs (M2), holiday circulars, Hindi review, fundamentals vendor, app name, repo.
