// A limpeza usada pelas varreduras de log (F03-A22 e F07) tira o falso positivo e nada além dele.
import { describe, expect, it } from 'vitest';
import { withoutTimings } from '../support/log-timings.ts';

const DIGITS = '400000000000';

describe('varredura de log: o tempo de resposta não conta como cartão', () => {
  it('o caso observado deixa de acusar, com a linha ainda presente', () => {
    const line = '{"reqId":"req-5","res":{"statusCode":422},"responseTime":2.740000000000009,"msg":"request completed"}';
    expect(line).toContain(DIGITS);
    expect(withoutTimings(line)).toBe('{"reqId":"req-5","res":{"statusCode":422},"responseTime":0,"msg":"request completed"}');
  });

  it.each([
    `{"cardNumber":"${DIGITS}0001"}`,
    `{"cardNumber":${DIGITS}0001}`,
    `{"responseTime":${DIGITS}0001,"msg":"x"}`,
    `{"responseTime":"${DIGITS}0001"}`,
    `{"responseTime":1.5,"msg":"cartão ${DIGITS}0001"}`,
    `{"duration":2.${DIGITS}9}`,
    `erro de leitura perto de ${DIGITS}0001x`,
  ])('o cartão continua sendo acusado em: %s', (line) => {
    expect(withoutTimings(line)).toContain(DIGITS);
  });
});
