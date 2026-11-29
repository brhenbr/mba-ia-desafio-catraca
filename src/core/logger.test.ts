import { Writable } from 'node:stream';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { loggerOptions } from './logger.ts';

function capture() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      lines.push(String(chunk));
      cb();
    },
  });
  return { lines, log: pino(loggerOptions('info'), stream) };
}

describe('redator do logger', () => {
  it('nunca grava cardNumber nem buyerEmail', () => {
    const { lines, log } = capture();
    log.info({ cardNumber: '4111111111110001', buyerEmail: 'a@b.com', ok: 1 }, 'x');
    log.info({ req: { body: { cardNumber: '4111111111110001', buyerEmail: 'a@b.com' } } }, 'y');
    log.info({ body: { cardNumber: '4111111111110001' } }, 'z');
    log.info({ purchase: { input: { cardNumber: '4111111111110001' } } }, 'w');
    const out = lines.join('');
    expect(out).not.toContain('4111111111110001');
    expect(out).not.toContain('a@b.com');
    expect(out).toContain('[Redacted]');
    expect(out).toContain('"ok":1');
  });
});
