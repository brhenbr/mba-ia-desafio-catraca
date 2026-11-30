/** Utilitários de F10. */
import type { Queryable } from '../../src/core/types.ts';

/** `name` → `value` (como está no HTML, com as entidades) dos campos do formulário marcado. */
export function inputValues(page: string, testId: string): Record<string, string> {
  const form = new RegExp(`<form data-testid="${testId}"[\\s\\S]*?</form>`).exec(page)?.[0];
  if (!form) throw new Error(`formulário "${testId}" ausente`);
  return Object.fromEntries(
    [...form.matchAll(/<input [^>]*name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]),
  ) as Record<string, string>;
}

/**
 * Barreira: espera o banco mostrar `waiters` sessões deste banco paradas em trava. A ordem vem da
 * condição observada; o intervalo é só o da sondagem. Falha se uma operação terminar antes.
 */
export async function waitForLockWaiters(db: Queryable, waiters: number, operations: Promise<unknown>[]) {
  let settled = 0;
  for (const op of operations) void op.then(() => settled++, () => settled++);
  const start = performance.now();
  for (;;) {
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*) AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if (Number(rows[0]?.n) >= waiters) return;
    if (settled > 0) throw new Error('uma operação terminou sem esperar a trava');
    if (performance.now() - start > 4_000) throw new Error(`não vi ${waiters} sessão(ões) paradas em trava`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
