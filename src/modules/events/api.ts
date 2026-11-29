/**
 * Única superfície importável de `events` por outros módulos (contratos §2).
 * Quem escreve aceita `tx` por último: com `tx` participa da transação do chamador.
 * Erros de domínio são valores (`ok: false`); "não encontrado" e "de outro dono" são o mesmo `not_found`.
 */
import type { Result, Tx } from '../../core/types.ts';
import { eventsService } from './domain/runtime.ts';
import type {
  CancellationHandler,
  EventInput,
  EventValidationError,
  EventView,
  OccupancyReader,
} from './domain/types.ts';

export type {
  CancellationHandler,
  EventInput,
  EventState,
  EventValidationError,
  EventView,
  OccupancyReader,
} from './domain/types.ts';

export function createEvent(
  actorId: string,
  input: EventInput,
  tx?: Tx,
): Promise<Result<EventView, EventValidationError>> {
  return eventsService().createEvent(actorId, input, tx);
}

export function updateEvent(
  actorId: string,
  eventId: string,
  patch: Partial<EventInput>,
  tx?: Tx,
): Promise<
  Result<
    EventView,
    'not_found' | 'event_cancelled' | EventValidationError | 'capacity_below_occupied'
  >
> {
  return eventsService().updateEvent(actorId, eventId, patch, tx);
}

export function publishEvent(
  actorId: string,
  eventId: string,
  tx?: Tx,
): Promise<Result<EventView, 'not_found' | 'invalid_state' | 'invalid_start'>> {
  return eventsService().publishEvent(actorId, eventId, tx);
}

export function cancelEvent(
  actorId: string,
  eventId: string,
  tx?: Tx,
): Promise<Result<EventView, 'not_found' | 'invalid_state'>> {
  return eventsService().cancelEvent(actorId, eventId, tx);
}

/** Sem checagem de dono: uso interno de módulos. */
export function getEvent(eventId: string, tx?: Tx): Promise<EventView | null> {
  return eventsService().getEvent(eventId, tx);
}

export function getEventsByIds(ids: string[], tx?: Tx): Promise<Map<string, EventView>> {
  return eventsService().getEventsByIds(ids, tx);
}

/** `null` = inexistente ou de outro dono. */
export function getOwnedEvent(actorId: string, eventId: string, tx?: Tx): Promise<EventView | null> {
  return eventsService().getOwnedEvent(actorId, eventId, tx);
}

export function listOwnedEvents(actorId: string): Promise<EventView[]> {
  return eventsService().listOwnedEvents(actorId);
}

/** `state = published`, ordenado por `startsAt`. */
export function listOnSale(): Promise<EventView[]> {
  return eventsService().listOnSale();
}

/** `SELECT ... FOR UPDATE`: leitura sob trava (ADR 0002). Ordem de travas: evento, depois ingressos. */
export function lockEvent(tx: Tx, eventId: string): Promise<EventView | null> {
  return eventsService().lockEvent(tx, eventId);
}

/** Um só leitor; o segundo registro lança erro. Só em `register()` do módulo (F03). */
export function registerOccupancyReader(reader: OccupancyReader): void {
  eventsService().registerOccupancyReader(reader);
}

/** Lista, na ordem de registro; roda dentro da transação de `cancelEvent`. Só em `register()` (F03). */
export function registerCancellationHandler(handler: CancellationHandler): void {
  eventsService().registerCancellationHandler(handler);
}
