import { Redis } from 'ioredis';
import pg from 'pg';
import { istDate, loadAuth } from '@app/config';
import { createLogger, createMetrics } from '@app/observability';
import { MockProvider } from '@app/provider';
import { createApi } from './app.js';
import { DevOtpSender, type OtpSender } from './auth/otp-sender.js';
import { PiiCrypto } from './auth/pii.js';

const log = createLogger('api');
function otpSender(): OtpSender {
  if ((process.env.OTP_SENDER ?? 'dev') === 'dev') return new DevOtpSender();
  throw new Error('No production OTP sender configured (D-011): escalate to a human');
}
const app = await createApi({
  pg: new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://app:app@localhost:5432/app', max: 10 }),
  redis: new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379'),
  log, metrics: createMetrics('api'),
  auth: loadAuth().at(istDate(new Date())).value,
  otpSender: otpSender(),
  pii: new PiiCrypto(process.env.PII_HMAC_KEY ?? '', process.env.PII_ENC_KEY ?? ''),
  provider: new MockProvider(),
});
await app.listen(Number.parseInt(process.env.API_PORT ?? '3000', 10));
log.info({ event: 'api_started' }, 'api listening');
