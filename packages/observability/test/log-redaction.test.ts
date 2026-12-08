import { describe, expect, it } from 'vitest';
import { Writable } from 'node:stream';
import { createLogger } from '../src/index.js';

function capture() {
  const lines: string[] = [];
  const dest = new Writable({ write(chunk, _e, cb) { lines.push(String(chunk)); cb(); } });
  return { lines, dest };
}

// Planted PII/secrets, assembled at runtime so the repo itself never contains them.
const phone = ['98', '7654', '3210'].join('');
const email = ['ravi.kumar', '@', 'gmail.com'].join('');
const pan = ['ABCPE', '1234', 'F'].join('');
const jwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'c2lnbmF0dXJlc2lnbmF0dXJl'].join('.');
const otp = ['48', '2913'].join('');

describe('log redaction (planted violations)', () => {
  it('drops non-allowlisted fields and scrubs PII/secrets from allowed ones', () => {
    const { lines, dest } = capture();
    const log = createLogger('test', dest);
    log.info(
      { phone, email, pan, token: jwt, otp, authorization: `Bearer ${jwt}`, event: `otp ${otp} sent to ${phone} / ${email}`, err: new Error(`bad token ${jwt} for ${pan}`), user_ref: 'u_1' },
      `login for ${email} with otp ${otp}, phone +91 ${phone}`,
    );
    const out = lines.join('');
    for (const secret of [phone, email, pan, jwt, otp]) expect(out).not.toContain(secret);
    const rec = JSON.parse(out) as Record<string, unknown>;
    expect(rec).toMatchObject({ svc: 'test', level: 'info', user_ref: 'u_1' });
    expect(Object.keys(rec)).not.toContain('phone');
    expect(Object.keys(rec)).not.toContain('token');
    expect(String(rec.msg)).toContain('[email]');
  });

  it('scrubs nested objects inside allowlisted fields', () => {
    const { lines, dest } = capture();
    createLogger('test', dest).warn({ err: { message: `x ${email}`, apiKey: 'k', nested: { phone } } }, 'nested');
    const out = lines.join('');
    expect(out).not.toContain(email);
    expect(out).not.toContain(phone);
    expect(out).not.toContain('apiKey');
  });

  it('masks OTPs in free text and unlabelled opaque tokens', () => {
    const { lines, dest } = capture();
    const refresh = ['Zq3', 'xY9-kL2_mN8pQ4rS6tU1vW7aB5cD0eF'].join('');
    createLogger('test', dest).info({ event: `code=${otp}` }, `Your OTP is ${otp}; pin: 4829 13; refreshed ${refresh}`);
    const out = lines.join('');
    expect(out).not.toContain(otp);
    expect(out).not.toContain('4829 13');
    expect(out).not.toContain(refresh);
  });

  it('does not mangle prices, volumes or timestamps', () => {
    const { lines, dest } = capture();
    createLogger('test', dest).info({ symbol: 'RELIANCE', count: 9876543, lag_ms: 412 }, 'ltp 1720.50 vol 6123456789.5 at 1765187400000');
    const rec = JSON.parse(lines.join('')) as Record<string, unknown>;
    expect(rec.msg).toBe('ltp 1720.50 vol 6123456789.5 at 1765187400000');
    expect(rec.count).toBe(9876543);
  });
});
