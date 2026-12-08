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
    const term = q.trim().toUpperCase();
    const like = `%${term.replace(/[%_\\]/g, '\\$&')}%`;
    // Exact/prefix symbol matches first, then substring, then trigram (typo-tolerant) similarity.
    const { rows } = await this.db.query(
      `SELECT key, symbol, name, exchange, segment, lot_size AS "lotSize", tick_size::text AS "tickSize", sector, source, as_of AS "asOf"
         FROM instruments
        WHERE active AND ($2 = '' OR upper(symbol) LIKE $1 OR upper(name) LIKE $1
              OR similarity(upper(symbol), $2) > 0.3 OR word_similarity($2, upper(name)) > 0.4)
        ORDER BY (upper(symbol) = $2) DESC, (upper(symbol) LIKE $2 || '%') DESC, (upper(symbol) LIKE $1 OR upper(name) LIKE $1) DESC,
                 greatest(similarity(upper(symbol), $2), word_similarity($2, upper(name))) DESC, symbol, (exchange = 'NSE') DESC
        LIMIT $3`,
      [like, term, limit],
    );
    return { items: rows };
  }
}
