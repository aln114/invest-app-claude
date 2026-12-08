import { Redis } from 'ioredis';
import pg from 'pg';
import { istDate, loadAuth } from '@app/config';
import { createLogger, createMetrics, serveMetrics } from '@app/observability';
import { MockProvider } from '@app/provider';
import { createApi } from './app.js';
import { DevOtpSender, type OtpSender } from './auth/otp-sender.js';
import { PiiCrypto } from './auth/pii.js';

const log = createLogger('api');
process.on('unhandledRejection', (err) => { log.fatal({ event: 'unhandled_rejection', err: err as Error }, 'unhandled rejection'); process.exit(1); });
function otpSender(): OtpSender {
  // Must be chosen explicitly: an unset value never silently falls back to the in-memory sender.
  if (process.env.OTP_SENDER === 'dev') return new DevOtpSender();
  throw new Error(`OTP_SENDER=${process.env.OTP_SENDER ?? '(unset)'}: no OTP sender available (D-011). Set OTP_SENDER=dev for local/CI only.`);
}
const metrics = createMetrics('api');
serveMetrics(metrics, Number.parseInt(process.env.API_METRICS_PORT ?? '9100', 10));
const app = await createApi({
  pg: new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://app:app@localhost:5432/app', max: 10 }),
  redis: new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379'),
  log, metrics,
  auth: loadAuth().at(istDate(new Date())).value,
  otpSender: otpSender(),
  pii: new PiiCrypto(process.env.PII_HMAC_KEY ?? '', process.env.PII_ENC_KEY ?? ''),
  provider: new MockProvider(),
});
await app.listen(Number.parseInt(process.env.API_PORT ?? '3000', 10));
log.info({ event: 'api_started' }, 'api listening');
