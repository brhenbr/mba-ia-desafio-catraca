/**
 * Única superfície importável de `dashboard` por outros módulos (contratos §9).
 * `not_found` é evento inexistente ou de outro dono. Só lê.
 */
import type { Result } from '../../core/types.ts';
import { getOwnedEvent } from '../events/api.ts';
import { seatsOf, summary } from '../tickets/api.ts';
import { buildDashboard, type DashboardView } from './domain/dashboard.ts';
import { dashboardRuntime } from './domain/runtime.ts';

export type { DashboardView } from './domain/dashboard.ts';

/**
 * As duas leituras (evento e ingressos) usam o mesmo instantâneo: sem isso, um cancelamento
 * comitado entre elas daria evento ainda publicado com ingressos já estornados, e as vagas
 * disponíveis sairiam iguais à lotação (F09-A07). Nenhuma trava de linha é tomada.
 */
export function getDashboard(
  actorId: string,
  eventId: string,
): Promise<Result<DashboardView, 'not_found'>> {
  return dashboardRuntime().db.tx(async (tx) => {
    // Precisa ser a primeira instrução da transação.
    await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    return buildDashboard(
      {
        getOwnedEvent: (actor, id) => getOwnedEvent(actor, id, tx),
        summary: (id) => summary(id, tx),
        seatsOf,
      },
      actorId,
      eventId,
    );
  });
}
