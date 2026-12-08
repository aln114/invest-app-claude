# Data architecture

```
interface MarketDataProvider {
  connectStream(symbols, onTick)              // ltp, change, volume, bid/ask
  getQuote(symbol)                            // OHLC, prev close, 52w, depth
  getHistorical(symbol, interval, from, to)
  getInstruments()
  getIndices()
}
Adapters: Mock (replay; default), Angel One SmartAPI (prototype), Groww Trade API and
Zerodha Kite Connect (personal use; paid plans), Licensed vendor (production).
Broker APIs serve one account holder's own use. Showing live prices to the public
requires an exchange-authorised vendor or an exchange data licence: the vendor adapter
is the production path.
Flow: one upstream WebSocket per provider, subscribed to the union of watched symbols
-> Redis pub/sub + latest-quote cache -> own WebSocket gateway to clients, max 1 update
per symbol per 500 ms, batched. Stop streaming outside market hours and serve the last
close. Exponential-backoff reconnect, then a snapshot to fill gaps. Token-bucket limiter
per provider. 1-min candles in TimescaleDB.
Other feeds: IPO data API (poll every 5-10 min in bidding hours, hourly otherwise;
cross-check subscription with NSE/BSE pages); fundamentals, shareholding and corporate
actions refreshed daily after close; news by symbol/name; holidays and instrument
master at 08:00 IST.
Stack: Expo React Native + TypeScript; optional Next.js web; NestJS API + WS gateway;
PostgreSQL + TimescaleDB; Redis; BullMQ; TradingView Lightweight Charts (web) and
Victory Native (mobile); OTP + Google auth with JWT and refresh tokens; FCM;
AWS ap-south-1.
Data model: users, consents, instruments, quotes_latest, candles_1m, fundamentals,
corporate_actions, holdings_lots, lot_adjustments, transactions, config_versions,
watchlists, watchlist_items, alerts, alert_events, ipos, ipo_subscriptions,
ipo_gmp_history, user_ipo_applications, scores, score_runs, broker_charge_profiles.
Every quote, subscription and GMP row has source and as_of.
```
