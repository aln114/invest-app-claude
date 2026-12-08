// Feature controllers/providers registered with the API module.
import type { Provider, Type } from '@nestjs/common';
import { HealthController } from './health/health.controller.js';
import { InstrumentsController } from './instruments/instruments.controller.js';
import { MarketController } from './market/market.controller.js';
export const extraControllers: Type[] = [HealthController, InstrumentsController, MarketController];
export const extraProviders: Provider[] = [];
