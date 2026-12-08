/** PII at rest: keyed HMAC for lookup + AES-256-GCM for use (D-016). Keys from env only. */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

export class PiiCrypto {
  readonly #hmacKey: Buffer;
  readonly #encKey: Buffer;
  constructor(hmacKeyB64: string, encKeyB64: string) {
    this.#hmacKey = Buffer.from(hmacKeyB64, 'base64');
    this.#encKey = Buffer.from(encKeyB64, 'base64');
    if (this.#hmacKey.length < 32 || this.#encKey.length !== 32) throw new Error('PII_HMAC_KEY (>=32 bytes) and PII_ENC_KEY (32 bytes) must be base64 keys');
  }
  hmac(v: string): Buffer { return createHmac('sha256', this.#hmacKey).update(v).digest(); }
  encrypt(v: string): Buffer {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.#encKey, iv);
    const body = Buffer.concat([c.update(v, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]);
  }
  decrypt(b: Buffer): string {
    const d = createDecipheriv('aes-256-gcm', this.#encKey, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  }
}

export type Identifier = { kind: 'phone' | 'email'; value: string };

/** Indian mobile -> +91XXXXXXXXXX; email -> lower-case. Throws on anything else. */
export function normalizeIdentifier(input: { phone?: string; email?: string }): Identifier {
  if (input.phone !== undefined && input.email === undefined) {
    const digits = input.phone.replace(/[\s-]/g, '').replace(/^(\+91|0091|0)/, '');
    if (!/^[6-9]\d{9}$/.test(digits)) throw new RangeError('invalid Indian mobile number');
    return { kind: 'phone', value: `+91${digits}` };
  }
  if (input.email !== undefined && input.phone === undefined) {
    const e = input.email.trim().toLowerCase();
    if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) throw new RangeError('invalid email');
    return { kind: 'email', value: e };
  }
  throw new RangeError('give exactly one of phone or email');
}
