import { Controller, Get, Header, Inject } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { feedBadge, istDate, loadApp, loadMarketCalendar } from '@app/config';
import type { Metrics } from '@app/observability';
import { RK } from '@app/provider';
import { METRICS, REDIS } from '../infra/tokens.js';

@Controller()
export class HealthController {
  constructor(@Inject(REDIS) private readonly redis: Redis, @Inject(METRICS) private readonly metrics: Metrics) {}

  @Get('health/live')
  live() { return { status: 'ok' }; }

  /** Drives the Live/Delayed/Closed badge (D-003, D-019). */
  @Get('health/feed')
  async feed() {
    const now = new Date();
    const day = istDate(now);
    const st = await this.redis.hgetall(RK.feedState);
    const cal = loadMarketCalendar().at(day);
    const app = loadApp().at(day);
    const f = feedBadge({ marketClock: st.marketClock ? new Date(st.marketClock) : now, heartbeatAt: st.heartbeatAt ? new Date(st.heartbeatAt) : null, now }, cal.value, app.value.stale_after_seconds);
    return {
      badge: f.badge, session: f.session, heartbeatAt: st.heartbeatAt ?? null, heartbeatAgeSec: f.heartbeatAgeSec,
      upstreamStatus: st.status ?? 'unknown', provider: st.provider ?? 'unknown', asOf: now.toISOString(),
      staleAfterSec: app.value.stale_after_seconds, config: [cal.stamp, app.stamp],
    };
  }

  @Get('metrics')
  @Header('content-type', 'text/plain; version=0.0.4')
  metricsText() { return this.metrics.registry.metrics(); }
}
