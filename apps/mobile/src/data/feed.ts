/**
 * Live quotes over our WebSocket gateway. Ref-counted subscriptions (many components can watch the
 * same symbol), exponential-backoff reconnect with re-subscribe, and a store that components read
 * with useSyncExternalStore. Gateway already throttles to 1 update/symbol/500 ms.
 */
import type { ClientMsg, ServerMsg, WireQuote } from '@app/domain';
import type { FeedState } from './feedView';

type WsLike = { readyState: number; send(d: string): void; close(): void; onopen: ((e: unknown) => void) | null; onclose: ((e: unknown) => void) | null; onmessage: ((e: { data: unknown }) => void) | null; onerror: ((e: unknown) => void) | null };
export type WsFactory = (url: string) => WsLike;
const OPEN = 1;

export interface StoredQuote extends WireQuote { receivedAt: number }

export class QuoteStore {
  #quotes = new Map<string, StoredQuote>();
  #feed: FeedState = { serverBadge: null, session: null, heartbeatAt: null, heartbeatAgeMs: null, feedReceivedAt: null, lastMessageAt: null, connected: false };
  #listeners = new Set<() => void>();

  subscribe = (l: () => void) => { this.#listeners.add(l); return () => { this.#listeners.delete(l); }; };
  #emit() { this.#listeners.forEach((l) => l()); }

  get(key: string): StoredQuote | undefined { return this.#quotes.get(key); }
  get feed(): FeedState { return this.#feed; }

  applyQuotes(qs: WireQuote[], now = Date.now()) {
    let changed = false;
    for (const q of qs) {
      const cur = this.#quotes.get(q.key);
      if (cur && cur.asOf >= q.asOf) continue; // never go back in time; ignore duplicates
      this.#quotes.set(q.key, { ...q, receivedAt: now });
      changed = true;
    }
    if (changed) this.#emit();
  }

  /** Seed from a REST snapshot (only if newer than what the socket already gave us). */
  seed(q: WireQuote | null) { if (q) this.applyQuotes([q]); }

  setFeed(patch: Partial<FeedState>) { this.#feed = { ...this.#feed, ...patch }; this.#emit(); }
}

export class FeedClient {
  #ws: WsLike | null = null;
  #refs = new Map<string, number>();
  #attempt = 0;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #closed = false;

  constructor(private readonly url: string, private readonly store: QuoteStore, private readonly makeWs: WsFactory) {}

  connect() {
    this.#closed = false;
    if (this.#timer) { clearTimeout(this.#timer); this.#timer = null; }
    this.#detach();
    const ws = this.makeWs(this.url);
    this.#ws = ws;
    // Every handler ignores events from a socket that is no longer the current one.
    ws.onopen = () => {
      if (this.#ws !== ws) return;
      this.#attempt = 0;
      this.store.setFeed({ connected: true, lastMessageAt: Date.now() });
      const keys = [...this.#refs.keys()];
      if (keys.length) this.#send({ op: 'sub', keys });
    };
    ws.onmessage = (e) => { if (this.#ws === ws) this.#onMessage(String(e.data)); };
    ws.onclose = () => {
      if (this.#ws !== ws) return;
      this.store.setFeed({ connected: false });
      if (!this.#closed) this.#scheduleReconnect();
    };
    ws.onerror = () => { /* onclose follows */ };
  }

  close() {
    this.#closed = true;
    if (this.#timer) { clearTimeout(this.#timer); this.#timer = null; }
    this.#detach();
    this.store.setFeed({ connected: false });
  }

  #detach() {
    const old = this.#ws;
    this.#ws = null;
    if (!old) return;
    old.onopen = null; old.onmessage = null; old.onclose = null; old.onerror = null;
    try { old.close(); } catch { /* already closed */ }
  }

  #scheduleReconnect() {
    const delay = Math.min(30_000, 500 * 2 ** this.#attempt++) * (0.75 + Math.random() * 0.5);
    this.#timer = setTimeout(() => this.connect(), delay);
  }

  #send(m: ClientMsg) { if (this.#ws?.readyState === OPEN) this.#ws.send(JSON.stringify(m)); }

  #onMessage(raw: string) {
    let m: ServerMsg;
    try { m = JSON.parse(raw) as ServerMsg; } catch { return; }
    const now = Date.now();
    if (m.type === 'batch') { this.store.applyQuotes(m.quotes, now); this.store.setFeed({ lastMessageAt: now }); }
    else if (m.type === 'feed') this.store.setFeed({ serverBadge: m.badge, session: m.session, heartbeatAt: m.heartbeatAt, heartbeatAgeMs: m.heartbeatAgeMs, feedReceivedAt: now, lastMessageAt: now });
  }

  /** Ref-counted: returns an unsubscribe function. */
  watch(keys: string[]): () => void {
    const fresh = keys.filter((k) => { const n = this.#refs.get(k) ?? 0; this.#refs.set(k, n + 1); return n === 0; });
    if (fresh.length) this.#send({ op: 'sub', keys: fresh });
    return () => {
      const gone = keys.filter((k) => { const n = (this.#refs.get(k) ?? 1) - 1; if (n <= 0) { this.#refs.delete(k); return true; } this.#refs.set(k, n); return false; });
      if (gone.length) this.#send({ op: 'unsub', keys: gone });
    };
  }
}
