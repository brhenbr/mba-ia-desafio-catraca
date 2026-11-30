// A ordem de R10 (contratos §8): a primeira regra verdadeira vence. Sem banco: as leituras e a
// marcação chegam por portas. F08 não grava nada; quem marca (e garante o uso único) é F03.
import type { Result } from '../../../core/types.ts';
import type { EventState } from '../../events/api.ts';
import type { CheckInError } from '../../tickets/api.ts';

export type CheckInOutcome =
  | 'admitted'
  | 'invalid_for_event'
  | 'event_cancelled'
  | 'not_confirmed'
  | 'already_used';

export interface CheckInPorts {
  /** `null` = inexistente ou de outro dono. */
  getOwnedEvent(actorId: string, eventId: string): Promise<{ id: string } | null>;
  /** `null` = código inexistente ou de outro evento. */
  findByCode(eventId: string, code: string): Promise<{ id: string } | null>;
  getEvent(eventId: string): Promise<{ state: EventState } | null>;
  markCheckedIn(eventId: string, ticketId: string): Promise<Result<unknown, CheckInError>>;
}

export const normalizeCode = (code: string): string => code.trim().toUpperCase();

export async function runCheckIn(
  ports: CheckInPorts,
  actorId: string,
  eventId: string,
  code: string,
): Promise<Result<{ outcome: CheckInOutcome }, 'not_found'>> {
  const done = (outcome: CheckInOutcome) => ({ ok: true as const, value: { outcome } });
  // Defesa em profundidade: a operação não depende da guarda da tela.
  if (!(await ports.getOwnedEvent(actorId, eventId))) return { ok: false, error: 'not_found' };

  const ticket = await ports.findByCode(eventId, normalizeCode(code));
  if (!ticket) return done('invalid_for_event');

  // Cada leitura do estado é nova: o evento pode ter sido cancelado depois da guarda.
  const isCancelled = async () => (await ports.getEvent(eventId))?.state === 'cancelled';
  if (await isCancelled()) return done('event_cancelled');

  const marked = await ports.markCheckedIn(eventId, ticket.id);
  if (marked.ok) return done('admitted');
  switch (marked.error) {
    case 'already_used':
      return done('already_used');
    case 'not_confirmed':
      // O cancelamento pode ter estornado o ingresso depois da leitura acima: a regra 2 precede a 3.
      return done((await isCancelled()) ? 'event_cancelled' : 'not_confirmed');
    case 'ticket_not_found':
      return done('invalid_for_event');
  }
}
