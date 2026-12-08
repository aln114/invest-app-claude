import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { SignJWT, jwtVerify } from 'jose';
import type { Pool, PoolClient } from 'pg';
import type { AuthConfig } from '@app/config';
import type { Logger } from '@app/observability';
import { AUTH_CFG, LOG, PG } from '../infra/tokens.js';
import { Unauthorized } from './errors.js';

export interface TokenPair { accessToken: string; refreshToken: string; accessExpiresIn: number }
const sha = (s: string) => createHash('sha256').update(s).digest();

/** HS256 access JWT + opaque rotating refresh token with reuse detection (family revoke). */
@Injectable()
export class TokenService {
  readonly #key: Uint8Array;
  constructor(
    @Inject(PG) private readonly db: Pool,
    @Inject(AUTH_CFG) private readonly cfg: AuthConfig,
    @Inject(LOG) private readonly log: Logger,
  ) {
    const secret = process.env.JWT_SECRET ?? '';
    if (Buffer.from(secret, 'base64').length < 32) throw new Error('JWT_SECRET must be >= 32 random bytes (base64)');
    this.#key = Buffer.from(secret, 'base64');
  }

  async issue(userId: string, familyId: string = randomUUID(), q: Pick<Pool, 'query'> | PoolClient = this.db): Promise<TokenPair> {
    const refreshToken = randomBytes(32).toString('base64url');
    const { rows } = await q.query<{ id: string }>(
      `INSERT INTO refresh_sessions(user_id, family_id, token_hash, expires_at) VALUES ($1, $2, $3, now() + make_interval(days => $4)) RETURNING id`,
      [userId, familyId, sha(refreshToken), this.cfg.refresh_token_ttl_days],
    );
    const accessToken = await new SignJWT({ sid: familyId })
      .setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setJti(rows[0]!.id)
      .setIssuedAt().setExpirationTime(`${this.cfg.access_token_ttl_seconds}s`).sign(this.#key);
    return { accessToken, refreshToken, accessExpiresIn: this.cfg.access_token_ttl_seconds };
  }

  async rotate(refreshToken: string): Promise<TokenPair> {
    const c = await this.db.connect();
    try {
      await c.query('BEGIN');
      const { rows } = await c.query<{ id: string; user_id: string; family_id: string; rotated_at: Date | null; revoked_at: Date | null; expired: boolean }>(
        `SELECT id, user_id, family_id, rotated_at, revoked_at, expires_at < now() AS expired FROM refresh_sessions WHERE token_hash = $1 FOR UPDATE`, [sha(refreshToken)]);
      const s = rows[0];
      if (!s) { await c.query('ROLLBACK'); throw new Unauthorized('refresh_invalid'); }
      if (s.rotated_at || s.revoked_at) {
        // Reuse of a rotated/revoked token: assume theft, kill the whole family.
        await c.query(`UPDATE refresh_sessions SET revoked_at = now(), revoke_reason = 'reuse_detected' WHERE family_id = $1 AND revoked_at IS NULL`, [s.family_id]);
        await c.query('COMMIT');
        this.log.warn({ event: 'refresh_reuse_detected', session_ref: s.family_id.slice(0, 8) }, 'refresh token reuse; family revoked');
        throw new Unauthorized('refresh_reused');
      }
      if (s.expired) { await c.query('ROLLBACK'); throw new Unauthorized('refresh_expired'); }
      await c.query('UPDATE refresh_sessions SET rotated_at = now() WHERE id = $1', [s.id]);
      const pair = await this.issue(s.user_id, s.family_id, c); // same transaction: no half-rotation
      await c.query('COMMIT');
      return pair;
    } catch (e) {
      await c.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      c.release();
    }
  }

  async revokeFamily(familyId: string, reason: string): Promise<void> {
    await this.db.query(`UPDATE refresh_sessions SET revoked_at = now(), revoke_reason = $2 WHERE family_id = $1 AND revoked_at IS NULL`, [familyId, reason]);
  }

  /** Verifies the JWT and that its session family is still alive (logout/reuse revoke takes effect at once). */
  async verifyAccess(token: string): Promise<{ userId: string; familyId: string }> {
    try {
      const { payload } = await jwtVerify(token, this.#key, { algorithms: ['HS256'] });
      const familyId = String(payload.sid);
      const { rows } = await this.db.query(`SELECT 1 FROM refresh_sessions WHERE family_id = $1 AND revoked_at IS NULL LIMIT 1`, [familyId]);
      if (!rows.length) throw new Unauthorized('session_revoked');
      return { userId: String(payload.sub), familyId };
    } catch (e) {
      if (e instanceof Unauthorized) throw e;
      throw new Unauthorized('access_invalid');
    }
  }
}
