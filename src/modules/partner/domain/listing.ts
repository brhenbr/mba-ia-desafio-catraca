import type { EventView } from '../../events/api.ts';
import type { SeatsView } from '../../tickets/api.ts';
import { eventItem } from './responses.ts';

export interface ListingSource {
  listOnSale(): Promise<EventView[]>;
  seatsFor(events: EventView[]): Promise<Map<string, SeatsView>>;
}

/**
 * Eventos à venda com as vagas disponíveis (F07-A01, R05).
 * São leituras separadas: um cancelamento entre elas combinaria "publicado" com a ocupação já
 * zerada. A releitura depois das vagas descarta quem saiu de venda no meio.
 */
export async function listAvailableEvents(source: ListingSource, utcOffset: string) {
  const events = await source.listOnSale();
  if (events.length === 0) return [];
  const seats = await source.seatsFor(events);
  const stillOnSale = new Set((await source.listOnSale()).map((e) => e.id));
  return events
    .filter((e) => stillOnSale.has(e.id))
    .map((e) => eventItem(e, (seats.get(e.id) as SeatsView).available, utcOffset));
}
