export const PG = Symbol('PG');
export const REDIS = Symbol('REDIS');
export const LOG = Symbol('LOG');
export const METRICS = Symbol('METRICS');
export const AUTH_CFG = Symbol('AUTH_CFG');
export const OTP_SENDER = Symbol('OTP_SENDER');
export const PII = Symbol('PII');
export const PROVIDER = Symbol('PROVIDER');
export const CLOCK = Symbol('CLOCK');
export interface Clock { now(): Date }
