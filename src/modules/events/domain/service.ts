import { publicId } from '../../../core/codes.ts';
import type { Clock, Db, Queryable, Result, Tx } from '../../../core/types.ts';
import type {
  CancellationHandler,
  EventInput,
  EventValidationError,
  EventView,
  OccupancyReader,
} from './types.ts';
import { validateEventFields } from './validate.ts';

interface EventRow {
  id: string;
  owner_id: string;
  name: string;
  venue: string;
  starts_at: Date;
  capacity: number;
  price_cents: number;
  state: EventView['state'];
}

const COLUMNS = 'id, owner_id, name, venue, starts_at, capacity, price_cents, state';

function toView(row: EventRow): EventView {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    venue: row.venue,
    startsAt: row.starts_at,
    capacity: Number(row.capacity),
    priceCents: Number(row.price_cents),
    state: row.state,
  };
}

export type LockEventFn = (tx: Tx, eventId: string) => Promise<EventView | null>;

/** Leitura sob trava da linha do evento (ADR 0002): ordem de travas, evento primeiro. */
export const lockEventForUpdate: LockEventFn = async (tx, eventId) => {
  const res = await tx.query<EventRow>(`SELECT ${COLUMNS} FROM events WHERE id = $1 FOR UPDATE`, [
    eventId,
  ]);
  const row = res.rows[0];
  return row ? toView(row) : null;
};

const ok = <T>(value: T) => ({ ok: true as const, value });
const fail = <E extends string>(error: E) => ({ ok: false as const, error });

export type UpdateError =
  | 'not_found'
  | 'event_cancelled'
  | EventValidationError
  | 'capacity_below_occupied';

export interface EventsServiceDeps {
  db: Db;
  clock: Clock;
  /** Substituível só em teste (mutação de protocolo); em produção é a leitura com `FOR UPDATE`. */
  lockEvent?: LockEventFn;
  /** Só em teste (contratos §12): rodam depois dos registrados, na mesma transação. */
  extraCancellationHandlers?: readonly CancellationHandler[];
}

/**
 * Regras do evento (único escritor). Uma instância por `buildApp`: as portas registradas
 * por F03 vivem aqui e não vazam entre aplicações da mesma suíte.
 */
