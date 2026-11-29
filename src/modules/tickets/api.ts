/**
 * Única superfície importável de `tickets` por outros módulos (contratos §4).
 * F03 é o único escritor do ingresso: quem precisa de uma mudança pede aqui.
 */
import type { Result, Tx } from '../../core/types.ts';
import type { EventState } from '../events/api.ts';
import { purchaseTicket } from './domain/purchase.ts';
import {
  readByCode,
  readByEvent,
  readByParticipant,
  readSeats,
  readSummary,
  readTicket,
} from './domain/reads.ts';
import { ticketsRuntime } from './domain/runtime.ts';
import { checkInTicket } from './domain/transitions.ts';
import type {
  CheckInError,
  PurchaseError,
  PurchaseInput,
  PurchaseReceipt,
  SeatsView,
  TicketStamps,
  TicketSummary,
  TicketView,
} from './domain/types.ts';

export { seatsOf } from './domain/rules.ts';
export type {
  Channel,
  CheckInError,
  PurchaseError,
  PurchaseInput,
  PurchaseReceipt,
  SeatsView,
  TicketStamps,
  TicketStatus,
  TicketSummary,
  TicketView,
} from './domain/types.ts';

const db = (tx?: Tx): Tx => tx ?? ticketsRuntime().db;

/** Um ingresso por compra, em transação própria; responde depois do commit e sem esperar o gateway. */
export function purchase(input: PurchaseInput): Promise<Result<PurchaseReceipt, PurchaseError>> {
  return purchaseTicket(ticketsRuntime(), input);
}

/** Uma consulta agregada para o lote; evento sem ingresso tem `occupied: 0`. */
export function seatsFor(
  events: Array<{ id: string; capacity: number; state: EventState }>,
  tx?: Tx,
): Promise<Map<string, SeatsView>> {
  return readSeats(db(tx), events);
}

export function getTicket(ticketId: string, tx?: Tx): Promise<TicketView | null> {
  return readTicket(db(tx), ticketId);
}

export function listByParticipant(participantId: string): Promise<TicketView[]> {
  return readByParticipant(db(), participantId);
}

/** `null`: código inexistente ou de outro evento. */
export function findByCode(eventId: string, code: string, tx?: Tx): Promise<TicketView | null> {
  return readByCode(db(tx), eventId, code);
}

export function markCheckedIn(
  eventId: string,
  ticketId: string,
  tx?: Tx,
): Promise<Result<{ ticketId: string }, CheckInError>> {
  return checkInTicket(db(tx), eventId, ticketId);
}

/** Os números do painel em uma única instrução SQL. */
export function summary(eventId: string, tx?: Tx): Promise<TicketSummary> {
  return readSummary(db(tx), eventId);
}

/* Leituras com carimbos: só para a superfície de verificação (contratos §12). */

export function getStampedTicket(ticketId: string): Promise<TicketStamps | null> {
  return readTicket(db(), ticketId);
}

export function findStampedByCode(eventId: string, code: string): Promise<TicketStamps | null> {
  return readByCode(db(), eventId, code);
}

export function listStampedByEvent(eventId: string): Promise<TicketStamps[]> {
  return readByEvent(db(), eventId);
}
