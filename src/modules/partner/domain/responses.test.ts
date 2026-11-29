import { describe, expect, it } from 'vitest';
import type { EventView } from '../../events/api.ts';
import type { TicketView } from '../../tickets/api.ts';
import {
  ERROR_STATUS,
  eventItem,
  failureOf,
  purchaseAccepted,
  purchaseErrorOf,
  ticketItem,
} from './responses.ts';

describe('formatos do contrato fixo (contratos §7)', () => {
  it('evento: exatamente os cinco campos, data com deslocamento', () => {
    const event: EventView = {
      id: 'evt_abcdefghij',
      ownerId: 'usr_segredo',
      name: 'Show',
      venue: 'Bar',
      startsAt: new Date('2030-06-01T23:00:00.000Z'),
      capacity: 10,
      priceCents: 10_000,
      state: 'published',
    };
    expect(eventItem(event, 7, '-03:00')).toStrictEqual({
      id: 'evt_abcdefghij',
      name: 'Show',
      startsAt: '2030-06-01T20:00:00-03:00',
      priceCents: 10_000,
      availableSeats: 7,
    });
  });

  it('compra e consulta não vazam campos internos', () => {
    const receipt = { ticketId: 'tkt_a', code: 'ABCD1234', status: 'pending' as const, extra: 'x' };
    expect(purchaseAccepted(receipt)).toStrictEqual({ ticketId: 'tkt_a', code: 'ABCD1234', status: 'pending' });
    const ticket: TicketView = {
      id: 'tkt_a',
      code: 'ABCD1234',
      eventId: 'evt_a',
      status: 'refunded',
      checkedIn: true,
      paidCents: 100,
      channel: 'storefront',
      participantId: 'usr_a',
      createdAt: new Date(),
    };
    expect(ticketItem(ticket)).toStrictEqual({
      ticketId: 'tkt_a',
      code: 'ABCD1234',
      eventId: 'evt_a',
      status: 'refunded',
      checkedIn: true,
    });
  });

  it('erros de F03 viram os status do contrato', () => {
    const status = (e: Parameters<typeof purchaseErrorOf>[0]) => [purchaseErrorOf(e), ERROR_STATUS[purchaseErrorOf(e)]];
    expect(status('invalid_card')).toEqual(['invalid_request', 422]);
    expect(status('event_not_available')).toEqual(['event_not_available', 404]);
    expect(status('sold_out')).toEqual(['sold_out', 409]);
    expect(ERROR_STATUS.ticket_not_found).toBe(404);
  });

  it('falhas: leitura do pedido é 422, prazo do banco é 503, o resto é 500', () => {
    for (const statusCode of [400, 413, 415]) expect(failureOf({ statusCode })).toBe('invalid_request');
    expect(failureOf({ code: '57014' })).toBe('busy');
    expect(failureOf({ code: '55P03' })).toBe('busy');
    for (const err of [{}, { code: '23505' }, { code: '40P01' }, { statusCode: 500 }]) {
      expect(failureOf(err)).toBe('internal_error');
    }
    expect(ERROR_STATUS.busy).toBe(503);
    expect(ERROR_STATUS.internal_error).toBe(500);
  });
});
