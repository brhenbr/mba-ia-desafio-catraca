import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../../core/config.ts';
import { delayRangeFor, outcomeFor, pickDelayMs, type RandomInt } from './delays.ts';

const CASES = [
  { last4: '0001', outcome: 'approved', min: 2_000, max: 4_000 },
  { last4: '0002', outcome: 'declined', min: 2_000, max: 4_000 },
  { last4: '0003', outcome: 'approved', min: 32_000, max: 38_000 },
  { last4: '0004', outcome: 'declined', min: 32_000, max: 38_000 },
  { last4: '0000', outcome: 'declined', min: 2_000, max: 4_000 },
  { last4: '0005', outcome: 'declined', min: 2_000, max: 4_000 },
  { last4: '9999', outcome: 'declined', min: 2_000, max: 4_000 },
] as const;

describe('F04 sorteador: resultado e faixa pelo final do cartão (A01 a A05)', () => {
  it.each(CASES)('final $last4: $outcome', ({ last4, outcome, min, max }) => {
    expect(outcomeFor(last4)).toBe(outcome);
    expect(delayRangeFor(last4)).toEqual({ minMs: min, maxMs: max });
  });

  it.each(CASES)('final $last4: 1000 sorteios inteiros dentro da faixa e espalhados', ({ last4, min, max }) => {
    const draws = Array.from({ length: 1000 }, () => pickDelayMs(last4, {}));
    for (const ms of draws) {
      expect(Number.isInteger(ms)).toBe(true);
      expect(ms).toBeGreaterThanOrEqual(min);
      expect(ms).toBeLessThanOrEqual(max);
    }
    // Não é um valor constante: os sorteios cobrem os dois extremos da faixa.
    const quarter = (max - min) / 4;
    expect(Math.min(...draws)).toBeLessThan(min + quarter);
    expect(Math.max(...draws)).toBeGreaterThan(max - quarter);
  });

  it.each(CASES)('final $last4: os extremos do gerador respeitam a folga e o teto', ({ last4, min, max }) => {
    const lowest: RandomInt = (lo) => lo;
    const highest: RandomInt = (_lo, hi) => hi;
    expect(pickDelayMs(last4, {}, lowest)).toBe(min + 250);
    expect(pickDelayMs(last4, {}, highest)).toBe(max);
  });
});

describe('F04-A06 sorteador: atraso fixado', () => {
  it('o final exato prevalece sobre DEFAULT, que cobre os demais', () => {
    const fixed = { '0001': 100, DEFAULT: 300 };
    expect(pickDelayMs('0001', fixed)).toBe(100);
    expect(pickDelayMs('0003', fixed)).toBe(300);
    expect(pickDelayMs('9999', fixed)).toBe(300);
  });

  it('final sem valor fixado e sem DEFAULT continua na faixa real', () => {
    const ms = pickDelayMs('0003', { '0001': 100 });
    expect(ms).toBeGreaterThanOrEqual(32_000);
    expect(ms).toBeLessThanOrEqual(38_000);
  });

  it('atraso zero é um valor fixado válido', () => {
    expect(pickDelayMs('0002', { '0002': 0 })).toBe(0);
  });

  const env = {
    GATEWAY_DELAY_MS_0001: '100',
    GATEWAY_DELAY_MS_0003: '100',
    GATEWAY_DELAY_MS_DEFAULT: '100',
  };

  it.each([{}, { CATRACA_PROFILE: 'default' }])(
    'modo padrão ignora a configuração de teste (%o)',
    (profile) => {
      const config = loadConfig({ ...env, ...profile });
      for (const { last4, min, max } of CASES) {
        const ms = pickDelayMs(last4, config.gatewayDelaysMs);
        expect(ms, last4).toBeGreaterThanOrEqual(min);
        expect(ms, last4).toBeLessThanOrEqual(max);
      }
    },
  );

  it('perfil de teste aplica a mesma configuração', () => {
    const config = loadConfig({ ...env, CATRACA_PROFILE: 'test' });
    expect(pickDelayMs('0001', config.gatewayDelaysMs)).toBe(100);
    expect(pickDelayMs('9999', config.gatewayDelaysMs)).toBe(100);
  });
});
