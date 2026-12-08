import { Controller, Get, Inject, Query } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG } from '../infra/tokens.js';
import { BadInput } from '../auth/errors.js';

/** Instrument lookup (prefix/contains). Fuzzy ranking arrives in M1 (T1.6). */
@Controller('instruments')
export class InstrumentsController {
  constructor(@Inject(PG) private readonly db: Pool) {}

  @Get()
  async list(@Query('q') q: unknown = '', @Query('limit') limitRaw: unknown = '20') {
    if (typeof q !== 'string' || typeof limitRaw !== 'string') throw new BadInput('invalid_query');
    const limit = Number.parseInt(limitRaw, 10);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || q.length > 40) throw new BadInput('invalid_query');
    const like = `%${q.replace(/[%_\\]/g, '\\$&').toUpperCase()}%`;
    const { rows } = await this.db.query(
      `SELECT key, symbol, name, exchange, segment, lot_size AS "lotSize", tick_size::text AS "tickSize", sector, source, as_of AS "asOf"
         FROM instruments WHERE active AND (upper(symbol) LIKE $1 OR upper(name) LIKE $1)
        ORDER BY (upper(symbol) = upper($2)) DESC, (upper(symbol) LIKE upper($2) || '%') DESC, symbol, (exchange = 'NSE') DESC LIMIT $3`,
      [like, q, limit],
    );
    return { items: rows };
  }
}
