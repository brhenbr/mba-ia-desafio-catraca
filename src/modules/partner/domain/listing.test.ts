import { describe, expect, it } from 'vitest';
import type { EventView } from '../../events/api.ts';
import { listAvailableEvents, type ListingSource } from './listing.ts';

const event = (id: string): EventView => ({
  id,
  ownerId: 'usr_a',
  name: id,
  venue: 'Bar',
  startsAt: new Date('2030-06-01T23:00:00.000Z'),
  capacity: 3,
  priceCents: 500,
  state: 'published',
});

function source(onSale: EventView[], available: Record<string, number>, duringSeats?: () => void) {
  let seatCalls = 0;
  const src: ListingSource = {
    listOnSale: async () => [...onSale],
    seatsFor: async (events) => {
      seatCalls++;
      duringSeats?.();
      return new Map(events.map((e) => [e.id, { occupied: 0, available: available[e.id] ?? 0 }]));
    },
  };
  return { src, calls: () => seatCalls };
}

describe('listagem de parceiro (F07-A01)', () => {
  it('uma consulta de vagas para o lote, na ordem de F02, com esgotado listado com 0', async () => {
    const s = source([event('b'), event('a')], { b: 3, a: 0 });
    const items = await listAvailableEvents(s.src, '-03:00');
    expect(items.map((i) => [i.id, i.availableSeats])).toEqual([['b', 3], ['a', 0]]);
    expect(s.calls()).toBe(1);
  });

  it('sem evento à venda: lista vazia, sem consultar vagas', async () => {
    const s = source([], {});
    expect(await listAvailableEvents(s.src, '-03:00')).toEqual([]);
    expect(s.calls()).toBe(0);
  });

  it('evento cancelado entre as duas leituras não sai com a ocupação já zerada', async () => {
    const onSale = [event('a'), event('b')];
    // O cancelamento commita enquanto as vagas são lidas: `a` aparece como livre e sai de venda.
    const s = source(onSale, { a: 3, b: 1 }, () => onSale.splice(0, 1));
    expect((await listAvailableEvents(s.src, '-03:00')).map((i) => i.id)).toEqual(['b']);
  });
});
