/**
 * Validade das medições de prazo (ADR 0013 item 6): na janela medida, o avanço do relógio de parede
 * é comparado com o monotônico. Desvio acima de 5 s invalida a medição, que é repetida até 3 vezes.
 */
export const MAX_CLOCK_DEVIATION_MS = 5_000;
export const MAX_ATTEMPTS = 3;

export class UnstableClockError extends Error {}

export function startClockWindow() {
  const wall = Date.now();
  const mono = performance.now();
  return {
    /** Tempo decorrido pelo relógio monotônico. */
    elapsed: () => performance.now() - mono,
    deviation: () => Date.now() - wall - (performance.now() - mono),
  };
}

/**
 * Roda a medição. Uma falha ou um resultado numa janela com o relógio desviado não vale: repete.
 * Com o relógio estável, a falha é do produto e propaga. Nunca passa em silêncio.
 */
export async function measureWithStableClock<T>(label: string, measure: () => Promise<T>): Promise<T> {
  let lastDeviation = 0;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const window = startClockWindow();
    let failure: unknown;
    let value: T | undefined;
    try {
      value = await measure();
    } catch (err) {
      failure = err ?? new Error('falha sem valor');
    }
    lastDeviation = window.deviation();
    if (Math.abs(lastDeviation) <= MAX_CLOCK_DEVIATION_MS) {
      console.log(`${label}: medição válida (tentativa ${attempt}, desvio ${Math.round(lastDeviation)} ms)`);
      if (failure !== undefined) throw failure;
      return value as T;
    }
    console.log(`${label}: medição descartada (tentativa ${attempt}, desvio ${Math.round(lastDeviation)} ms)`);
  }
  throw new UnstableClockError(`${label}: relógio do host instável (último desvio ${Math.round(lastDeviation)} ms)`);
}

/** Prazos de sessão do produto (ADR 0002), por SQLSTATE. */
const SESSION_TIMEOUT_MS: Record<string, number> = { '57014': 10_000, '55P03': 5_000 };

/**
 * Estouro de prazo **impossível**: o servidor cancelou por `statement_timeout` ou `lock_timeout`,
 * mas pelo relógio monotônico nem 80% do prazo passou. Só um salto do relógio de parede explica
 * (ADR 0013). Um estouro de verdade nunca é classificado aqui.
 */
export function isSpuriousTimeout(err: unknown, elapsedMs: number): boolean {
  const limit = SESSION_TIMEOUT_MS[(err as { code?: string } | null)?.code ?? ''];
  return limit !== undefined && elapsedMs < limit * 0.8;
}

/** Repete (como o usuário faria) só o estouro impossível; o aborto foi confirmado pelo servidor. */
export async function retrySpuriousTimeout<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const start = performance.now();
    try {
      return await operation();
    } catch (err) {
      const elapsed = performance.now() - start;
      if (attempt >= MAX_ATTEMPTS || !isSpuriousTimeout(err, elapsed)) throw err;
      console.log(
        `salto de relógio: ${(err as { code: string }).code} após ${Math.round(elapsed)} ms em ` +
          `${new Date().toISOString()}; operação repetida`,
      );
    }
  }
}
