// Os seis números do painel (contratos §9, R12), sobre portas injetáveis: sem banco.
import type { Result } from '../../../core/types.ts';
import type { EventState } from '../../events/api.ts';
import type { TicketSummary } from '../../tickets/api.ts';

export interface DashboardView {
  confirmed: number;
  pending: number;
  checkedIn: number;
  seatsAvailable: number;
  revenueCents: number;
  refunded: number;
}

export interface DashboardPorts {
  /** `null`: evento inexistente ou de outro dono. */
  getOwnedEvent(actorId: string, eventId: string): Promise<{ capacity: number; state: EventState } | null>;
  summary(eventId: string): Promise<TicketSummary>;
  seatsOf(capacity: number, state: EventState, occupied: number): number;
}

/** O dono é conferido antes de qualquer leitura de ingresso; `summary` é chamada uma só vez. */
export async function buildDashboard(
  ports: DashboardPorts,
  actorId: string,
  eventId: string,
): Promise<Result<DashboardView, 'not_found'>> {
  const event = await ports.getOwnedEvent(actorId, eventId);
  if (!event) return { ok: false, error: 'not_found' };
  const totals = await ports.summary(eventId);
  return {
    ok: true,
    value: {
      confirmed: totals.byStatus.confirmed,
      pending: totals.byStatus.pending,
      checkedIn: totals.checkedInConfirmed,
      seatsAvailable: ports.seatsOf(event.capacity, event.state, totals.occupied),
      revenueCents: totals.confirmedPaidCents,
      refunded: totals.byStatus.refunded,
    },
  };
}
