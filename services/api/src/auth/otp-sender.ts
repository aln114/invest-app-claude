import type { Identifier } from './pii.js';

/** Delivery port. Real SMS/email provider pending (D-011). */
export interface OtpSender {
  send(to: Identifier, code: string): Promise<void>;
}

/**
 * Dev/CI sender: keeps the latest code per identifier in memory and NEVER logs it.
 * Refuses to exist in production.
 */
export class DevOtpSender implements OtpSender {
  readonly #outbox = new Map<string, string>();
  constructor() {
    if (process.env.NODE_ENV === 'production') throw new Error('DevOtpSender is not allowed in production; configure a real OTP provider (D-011)');
  }
  send(to: Identifier, code: string): Promise<void> { this.#outbox.set(`${to.kind}:${to.value}`, code); return Promise.resolve(); }
  /** Test/dev hook. */
  peek(to: Identifier): string | undefined { return this.#outbox.get(`${to.kind}:${to.value}`); }
}
