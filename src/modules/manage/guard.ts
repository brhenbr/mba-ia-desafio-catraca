import type { FastifyReply, FastifyRequest } from 'fastify';
import { notFoundPage } from '../../core/not-found.ts';
import { isUnder, requestPath } from '../../core/request-scope.ts';
import { getOwnedEvent } from '../events/api.ts';
import type { ManageRequest } from './api.ts';

export const HTML_TYPE = 'text/html; charset=utf-8';

/** Fora deste formato não há evento: 404 sem consultar o banco (um byte nulo viraria erro 500). */
const EVENT_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** A mesma resposta da rota desconhecida (ADR 0006): evento de outro dono não deixa pista. */
export function sendNotFound(reply: FastifyReply): FastifyReply {
  return reply.code(404).type(HTML_TYPE).send(notFoundPage);
}

/** Caminho pedido, sempre local e sob `/manage`, qualquer que seja a forma da URL recebida. */
function managePath(req: FastifyRequest): string {
  const path = requestPath(req);
  return isUnder(path, '/manage') ? path : '/manage';
}

const isRead = (req: FastifyRequest) => req.method === 'GET' || req.method === 'HEAD';

/** `next` é sempre um caminho local que começa com `/manage` (sem redirecionamento aberto). */
function redirectToLogin(reply: FastifyReply, next: string): FastifyReply {
  return reply.redirect(`/login?next=${encodeURIComponent(next)}`, 303);
}

/** `preHandler` de `/manage` e `/manage/events/new`: só organizador. */
export async function organizerGuard(
  req: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply | undefined> {
  if (req.actor.role === 'visitor') return redirectToLogin(reply, managePath(req));
  if (req.actor.role !== 'organizer') return sendNotFound(reply);
  return undefined;
}

/**
 * Guarda única de dono (contratos §5, R13): `preHandler` de tudo sob `/manage/events/:eventId`,
 * inclusive as rotas de seção. Define `req.managedEvent`.
 */
export async function ownerGuard(
  req: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply | undefined> {
  const { eventId } = req.params as { eventId: string };
  if (req.actor.role === 'visitor') {
    // O POST não é retomado depois do login: volta para a página do evento.
    return redirectToLogin(reply, isRead(req) ? managePath(req) : `/manage/events/${eventId}`);
  }
  if (req.actor.role !== 'organizer' || !EVENT_ID.test(eventId)) return sendNotFound(reply);
  const event = await getOwnedEvent(req.actor.id, eventId);
  if (!event) return sendNotFound(reply);
  (req as ManageRequest).managedEvent = event;
  return undefined;
}
