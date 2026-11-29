import type { LoggerOptions } from 'pino';

/** Campos que nunca podem aparecer em log (ADR 0006, F03-A22). */
export const REDACTED_FIELDS = ['cardNumber', 'buyerEmail'] as const;

const paths = REDACTED_FIELDS.flatMap((f) => [
  f,
  `*.${f}`,
  `*.*.${f}`,
  `req.body.${f}`,
  `body.${f}`,
]);

export function loggerOptions(level: string): LoggerOptions {
  return {
    level,
    redact: { paths, censor: '[Redacted]' },
  };
}
