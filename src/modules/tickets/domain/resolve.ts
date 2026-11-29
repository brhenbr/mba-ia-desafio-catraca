// Laço de resolução (ADR 0004): lê pendentes no banco, pergunta a F04 e aplica. Nada fica em memória.
import type { Db } from '../../../core/types.ts';
import { resultsFor } from '../../gateway/api.ts';
import { applyResolution } from './transitions.ts';

export const RESOLVE_INTERVAL_MS = 250;
export const RESOLVE_BATCH = 200;

/**
 * Uma passada por TODOS os pendentes, em lotes por cursor de id (pendentes lentos não escondem os
 * rápidos), cada lote em transação curta. Nunca trava o evento e nunca espera linha travada.
 * Erro em um lote não impede os seguintes; o primeiro é relançado no fim.
 * Devolve quantos ingressos mudaram.
 */
export async function resolvePending(db: Db, batchSize = RESOLVE_BATCH): Promise<number> {
  let cursor = '';
  let applied = 0;
  let failure: unknown;
  for (;;) {
    let lastId: string | undefined;
    try {
      applied += await db.tx(async (tx) => {
        // SKIP LOCKED só evita trabalho repetido; a corretude vem do WHERE status = 'pending'.
        const { rows } = await tx.query<{ id: string; authorization_id: string }>(
          `SELECT id, authorization_id FROM tickets
            WHERE status = 'pending' AND id > $1
            ORDER BY id LIMIT $2
              FOR UPDATE SKIP LOCKED`,
          [cursor, batchSize],
        );
        lastId = rows.at(-1)?.id;
        if (rows.length === 0) return 0;
        const results = await resultsFor(
          rows.map((r) => r.authorization_id),
          tx,
        );
        let changed = 0;
        for (const row of rows) {
          const outcome = results.get(row.authorization_id);
          if (!outcome) continue;
          const status = outcome === 'approved' ? 'confirmed' : 'declined';
          if (await applyResolution(tx, row.id, status)) changed++;
        }
        return changed;
      });
    } catch (err) {
      failure ??= err;
    }
    if (lastId === undefined) break;
    cursor = lastId;
  }
  if (failure !== undefined) throw failure;
  return applied;
}
