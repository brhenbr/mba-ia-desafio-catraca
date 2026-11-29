import type { FastifyReply, FastifyRequest } from 'fastify';
import { notFoundPage } from '../../core/not-found.ts';
import { busyPage } from './views/pages.ts';

const HTML_TYPE = 'text/html; charset=utf-8';

/** Páginas de F06 nunca vêm de cache: a carga seguinte mostra o estado atual. */
export function sendPage(reply: FastifyReply, body: string, status = 200): FastifyReply {
  return reply.code(status).header('cache-control', 'no-store').type(HTML_TYPE).send(body);
}

/** A mesma resposta da rota desconhecida (ADR 0006), cabeçalhos inclusive. */
export function sendNotFound(reply: FastifyReply): FastifyReply {
  return reply.code(404).type(HTML_TYPE).send(notFoundPage);
}

export function redirectToLogin(reply: FastifyReply, next: string): FastifyReply {
  return reply.redirect(`/login?next=${encodeURIComponent(next)}`, 303);
}

/** `statement_timeout` e `lock_timeout`: a transação foi desfeita; o usuário repete (ADR 0013). */
const BUSY_CODES = new Set(['57014', '55P03']);

export async function unlessBusy(
  req: FastifyRequest,
  reply: FastifyReply,
  work: () => Promise<FastifyReply>,
): Promise<FastifyReply> {
  try {
    return await work();
  } catch (err) {
    if (!BUSY_CODES.has((err as { code?: string }).code ?? '')) throw err;
    req.log.warn({ err }, 'operação da vitrine abortada por prazo do banco');
    return sendPage(reply, busyPage(req.actor), 503);
  }
}
