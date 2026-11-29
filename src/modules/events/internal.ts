import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import { parseLocalDateTime, toApiIso } from '../../core/time.ts';
import {
  cancelEvent,
  createEvent,
  getEvent,
  listOnSale,
  publishEvent,
  updateEvent,
  type EventInput,
  type EventView,
} from './api.ts';

/**
 * Rotas `/internal/events` (contratos §2, ADR 0005): adaptadores finos sobre `api.ts`, só no perfil
 * de teste. O `X-Test-Token` é exigido por um hook global do núcleo.
 */

const WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** `AAAA-MM-DDTHH:mm` no deslocamento do produto, ou ISO 8601 com deslocamento explícito. */
function parseStartsAt(value: unknown, offset: string): Date {
  if (typeof value !== 'string') return new Date(Number.NaN);
  const local = parseLocalDateTime(value, offset);
  if (local) return local;
  return WITH_OFFSET.test(value) ? new Date(value) : new Date(Number.NaN);
}

function record(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
}

const STATUS: Record<string, number> = {
  not_found: 404,
  invalid_state: 409,
  event_cancelled: 409,
  capacity_below_occupied: 409,
  invalid_name: 422,
  invalid_venue: 422,
  invalid_start: 422,
  invalid_capacity: 422,
  invalid_price: 422,
};

function fail(reply: FastifyReply, error: string) {
  return reply.code(STATUS[error] ?? 500).send({ error });
}

export const eventsInternalRoutes: FastifyPluginAsync<{ utcOffset: string }> = async (
  app,
  opts,
) => {
  const view = (e: EventView) => ({
    id: e.id,
    ownerId: e.ownerId,
    name: e.name,
    venue: e.venue,
    startsAt: toApiIso(e.startsAt, opts.utcOffset),
    capacity: e.capacity,
    priceCents: e.priceCents,
    state: e.state,
  });

  app.setErrorHandler(async (err: Error & { statusCode?: number; code?: string }, req, reply) => {
    if (err.code === '55P03' || err.code === '57014') {
      return reply.code(503).send({ error: 'busy' });
    }
    if (err.statusCode !== undefined && err.statusCode < 500) {
      return reply.code(err.statusCode).send({ error: 'invalid_request' });
    }
    req.log.error({ err }, 'falha em /internal/events');
    return reply.code(500).send({ error: 'internal_error' });
  });

  /** Ator ausente ou inválido nas escritas: vale como alguém que não é dono (`not_found`). */
  const actorOf = (body: Record<string, unknown>): string =>
    typeof body.actorId === 'string' ? body.actorId : '';

  app.post('/', async (req, reply) => {
    const b = record(req.body);
    const actorId = actorOf(b);
    if (actorId.length < 1 || actorId.length > 64) {
      return reply.code(422).send({ error: 'invalid_actor' });
    }
    const input = {
      name: b.name,
      venue: b.venue,
      startsAt: parseStartsAt(b.startsAt, opts.utcOffset),
      capacity: b.capacity,
      price: b.price,
    } as EventInput;
    const result = await createEvent(actorId, input);
    return result.ok ? reply.code(201).send(view(result.value)) : fail(reply, result.error);
  });

  app.get('/on-sale', async () => ({ events: (await listOnSale()).map(view) }));

  app.get<{ Params: { id: string } }>('/:id', async (req, reply) => {
    const event = await getEvent(req.params.id);
    return event ? view(event) : fail(reply, 'not_found');
  });

  app.patch<{ Params: { id: string } }>('/:id', async (req, reply) => {
    const b = record(req.body);
    const patch: Record<string, unknown> = {};
    for (const key of ['name', 'venue', 'capacity', 'price'] as const) {
      if (b[key] !== undefined) patch[key] = b[key];
    }
    if (b.startsAt !== undefined) patch.startsAt = parseStartsAt(b.startsAt, opts.utcOffset);
    const result = await updateEvent(actorOf(b), req.params.id, patch as Partial<EventInput>);
    return result.ok ? view(result.value) : fail(reply, result.error);
  });

  app.post<{ Params: { id: string } }>('/:id/publish', async (req, reply) => {
    const result = await publishEvent(actorOf(record(req.body)), req.params.id);
    return result.ok ? view(result.value) : fail(reply, result.error);
  });

  app.post<{ Params: { id: string } }>('/:id/cancel', async (req, reply) => {
    const result = await cancelEvent(actorOf(record(req.body)), req.params.id);
    return result.ok ? view(result.value) : fail(reply, result.error);
  });
};
