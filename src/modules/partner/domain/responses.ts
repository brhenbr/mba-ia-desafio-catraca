// Formatos e erros do contrato fixo (contratos §7). Cada resposta é montada campo a campo:
// nada que F02 ou F03 passem a devolver aparece na API sem mudar aqui.
import { toApiIso } from '../../../core/time.ts';
import type { EventView } from '../../events/api.ts';
import type { PurchaseError, PurchaseReceipt, TicketView } from '../../tickets/api.ts';

export type PartnerError =
  | 'invalid_request'
  | 'event_not_available'
  | 'sold_out'
  | 'ticket_not_found'
  | 'busy'
  | 'internal_error';

export const ERROR_STATUS: Readonly<Record<PartnerError, number>> = {
  invalid_request: 422,
  event_not_available: 404,
  sold_out: 409,
  ticket_not_found: 404,
  busy: 503,
  internal_error: 500,
};

/** `invalid_card` é, para o parceiro, um pedido inválido. */
export function purchaseErrorOf(error: PurchaseError): PartnerError {
  return error === 'invalid_card' ? 'invalid_request' : error;
}

/** Falha de leitura do pedido, prazo do banco (ADR 0013) ou defeito. */
export function failureOf(err: { statusCode?: number; code?: string }): PartnerError {
  if (err.code === '57014' || err.code === '55P03') return 'busy';
  if (err.statusCode !== undefined && err.statusCode >= 400 && err.statusCode < 500) {
    return 'invalid_request';
  }
  return 'internal_error';
}

export function eventItem(event: EventView, availableSeats: number, utcOffset: string) {
  return {
    id: event.id,
    name: event.name,
    startsAt: toApiIso(event.startsAt, utcOffset),
    priceCents: event.priceCents,
    availableSeats,
  };
}

export function purchaseAccepted(receipt: PurchaseReceipt) {
  return { ticketId: receipt.ticketId, code: receipt.code, status: receipt.status };
}

export function ticketItem(ticket: TicketView) {
  return {
    ticketId: ticket.id,
    code: ticket.code,
    eventId: ticket.eventId,
    status: ticket.status,
    checkedIn: ticket.checkedIn,
  };
}
