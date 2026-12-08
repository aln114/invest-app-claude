import 'reflect-metadata';
import { Module, type DynamicModule, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Redis } from 'ioredis';
import type { Pool } from 'pg';
import type { AuthConfig } from '@app/config';
import type { Logger, Metrics } from '@app/observability';
import type { MarketDataProvider } from '@app/provider';
import { AuthController } from './auth/auth.controller.js';
import { AuthGuard } from './auth/auth.guard.js';
import type { OtpSender } from './auth/otp-sender.js';
import { OtpService } from './auth/otp.service.js';
import type { PiiCrypto } from './auth/pii.js';
import { TokenService } from './auth/token.service.js';
import { UsersService } from './auth/users.service.js';
import { AUTH_CFG, CLOCK, LOG, METRICS, OTP_SENDER, PG, PII, PROVIDER, REDIS, type Clock } from './infra/tokens.js';
import { extraControllers, extraProviders } from './modules.js';

export interface ApiDeps {
  pg: Pool; redis: Redis; log: Logger; metrics: Metrics; auth: AuthConfig; otpSender: OtpSender; pii: PiiCrypto;
  provider?: MarketDataProvider;
  clock?: Clock;
}

@Module({})
class ApiModule {
  static with(d: ApiDeps): DynamicModule {
    return {
      module: ApiModule,
      controllers: [AuthController, ...extraControllers],
      providers: [
        { provide: PG, useValue: d.pg }, { provide: REDIS, useValue: d.redis }, { provide: LOG, useValue: d.log },
        { provide: METRICS, useValue: d.metrics }, { provide: AUTH_CFG, useValue: d.auth }, { provide: OTP_SENDER, useValue: d.otpSender },
        { provide: PII, useValue: d.pii }, { provide: PROVIDER, useValue: d.provider ?? null }, { provide: CLOCK, useValue: d.clock ?? { now: () => new Date() } },
        OtpService, TokenService, UsersService, AuthGuard, ...extraProviders,
      ],
    };
  }
}

export async function createApi(d: ApiDeps): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(ApiModule.with(d), { logger: false });
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  // Native apps need no CORS. Browser origins (Expo web/dev) must be listed in CORS_ORIGINS; none by default.
  const origins = (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (origins.length) app.enableCors({ origin: origins, credentials: false });
  return app;
}