export function createEventsService(deps: EventsServiceDeps) {
  const { db, clock } = deps;
  const lock = deps.lockEvent ?? lockEventForUpdate;
  let occupancyReader: OccupancyReader | null = null;
  const cancellationHandlers: CancellationHandler[] = [];

  const run = <T>(tx: Tx | undefined, fn: (t: Tx) => Promise<T>): Promise<T> =>
    tx ? fn(tx) : db.tx(fn);
  const reader = (tx: Tx | undefined): Queryable => tx ?? db;

  /** Dono (R13): inexistente e de outro dono são indistinguíveis. */
  const owned = (event: EventView | null, actorId: string): EventView | null =>
    event !== null && typeof actorId === 'string' && event.ownerId === actorId ? event : null;

  return {
    async createEvent(
      actorId: string,
      input: EventInput,
      tx?: Tx,
    ): Promise<Result<EventView, EventValidationError>> {
      if (typeof actorId !== 'string' || actorId.length < 1 || actorId.length > 64) {
        throw new Error('createEvent: actorId deve ter de 1 a 64 caracteres');
      }
      const valid = validateEventFields(
        {
          name: input.name,
          venue: input.venue,
          startsAt: input.startsAt,
          capacity: input.capacity,
          price: { text: input.price },
        },
        clock.now(),
      );
      if (!valid.ok) return valid;
      const f = valid.value;
      const res = await reader(tx).query<EventRow>(
        `INSERT INTO events (id, owner_id, name, venue, starts_at, capacity, price_cents, state)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft')
         RETURNING ${COLUMNS}`,
        [publicId('evt'), actorId, f.name, f.venue, f.startsAt, f.capacity, f.priceCents],
      );
      return ok(toView(res.rows[0] as EventRow));
    },

    updateEvent(
      actorId: string,
      eventId: string,
      patch: Partial<EventInput>,
      tx?: Tx,
    ): Promise<Result<EventView, UpdateError>> {
      return run(tx, async (t) => {
        const current = owned(await lock(t, eventId), actorId);
        if (!current) return fail('not_found');
        if (current.state === 'cancelled') return fail('event_cancelled');

        const valid = validateEventFields(
          {
            name: patch.name !== undefined ? patch.name : current.name,
            venue: patch.venue !== undefined ? patch.venue : current.venue,
            startsAt: patch.startsAt !== undefined ? patch.startsAt : current.startsAt,
            capacity: patch.capacity !== undefined ? patch.capacity : current.capacity,
            price:
              patch.price !== undefined ? { text: patch.price } : { cents: current.priceCents },
          },
          clock.now(),
        );
        if (!valid.ok) return valid;
        const f = valid.value;

        // R03: a porta só é consultada quando a lotação diminui (ADR 0002).
        if (f.capacity < current.capacity) {
          const occupied = occupancyReader ? await occupancyReader.occupied(t, current.id) : 0;
          if (f.capacity < occupied) return fail('capacity_below_occupied');
        }

        const res = await t.query<EventRow>(
          `UPDATE events
              SET name = $2, venue = $3, starts_at = $4, capacity = $5, price_cents = $6, updated_at = now()
            WHERE id = $1
        RETURNING ${COLUMNS}`,
          [current.id, f.name, f.venue, f.startsAt, f.capacity, f.priceCents],
        );
        return ok(toView(res.rows[0] as EventRow));
      });
    },

    publishEvent(
      actorId: string,
      eventId: string,
      tx?: Tx,
    ): Promise<Result<EventView, 'not_found' | 'invalid_state' | 'invalid_start'>> {
      return run(tx, async (t) => {
        const current = owned(await lock(t, eventId), actorId);
        if (!current) return fail('not_found');
        if (current.state !== 'draft') return fail('invalid_state');
        const now = clock.now();
        if (current.startsAt.getTime() <= now.getTime()) return fail('invalid_start');
        const res = await t.query<EventRow>(
          `UPDATE events SET state = 'published', published_at = $2, updated_at = now()
            WHERE id = $1 AND state = 'draft'
        RETURNING ${COLUMNS}`,
          [current.id, now],
        );
        return ok(toView(res.rows[0] as EventRow));
      });
    },

    cancelEvent(
      actorId: string,
      eventId: string,
      tx?: Tx,
    ): Promise<Result<EventView, 'not_found' | 'invalid_state'>> {
      return run(tx, async (t) => {
        const current = owned(await lock(t, eventId), actorId);
        if (!current) return fail('not_found');
        if (current.state !== 'published') return fail('invalid_state');
        const res = await t.query<EventRow>(
          `UPDATE events SET state = 'cancelled', cancelled_at = $2, updated_at = now()
            WHERE id = $1 AND state = 'published'
        RETURNING ${COLUMNS}`,
          [current.id, clock.now()],
        );
        // ADR 0003: tratadores na mesma transação; uma falha desfaz o cancelamento inteiro.
        for (const handler of [...cancellationHandlers, ...(deps.extraCancellationHandlers ?? [])]) {
          await handler.onEventCancelled(t, current.id);
        }
        return ok(toView(res.rows[0] as EventRow));
      });
    },

    async getEvent(eventId: string, tx?: Tx): Promise<EventView | null> {
      if (typeof eventId !== 'string') return null;
      const res = await reader(tx).query<EventRow>(
        `SELECT ${COLUMNS} FROM events WHERE id = $1`,
        [eventId],
      );
      const row = res.rows[0];
      return row ? toView(row) : null;
    },

    async getEventsByIds(ids: string[], tx?: Tx): Promise<Map<string, EventView>> {
      const out = new Map<string, EventView>();
      if (ids.length === 0) return out;
      const res = await reader(tx).query<EventRow>(
        `SELECT ${COLUMNS} FROM events WHERE id = ANY($1::text[])`,
        [ids],
      );
      for (const row of res.rows) out.set(row.id, toView(row));
      return out;
    },

    async getOwnedEvent(actorId: string, eventId: string, tx?: Tx): Promise<EventView | null> {
      if (typeof actorId !== 'string' || typeof eventId !== 'string') return null;
      const res = await reader(tx).query<EventRow>(
        `SELECT ${COLUMNS} FROM events WHERE id = $1 AND owner_id = $2`,
        [eventId, actorId],
      );
      const row = res.rows[0];
      return row ? toView(row) : null;
    },

    async listOwnedEvents(actorId: string): Promise<EventView[]> {
      if (typeof actorId !== 'string') return [];
      const res = await db.query<EventRow>(
        `SELECT ${COLUMNS} FROM events WHERE owner_id = $1 ORDER BY created_at DESC, id`,
        [actorId],
      );
      return res.rows.map(toView);
    },

    async listOnSale(): Promise<EventView[]> {
      const res = await db.query<EventRow>(
        `SELECT ${COLUMNS} FROM events WHERE state = 'published' ORDER BY starts_at, id`,
      );
      return res.rows.map(toView);
    },

    lockEvent: lock,

    registerOccupancyReader(r: OccupancyReader): void {
      if (occupancyReader) throw new Error('OccupancyReader já registrado (só um leitor é aceito)');
      occupancyReader = r;
    },

    registerCancellationHandler(handler: CancellationHandler): void {
      cancellationHandlers.push(handler);
    },
  };
}

export type EventsService = ReturnType<typeof createEventsService>;
