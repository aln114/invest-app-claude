import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import pg from 'pg';
import { loadAuth } from '@app/config';
import { createLogger, createMetrics } from '@app/observability';
import { createApi } from '../src/app.js';
import { DevOtpSender } from '../src/auth/otp-sender.js';
import { PiiCrypto } from '../src/auth/pii.js';

process.env.JWT_SECRET = randomBytes(32).toString('base64');
const pii = new PiiCrypto(randomBytes(32).toString('base64'), randomBytes(32).toString('base64'));
const sender = new DevOtpSender();
const logs: string[] = [];
const log = createLogger('api-test', new Writable({ write(c, _e, cb) { logs.push(String(c)); cb(); } }));
const auth = loadAuth().at('2026-12-08').value;
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
const redis = new Redis(process.env.TEST_REDIS_URL!);
let app: INestApplication;
let base = '';

// Planted identifiers assembled at runtime (repo must never contain real-looking PII).
const phoneRaw = ['98', '1234', '5678'].join('');
const phone = `+91 ${phoneRaw}`;
const email = ['investor', '@', 'example.test'].join('');

const post = (path: string, body: unknown, token?: string) =>
  fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const code = () => sender.peek({ kind: 'phone', value: `+91${phoneRaw}` })!;

beforeAll(async () => {
  await redis.flushdb();
  app = await createApi({ pg: pool, redis, log, metrics: createMetrics('t'), auth, otpSender: sender, pii });
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  base = base.replace('[::1]', '127.0.0.1');
});
afterAll(async () => { await app.close(); await pool.end(); redis.disconnect(); });

describe('OTP + JWT auth', () => {
  let tokens: { accessToken: string; refreshToken: string };

  it('rejects malformed identifiers', async () => {
    expect((await post('/auth/otp/request', { phone: '12345' })).status).toBe(400);
    expect((await post('/auth/otp/request', { phone: phoneRaw, email })).status).toBe(400);
    expect((await post('/auth/otp/request', { phone: phoneRaw, extra: 1 })).status).toBe(400);
  });

  it('requests an OTP, enforces the resend cooldown', async () => {
    expect((await post('/auth/otp/request', { phone })).status).toBe(202);
    expect(code()).toMatch(/^\d{6}$/);
    const again = await post('/auth/otp/request', { phone });
    expect(again.status).toBe(429);
    expect(await again.json()).toMatchObject({ code: 'otp_cooldown' });
  });

  it('wrong code is rejected; correct code with current consent notice signs in', async () => {
    const wrong = code() === '000000' ? '111111' : '000000';
    expect((await post('/auth/otp/verify', { phone, code: wrong, consentNoticeVersion: auth.consent_notice_version })).status).toBe(401);
    expect((await post('/auth/otp/verify', { phone, code: code(), consentNoticeVersion: 'old' })).status).toBe(400);
    const ok = await post('/auth/otp/verify', { phone, code: code(), consentNoticeVersion: auth.consent_notice_version });
    expect(ok.status).toBe(200);
    tokens = (await ok.json()) as typeof tokens;
    expect(tokens).toMatchObject({ newUser: true, accessExpiresIn: 900 });
    // a code is single-use
    expect((await post('/auth/otp/verify', { phone, code: code(), consentNoticeVersion: auth.consent_notice_version })).status).toBe(401);
  });

  it('/auth/me works with the access token and exposes no PII', async () => {
    const r = await fetch(`${base}/auth/me`, { headers: { authorization: `Bearer ${tokens.accessToken}` } });
    expect(r.status).toBe(200);
    const body = await r.text();
    expect(body).not.toContain(phoneRaw);
    expect(JSON.parse(body)).toMatchObject({ hasPhone: true, hasEmail: false });
    expect((await fetch(`${base}/auth/me`)).status).toBe(401);
    expect((await fetch(`${base}/auth/me`, { headers: { authorization: 'Bearer nope' } })).status).toBe(401);
  });

  it('refresh rotates; reusing an old refresh token revokes the whole family', async () => {
    const r1 = await post('/auth/refresh', { refreshToken: tokens.refreshToken });
    expect(r1.status).toBe(200);
    const t2 = (await r1.json()) as typeof tokens;
    expect(t2.refreshToken).not.toBe(tokens.refreshToken);
    const reuse = await post('/auth/refresh', { refreshToken: tokens.refreshToken });
    expect(reuse.status).toBe(401);
    expect(await reuse.json()).toMatchObject({ code: 'refresh_reused' });
    expect((await post('/auth/refresh', { refreshToken: t2.refreshToken })).status).toBe(401);
    expect((await fetch(`${base}/auth/me`, { headers: { authorization: `Bearer ${t2.accessToken}` } })).status).toBe(401);
  });

  it('locks after too many wrong attempts, even for the right code', async () => {
    await redis.del(...(await redis.keys('otp:cd:*')));
    expect((await post('/auth/otp/request', { email })).status).toBe(202);
    const right = sender.peek({ kind: 'email', value: email })!;
    const wrong = right === '000000' ? '111111' : '000000';
    for (let i = 0; i < auth.otp_max_verify_attempts; i++) {
      expect((await post('/auth/otp/verify', { email, code: wrong, consentNoticeVersion: auth.consent_notice_version })).status).toBe(401);
    }
    expect((await post('/auth/otp/verify', { email, code: right, consentNoticeVersion: auth.consent_notice_version })).status).toBe(429);
  });

  it('logout revokes the session immediately', async () => {
    await redis.del(...(await redis.keys('otp:cd:*')));
    await post('/auth/otp/request', { phone });
    const t = (await (await post('/auth/otp/verify', { phone, code: code(), consentNoticeVersion: auth.consent_notice_version })).json()) as typeof tokens & { newUser: boolean };
    expect(t.newUser).toBe(false);
    expect((await post('/auth/logout', {}, t.accessToken)).status).toBe(204);
    expect((await fetch(`${base}/auth/me`, { headers: { authorization: `Bearer ${t.accessToken}` } })).status).toBe(401);
  });

  it('stores no plain-text PII, records consent, and logs none of it', async () => {
    const dump = await pool.query<{ t: string }>(`SELECT row_to_json(u)::text AS t FROM users u`);
    const all = dump.rows.map((r) => r.t).join('\n');
    expect(all).not.toContain(phoneRaw);
    expect(all).not.toContain(email);
    const u = await pool.query<{ phone_enc: Buffer }>(`SELECT phone_enc FROM users WHERE phone_enc IS NOT NULL`);
    expect(pii.decrypt(u.rows[0]!.phone_enc)).toBe(`+91${phoneRaw}`);
    const consents = await pool.query(`SELECT * FROM consents WHERE purpose='account_and_portfolio' AND granted`);
    expect(consents.rowCount).toBeGreaterThanOrEqual(2);
    const logText = logs.join('');
    expect(logText.length).toBeGreaterThan(0);
    for (const secret of [phoneRaw, email, code(), tokens.accessToken, tokens.refreshToken]) expect(logText).not.toContain(secret);
  });
});
