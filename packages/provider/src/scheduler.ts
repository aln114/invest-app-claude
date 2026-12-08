/** Time source for replay. RealScheduler for runtime, ManualScheduler for deterministic tests. */
export interface Scheduler {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(h: unknown): void;
}

export const realScheduler: Scheduler = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout),
};

export class ManualScheduler implements Scheduler {
  #now: number;
  #seq = 0;
  #timers = new Map<number, { at: number; fn: () => void }>();
  constructor(start = Date.parse('2026-12-08T03:45:00Z')) { this.#now = start; }
  now() { return this.#now; }
  setTimeout(fn: () => void, ms: number) { const id = ++this.#seq; this.#timers.set(id, { at: this.#now + Math.max(0, ms), fn }); return id; }
  clearTimeout(h: unknown) { this.#timers.delete(h as number); }
  /** Advance virtual time, firing due timers in order. */
  advance(ms: number) {
    const end = this.#now + ms;
    for (;;) {
      let next: [number, { at: number; fn: () => void }] | undefined;
      for (const e of this.#timers) if (e[1].at <= end && (!next || e[1].at < next[1].at || (e[1].at === next[1].at && e[0] < next[0]))) next = e;
      if (!next) break;
      this.#timers.delete(next[0]);
      this.#now = next[1].at;
      next[1].fn();
    }
    this.#now = end;
  }
}
