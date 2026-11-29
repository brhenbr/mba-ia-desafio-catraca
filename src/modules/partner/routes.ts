/**
 * `/api/partner` (contratos §7). Precedência: chave, corpo, evento, vaga. A chave é do
 * `partnerKeyGuard` do núcleo; aqui não se lê nem se compara chave.
 */
import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import { isPartnerPath } from '../../core/guards.ts';
import { listOnSale } from '../events/api.ts';
import { getTicket, purchase, seatsFor } from '../tickets/api.ts';
import { listAvailableEvents } from './domain/listing.ts';
import { parsePurchaseBody } from './domain/request.ts';
import {
  ERROR_STATUS,
  failureOf,
  purchaseAccepted,
  purchaseErrorOf,
  ticketItem,
  type PartnerError,
} from './domain/responses.ts';

function fail(reply: FastifyReply, error: PartnerError) {
  return reply.code(ERROR_STATUS[error]).send({ error });
}

/** Um segmento de id antes de `/purchases`. */
const PURCHASE_PATH = /^([^/]+)\/purchases$/;

export const partnerRoutes: FastifyPluginAsync<{ utcOffset: string }> = async (app, { utcOffset }) => {
  // Falha fechada: o guarda do núcleo olha a URL crua e o roteador, a decodificada
  // (`/api/%70artner/...`, forma absoluta). Rota casada sem o guarda ter rodado é recusada.
  app.addHook('onRequest', async (req, reply) => {
    if (!isPartnerPath(req)) return reply.code(401).send({ error: 'unauthorized' });
  });

  // Só JSON. Outro tipo vira corpo ausente e cai na validação (422). Vale só neste escopo.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    app.getDefaultJsonParser('error', 'error'),
  );
  app.addContentTypeParser('*', { parseAs: 'string' }, (_req, _body, done) => done(null, undefined));

  app.setErrorHandler(async (err: Error & { statusCode?: number; code?: string }, req, reply) => {
    const error = failureOf(err);
    // Erro de leitura do pedido não vai para o log: a mensagem do leitor de JSON pode citar o corpo.
    // Nos demais, só código e mensagem: o `detail` do Postgres pode trazer a linha (e-mail).
    if (error !== 'invalid_request') {
      req.log.error({ code: err.code, reason: err.message }, 'falha em /api/partner');
    }
    return fail(reply, error);
  });

  app.get('/events', () => listAvailableEvents({ listOnSale, seatsFor }, utcOffset));

  // Curinga no lugar de `:id`: o limite de parâmetro do roteador responderia 414 antes da chave.
  app.post<{ Params: { '*': string } }>('/events/*', async (req, reply) => {
    const eventId = PURCHASE_PATH.exec(req.params['*'])?.[1];
    if (eventId === undefined) {
      reply.callNotFound();
      return reply;
    }
    const body = parsePurchaseBody(req.body);
    if (!body) return fail(reply, 'invalid_request');
    // Evento e vaga são conferidos por `purchase`, sob a trava do evento (R07).
    const result = await purchase({
      channel: 'partner',
      buyerEmail: body.buyerEmail,
      eventId,
      cardNumber: body.cardNumber,
    });
    return result.ok
      ? reply.code(202).send(purchaseAccepted(result.value))
      : fail(reply, purchaseErrorOf(result.error));
  });

  app.get<{ Params: { '*': string } }>('/tickets/*', async (req, reply) => {
    const ticketId = req.params['*'];
    if (ticketId === '' || ticketId.includes('/')) {
      reply.callNotFound();
      return reply;
    }
    const ticket = await getTicket(ticketId);
    return ticket ? ticketItem(ticket) : fail(reply, 'ticket_not_found');
  });
};
