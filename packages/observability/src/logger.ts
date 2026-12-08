import pino, { type DestinationStream, type Logger } from 'pino';
import { sanitize, scrubString } from './redact.js';

/** JSON logger: field allowlist (config/log-allowlist.yaml) + value scrubbing for PII/secrets. */
export function createLogger(svc: string, dest?: DestinationStream): Logger {
  const opts: pino.LoggerOptions = {
    base: { svc },
    timestamp: pino.stdTimeFunctions.isoTime,
    messageKey: 'msg',
    formatters: {
      level: (label) => ({ level: label }),
      log: (obj) => sanitize(obj),
    },
    hooks: {
      logMethod(args, method) {
        const scrubbed = args.map((a) => (typeof a === 'string' ? scrubString(a) : a)) as Parameters<typeof method>;
        method.apply(this, scrubbed);
      },
    },
  };
  return dest ? pino(opts, dest) : pino(opts);
}
export type { Logger };
