// Vitrine, página do evento, compra e "Meus ingressos".
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Actor } from '../../../core/types.ts';
import { getEvent, getEventsByIds, listOnSale, type EventView } from '../../events/api.ts';
import { listByParticipant, purchase, seatsFor } from '../../tickets/api.ts';
import type { NonceStore } from '../domain/nonces.ts';
import { NONCE_UNKNOWN_ERROR, NONCE_USED_ERROR, PURCHASE_ERRORS, readFields } from '../forms.ts';
import { redirectToLogin, sendNotFound, sendPage, unlessBusy } from '../respond.ts';
import {
  eventPage,
  myTicketsPage,
  organizerPage,
  storefrontPage,
  unavailablePurchasePage,
  type FormError,
} from '../views/pages.ts';

/** Fora deste formato não há evento: 404 sem consultar o banco (um byte nulo viraria erro 500). */
const EVENT_ID = /^[A-Za-z0-9_-]{1,64}$/;

export interface CatalogDeps {
  nonces: NonceStore;
  utcOffset: string;
}

type EventParams = { eventId: string };

/** Inexistente, rascunho e cancelado são indistinguíveis para quem compra. */
async function publishedEvent(eventId: string): Promise<EventView | null> {
  const event = await getEvent(eventId);
  return event?.state === 'published' ? event : null;
}

const isSoldOut = (seats: Map<string, { available: number }>, id: string) =>
  (seats.get(id)?.available ?? 0) === 0;

export function catalogRoutes({ nonces, utcOffset }: CatalogDeps) {
  /** A página do evento como está agora; cada formulário desenhado leva um nonce novo. */
  async function renderEvent(
    actor: Actor,
    reply: FastifyReply,
    event: EventView,
    status: number,
    error?: FormError,
  ): Promise<FastifyReply> {
    const soldOut = isSoldOut(await seatsFor([event]), event.id);
    const nonce =
      actor.role === 'participant' && !soldOut
        ? nonces.issue({ participantId: actor.id, eventId: event.id })
        : undefined;
    return sendPage(reply, eventPage(actor, { event, soldOut, nonce, error, utcOffset }), status);
  }

  /** 422 de compra: a página do evento se ele segue à venda; senão, uma página sem dado dele. */
  function rejectPurchase(
    actor: Actor,
    reply: FastifyReply,
    event: EventView | null,
    error: FormError,
  ): Promise<FastifyReply> | FastifyReply {
    return event
      ? renderEvent(actor, reply, event, 422, error)
      : sendPage(reply, unavailablePurchasePage(actor, error), 422);
  }

  return (scope: FastifyInstance): void => {
    scope.get('/', async (req, reply) => {
      const events = await listOnSale();
      const seats = await seatsFor(events);
      const items = events.map((event) => ({ event, soldOut: isSoldOut(seats, event.id) }));
      return sendPage(reply, storefrontPage(req.actor, items, utcOffset));
    });

    scope.get<{ Params: EventParams }>('/events/:eventId', async (req, reply) => {
      const { eventId } = req.params;
      const event = EVENT_ID.test(eventId) ? await publishedEvent(eventId) : null;
      if (!event) return sendNotFound(reply);
      return renderEvent(req.actor, reply, event, 200);
    });

    scope.post<{ Params: EventParams }>('/events/:eventId/purchase', (req, reply) =>
      unlessBusy(req, reply, async () => {
        const { eventId } = req.params;
        const { actor } = req;
        if (!EVENT_ID.test(eventId)) return sendNotFound(reply);
        // O POST não é retomado depois do login: volta para a página do evento (F06-A02).
        if (actor.role === 'visitor') return redirectToLogin(reply, `/events/${eventId}`);
        if (actor.role !== 'participant') return sendPage(reply, organizerPage(actor), 403);

        const { cardNumber, nonce } = readFields(req.body, ['cardNumber', 'nonce']);
        // Consumo síncrono, antes de qualquer `await`: envios simultâneos do mesmo formulário
        // criam no máximo um ingresso (F06-A09).
        const verdict = nonces.consume(nonce, { participantId: actor.id, eventId });
        if (verdict !== 'ok') {
          const event = await publishedEvent(eventId);
          if (verdict === 'used') {
            return rejectPurchase(actor, reply, event, {
              message: NONCE_USED_ERROR,
              myTicketsLink: true,
            });
          }
          const message = event ? NONCE_UNKNOWN_ERROR : PURCHASE_ERRORS.event_not_available;
          return rejectPurchase(actor, reply, event, { message });
        }

        const result = await purchase({
          channel: 'storefront',
          participantId: actor.id,
          eventId,
          cardNumber,
        });
        // POST-redirect-GET: recarregar o destino não reenvia a compra.
        if (result.ok) return reply.redirect('/my-tickets', 303);
        return rejectPurchase(actor, reply, await publishedEvent(eventId), {
          message: PURCHASE_ERRORS[result.error],
        });
      }),
    );

    scope.get('/my-tickets', async (req, reply) => {
      const { actor } = req;
      if (actor.role === 'visitor') return redirectToLogin(reply, '/my-tickets');
      if (actor.role !== 'participant') return sendPage(reply, organizerPage(actor), 403);
      // Vínculo por conta: o identificador vem da sessão, nunca da requisição (F06-A07).
      const tickets = await listByParticipant(actor.id);
      const events = await getEventsByIds([...new Set(tickets.map((t) => t.eventId))]);
      const items = tickets.map((ticket) => ({
        ticket,
        eventName: events.get(ticket.eventId)?.name ?? '',
      }));
      return sendPage(reply, myTicketsPage(actor, items));
    });
  };
}
