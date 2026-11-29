/**
 * Amostrador do invariante: roda `read` a cada `intervalMs` (padrão 100 ms) durante a rajada e
 * guarda cada leitura, para provar que o invariante vale o tempo todo e não só no final.
 */
export function startSampler<T>(read: () => Promise<T>, intervalMs = 100) {
  const samples: T[] = [];
  const errors: unknown[] = [];
  let stopped = false;
  let current: Promise<void> = Promise.resolve();

  const loop = (async () => {
    while (!stopped) {
      current = read().then(
        (v) => void samples.push(v),
        (e) => void errors.push(e),
      );
      await current;
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  })();

  return {
    async stop(): Promise<{ samples: T[]; errors: unknown[] }> {
      stopped = true;
      await loop;
      return { samples, errors };
    },
  };
}
