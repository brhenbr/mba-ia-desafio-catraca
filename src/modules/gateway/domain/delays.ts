import { randomInt } from 'node:crypto';

export type Outcome = 'approved' | 'declined';

export interface DelayRange {
  minMs: number;
  maxMs: number;
}

const FAST: DelayRange = { minMs: 2_000, maxMs: 4_000 };
const SLOW: DelayRange = { minMs: 32_000, maxMs: 38_000 };

/**
 * `due_at` é calculado antes do commit e da resposta HTTP: sem esta folga, a espera percebida
 * pelo cliente poderia cair alguns milissegundos abaixo do mínimo da faixa.
 */
export const MIN_DELAY_GUARD_MS = 50;

const APPROVED = new Set(['0001', '0003']);
const SLOW_FINALS = new Set(['0003', '0004']);

export function outcomeFor(last4: string): Outcome {
  return APPROVED.has(last4) ? 'approved' : 'declined';
}

export function delayRangeFor(last4: string): DelayRange {
  return SLOW_FINALS.has(last4) ? SLOW : FAST;
}

/** Inteiro uniforme em `[min, max]`. */
export type RandomInt = (min: number, max: number) => number;

const cryptoRandom: RandomInt = (min, max) => randomInt(min, max + 1);

/**
 * Atraso em ms. `fixedDelaysMs` vem de `config.gatewayDelaysMs`, vazio fora do perfil de teste.
 * Precedência: final exato, depois `DEFAULT`, depois sorteio na faixa do final.
 */
export function pickDelayMs(
  last4: string,
  fixedDelaysMs: Readonly<Record<string, number>>,
  random: RandomInt = cryptoRandom,
): number {
  const fixed = fixedDelaysMs[last4] ?? fixedDelaysMs.DEFAULT;
  if (fixed !== undefined) return fixed;
  const { minMs, maxMs } = delayRangeFor(last4);
  return random(minMs + MIN_DELAY_GUARD_MS, maxMs);
}
