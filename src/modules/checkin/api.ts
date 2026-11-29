/**
 * Única superfície importável de `checkin` por outros módulos (contratos §8).
 * Os cinco resultados são valores de sucesso (as mensagens de R10); `not_found` é evento
 * inexistente ou de outro dono.
 */
import type { Result } from '../../core/types.ts';
import { getEvent, getOwnedEvent } from '../events/api.ts';
import { findByCode, markCheckedIn } from '../tickets/api.ts';
import { runCheckIn, type CheckInOutcome } from './domain/check-in.ts';

export type { CheckInOutcome } from './domain/check-in.ts';

export function checkIn(
  actorId: string,
  eventId: string,
  code: string,
): Promise<Result<{ outcome: CheckInOutcome }, 'not_found'>> {
  return runCheckIn(
    {
      getOwnedEvent: (actor, id) => getOwnedEvent(actor, id),
      findByCode: (id, value) => findByCode(id, value),
      getEvent: (id) => getEvent(id),
      markCheckedIn: (id, ticketId) => markCheckedIn(id, ticketId),
    },
    actorId,
    eventId,
    code,
  );
}
