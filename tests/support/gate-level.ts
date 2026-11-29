/** Nível do gate (ADR 0007): lido só pelo código de teste, de CATRACA_GATE_LEVEL. */
export type GateLevel = 'fast' | 'full';

export function gateLevel(env: Record<string, string | undefined> = process.env): GateLevel {
  return env.CATRACA_GATE_LEVEL === 'fast' ? 'fast' : 'full';
}

/** Rodadas por nível: reduzidas no rápido, cheias no completo. */
export function rounds(counts: { fast: number; full: number }): number {
  return counts[gateLevel()];
}
