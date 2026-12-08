import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { AuthConfig } from '@app/config';
import type { Logger } from '@app/observability';
import { AUTH_CFG, LOG, OTP_SENDER, PII, REDIS } from '../infra/tokens.js';
import { TooMany } from './errors.js';
import type { OtpSender } from './otp-sender.js';
import type { Identifier, PiiCrypto } from './pii.js';

/** OTPs live only in Redis, as keyed HMACs, with TTL, attempt limit, resend cooldown and quotas. */
@Injectable()
export class OtpService {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(AUTH_CFG) private readonly cfg: AuthConfig,
    @Inject(OTP_SENDER) private readonly sender: OtpSender,
    @Inject(PII) private readonly pii: PiiCrypto,
    @Inject(LOG) private readonly log: Logger,
  ) {}

  #ref(id: Identifier) { return this.pii.hmac(`${id.kind}:${id.value}`).toString('hex').slice(0, 32); }
  #codeMac(ref: string, code: string) { return createHmac('sha256', this.pii.hmac('otp-key')).update(`${ref}:${code}`).digest('hex'); }

  async request(id: Identifier, ip: string): Promise<void> {
    const ref = this.#ref(id);
    const ipRef = this.pii.hmac(`ip:${ip}`).toString('hex').slice(0, 32);
    const cd = await this.redis.ttl(`otp:cd:${ref}`);
    if (cd > 0) throw new TooMany('otp_cooldown', cd);
    const [[, perId], [, perIp]] = (await this.redis.multi()
      .incr(`otp:q:${ref}`).incr(`otp:qip:${ipRef}`).exec()) as [[null, number], [null, number]];
    await this.redis.multi().expire(`otp:q:${ref}`, 3600, 'NX').expire(`otp:qip:${ipRef}`, 3600, 'NX').exec();
    if (perId > this.cfg.otp_max_requests_per_hour || perIp > this.cfg.otp_max_requests_per_ip_per_hour) throw new TooMany('otp_quota');
    const code = String(randomInt(0, 10 ** this.cfg.otp_digits)).padStart(this.cfg.otp_digits, '0');
    await this.redis.multi()
      .set(`otp:c:${ref}`, this.#codeMac(ref, code), 'EX', this.cfg.otp_ttl_seconds)
      .del(`otp:a:${ref}`)
      .set(`otp:cd:${ref}`, '1', 'EX', this.cfg.otp_resend_cooldown_seconds)
      .exec();
    await this.sender.send(id, code);
    this.log.info({ event: 'otp_requested', user_ref: ref.slice(0, 8) }, 'otp requested');
  }

  /** True once per issued code; burns the code on success or after the attempt limit. */
  async verify(id: Identifier, code: string): Promise<boolean> {
    const ref = this.#ref(id);
    const attempts = await this.redis.incr(`otp:a:${ref}`);
    await this.redis.expire(`otp:a:${ref}`, this.cfg.otp_ttl_seconds, 'NX');
    if (attempts > this.cfg.otp_max_verify_attempts) {
      await this.redis.del(`otp:c:${ref}`);
      this.log.warn({ event: 'otp_locked', user_ref: ref.slice(0, 8) }, 'otp attempts exceeded');
      throw new TooMany('otp_attempts');
    }
    const stored = await this.redis.get(`otp:c:${ref}`);
    if (!stored || !/^\d+$/.test(code)) return false;
    const a = Buffer.from(stored, 'hex');
    const b = Buffer.from(this.#codeMac(ref, code), 'hex');
    const ok = a.length === b.length && timingSafeEqual(a, b);
    if (ok) await this.redis.del(`otp:c:${ref}`, `otp:a:${ref}`);
    return ok;
  }
}
