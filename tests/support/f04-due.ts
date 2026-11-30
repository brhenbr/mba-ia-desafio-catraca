/**
 * "`resultsFor` não entrega antes do `due_at`", sem depender da velocidade da máquina. A consulta
 * só é conclusiva se, **depois** dela, o relógio do banco ainda estiver antes do `due_at`: aí o
 * resultado tem de ter vindo vazio. Se a máquina parou e o prazo venceu no meio, a rodada não
 * prova nada: o chamador repete com outra autorização, e nunca conta como aprovada.
 */
import type { Queryable } from '../../src/core/types.ts';
import { resultsFor } from '../../src/modules/gateway/api.ts';
import type { Tx } from '../../src/core/types.ts';

export type EarlyCheck = { conclusive: false } | { conclusive: true; delivered: number };

export async function checkNotDeliveredEarly(db: Queryable, authorizationId: string, tx?: Tx): Promise<EarlyCheck> {
  const delivered = (await resultsFor([authorizationId], tx)).size;
  const { rows } = await db.query<{ still_pending: boolean }>(
    'SELECT clock_timestamp() < due_at AS still_pending FROM gateway_authorizations WHERE id = $1',
    [authorizationId],
  );
  if (!rows[0]) throw new Error(`autorização ${authorizationId} não encontrada`);
  return rows[0].still_pending ? { conclusive: true, delivered } : { conclusive: false };
}
