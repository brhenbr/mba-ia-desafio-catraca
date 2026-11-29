/**
 * Dispara `n` chamadas ao mesmo tempo, com barreira: todas começam a executar `fn` só depois
 * de todas terem sido iniciadas (ADR 0005 item 6). Nunca use `sleep` para provocar coincidência.
 */
export async function burst<T>(
  n: number,
  fn: (index: number) => Promise<T>,
): Promise<PromiseSettledResult<T>[]> {
  let release!: () => void;
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tasks = Array.from({ length: n }, (_, i) =>
    (async () => {
      await barrier;
      return fn(i);
    })(),
  );
  release();
  return Promise.allSettled(tasks);
}

export function fulfilled<T>(results: PromiseSettledResult<T>[]): T[] {
  return results.filter((r): r is PromiseFulfilledResult<T> => r.status === 'fulfilled').map((r) => r.value);
}

export function rejected(results: PromiseSettledResult<unknown>[]): unknown[] {
  return results.filter((r): r is PromiseRejectedResult => r.status === 'rejected').map((r) => r.reason);
}
