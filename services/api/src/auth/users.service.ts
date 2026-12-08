import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG, PII } from '../infra/tokens.js';
import type { Identifier, PiiCrypto } from './pii.js';

@Injectable()
export class UsersService {
  constructor(@Inject(PG) private readonly db: Pool, @Inject(PII) private readonly pii: PiiCrypto) {}

  /** Find or create by identifier; records the consent given at sign-in (DPDP). */
  async upsertWithConsent(id: Identifier, noticeVersion: string): Promise<{ id: string; created: boolean }> {
    const col = id.kind === 'phone' ? 'phone' : 'email';
    const mac = this.pii.hmac(`${id.kind}:${id.value}`);
    const c = await this.db.connect();
    try {
      await c.query('BEGIN');
      const found = await c.query<{ id: string }>(`SELECT id FROM users WHERE ${col}_hmac = $1 AND deleted_at IS NULL`, [mac]);
      let userId = found.rows[0]?.id;
      const created = !userId;
      if (!userId) {
        const ins = await c.query<{ id: string }>(`INSERT INTO users(${col}_hmac, ${col}_enc) VALUES ($1, $2) RETURNING id`, [mac, this.pii.encrypt(id.value)]);
        userId = ins.rows[0]!.id;
      }
      await c.query(`INSERT INTO consents(user_id, purpose, notice_version, granted) VALUES ($1, 'account_and_portfolio', $2, true)`, [userId, noticeVersion]);
      await c.query('COMMIT');
      return { id: userId, created };
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
  }

  async profile(userId: string): Promise<{ id: string; locale: string; hasPhone: boolean; hasEmail: boolean }> {
    const { rows } = await this.db.query<{ id: string; locale: string; p: boolean; e: boolean }>(
      `SELECT id, locale, phone_hmac IS NOT NULL AS p, email_hmac IS NOT NULL AS e FROM users WHERE id = $1 AND deleted_at IS NULL`, [userId]);
    const r = rows[0];
    if (!r) throw new Error('user not found');
    return { id: r.id, locale: r.locale, hasPhone: r.p, hasEmail: r.e };
  }
}
