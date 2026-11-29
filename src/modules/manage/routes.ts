import type { FastifyInstance, FastifyReply } from 'fastify';
import { cancelEvent, createEvent, listOwnedEvents, publishEvent } from '../events/api.ts';
import type { ManageRequest } from './api.ts';
import { EMPTY_EVENT_FORM, FORM_ERRORS, readEventForm, toEventInput } from './forms.ts';
import { HTML_TYPE, organizerGuard, sendNotFound } from './guard.ts';
import type { PageRenderer } from './page.ts';
import { busyPage, listPage, newEventPage } from './views/pages.ts';

/** `statement_timeout` e `lock_timeout`: a transação foi desfeita; o usuário repete (ADR 0013). */
const BUSY_CODES = new Set(['57014', '55P03']);

async function unlessBusy(
  reply: FastifyReply,
  work: () => Promise<FastifyReply>,
): Promise<FastifyReply> {
  try {
    return await work();
  } catch (err) {
    if (!BUSY_CODES.has((err as { code?: string }).code ?? '')) throw err;
    reply.log.warn({ err }, 'operação de gestão abortada por prazo do banco');
    return reply.code(503).type(HTML_TYPE).send(busyPage);
  }
}

function organizerId(req: { actor: { role: string; id?: string } }): string {
  const { actor } = req;
  if (actor.role !== 'organizer' || !actor.id) throw new Error('rota sem a guarda de organizador');
  return actor.id;
}

/** `/manage` e `/manage/events/new`: sem evento ainda, só o papel é conferido. */
export function organizerRoutes(utcOffset: string) {
  return async (scope: FastifyInstance): Promise<void> => {
    scope.addHook('preHandler', organizerGuard);

    scope.get('/manage', async (req, reply) => {
      const events = await listOwnedEvents(organizerId(req));
      return reply.type(HTML_TYPE).send(listPage(events, utcOffset));
    });

    scope.get('/manage/events/new', async (_req, reply) =>
      reply.type(HTML_TYPE).send(newEventPage(EMPTY_EVENT_FORM)),
    );

    scope.post('/manage/events/new', (req, reply) =>
      unlessBusy(reply, async () => {
        const values = readEventForm(req.body);
        const created = await createEvent(organizerId(req), toEventInput(values, utcOffset));
        if (!created.ok) {
          return reply
            .code(422)
            .type(HTML_TYPE)
            .send(newEventPage(values, FORM_ERRORS[created.error]));
        }
        return reply.redirect(`/manage/events/${created.value.id}`, 303);
      }),
    );
  };
}

/** Rotas de F05 sob `/manage/events/:eventId`; o escopo recebido já tem a guarda de dono. */
export function eventRoutes(pages: PageRenderer) {
  return (scope: FastifyInstance): void => {
    scope.get('/', { prefixTrailingSlash: 'no-slash' }, (req, reply) =>
      pages.respond(req as ManageRequest, reply, { status: 200 }),
    );

    for (const [action, operation] of [
      ['publish', publishEvent],
      ['cancel', cancelEvent],
    ] as const) {
      scope.post(`/${action}`, (req, reply) =>
        unlessBusy(reply, async () => {
          const managed = req as ManageRequest;
          // A operação confere o dono de novo (defesa em profundidade) e o estado sob trava.
          const result = await operation(managed.actor.id, managed.managedEvent.id);
          if (result.ok) return reply.redirect(`/manage/events/${result.value.id}`, 303);
          if (result.error === 'not_found') return sendNotFound(reply);
          return pages.respond(managed, reply, { status: 422, error: FORM_ERRORS[result.error] });
        }),
      );
    }
  };
}
