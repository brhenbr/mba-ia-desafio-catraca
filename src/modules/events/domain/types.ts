import type { Tx } from '../../../core/types.ts';

export type EventState = 'draft' | 'published' | 'cancelled';

export interface EventView {
  id: string;
  ownerId: string;
  name: string;
  venue: string;
  startsAt: Date;
  capacity: number;
  priceCents: number;
  state: EventState;
}

/** Entrada de criação; `price` é texto em reais (ADR 0009). */
export interface EventInput {
  name: string;
  venue: string;
  startsAt: Date;
  capacity: number;
  price: string;
}

export type EventValidationError =
  | 'invalid_name'
  | 'invalid_venue'
  | 'invalid_start'
  | 'invalid_capacity'
  | 'invalid_price';

/** Porta declarada por F02 e implementada por F03 (ADR 0002): ocupadas = pending + confirmed. */
export interface OccupancyReader {
  occupied(tx: Tx, eventId: string): Promise<number>;
}

/** Porta declarada por F02 e implementada por F03 (ADR 0003): falha = rollback do cancelamento. */
export interface CancellationHandler {
  onEventCancelled(tx: Tx, eventId: string): Promise<void>;
}
