import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import { z } from 'zod';
import { getEventsByIds } from '../events/api.ts';
import {
  findStampedByCode,
  getStampedTicket,
  listStampedByEvent,
  markCheckedIn,
  purchase,
  seatsFor,
  summary,
  type PurchaseInput,
  type TicketStamps,
} from './api.ts';

/**
 * Rotas `/internal/tickets` (contratos §4 e §12, ADR 0005): adaptadores finos sobre `api.ts`, só no
 * perfil de teste. O `X-Test-Token` é exigido por um hook global do núcleo.
 * Nenhuma resposta de erro ecoa o que foi enviado.
 */

const text = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((v) => !v.includes('\u0000'));

// `cardNumber` é `unknown` de propósito: a validação do cartão é uma só, a de `purchase`.
const common = { eventId: z.string().min(1), cardNumber: z.unknown().optional() };
const purchaseBody = z.discriminatedUnion('channel', [
  z.object({ channel: z.literal('storefront'), participantId: text(64), ...common }).strict(),
  z.object({ channel: z.literal('partner'), buyerEmail: text(254), ...common }).strict(),
]);
const checkInBody = z.object({ eventId: z.string().min(1) }).strict();
const eventQuery = z.object({ eventId: z.string().min(1) });
const codeQuery = z.object({ eventId: z.string().min(1), code: z.string().min(1) });
const seatsQuery = z.object({ eventIds: z.string().min(1) });

const STATUS: Record<string, number> = {
  invalid_card: 422,
  invalid_request: 422,
  event_not_available: 404,
  ticket_not_found: 404,
  sold_out: 409,
  already_used: 409,
  not_confirmed: 409,
};

function fail(reply: FastifyReply, error: string) {
  return reply.code(STATUS[error] ?? 500).send({ error });
}

const stamped = (t: TicketStamps) => ({
  ...t,
  createdAt: t.createdAt.toISOString(),
  statusChangedAt: t.statusChangedAt?.toISOString() ?? null,
});

export const ticketsInternalRoutes: FastifyPluginAsync = async (app) => {
  app.setErrorHandler(async (err: Error & { statusCode?: number; code?: string }, req, reply) => {
    if (err.code === '55P03' || err.code === '57014') return reply.code(503).send({ error: 'busy' });
    // 23503: `participantId` que não é conta.
    if (err.code === '23503') return fail(reply, 'invalid_request');
    if (err.statusCode !== undefined && err.statusCode < 500) {
      return reply.code(err.statusCode).send({ error: 'invalid_request' });
    }
    // Só código e mensagem: o `detail` do Postgres pode trazer a linha inteira (e-mail do comprador).
    req.log.error({ code: err.code, reason: err.message }, 'falha em /internal/tickets');
    return reply.code(500).send({ error: 'internal_error' });
  });

  app.post('/purchase', async (req, reply) => {
    const body = purchaseBody.safeParse(req.body);
    if (!body.success) return fail(reply, 'invalid_request');
    const result = await purchase(body.data as PurchaseInput);
    return result.ok ? reply.code(202).send(result.value) : fail(reply, result.error);
  });

  app.get('/', async (req, reply) => {
    const query = eventQuery.safeParse(req.query);
    if (!query.success) return fail(reply, 'invalid_request');
    return { tickets: (await listStampedByEvent(query.data.eventId)).map(stamped) };
  });

  app.get('/by-code', async (req, reply) => {
    const query = codeQuery.safeParse(req.query);
    if (!query.success) return fail(reply, 'invalid_request');
    const ticket = await findStampedByCode(query.data.eventId, query.data.code);
    return ticket ? stamped(ticket) : fail(reply, 'ticket_not_found');
  });

  app.get('/summary', async (req, reply) => {
    const query = eventQuery.safeParse(req.query);
    if (!query.success) return fail(reply, 'invalid_request');
    return summary(query.data.eventId);
  });

  app.get('/seats', async (req, reply) => {
    const query = seatsQuery.safeParse(req.query);
    if (!query.success) return fail(reply, 'invalid_request');
    const events = await getEventsByIds(query.data.eventIds.split(',').filter((id) => !id.includes('\u0000')));
    return { seats: Object.fromEntries(await seatsFor([...events.values()])) };
  });

  app.get<{ Params: { id: string } }>('/:id', async (req, reply) => {
    const ticket = await getStampedTicket(req.params.id);
    return ticket ? stamped(ticket) : fail(reply, 'ticket_not_found');
  });

  app.post<{ Params: { id: string } }>('/:id/check-in', async (req, reply) => {
    const body = checkInBody.safeParse(req.body);
    if (!body.success) return fail(reply, 'invalid_request');
    const result = await markCheckedIn(body.data.eventId, req.params.id);
    return result.ok ? { ticketId: result.value.ticketId, checkedIn: true } : fail(reply, result.error);
  });
};
