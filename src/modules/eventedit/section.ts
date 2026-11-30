/**
 * Seção `eventedit` da página de gestão. Sem regra própria (contratos §10): converte o formulário
 * em `EventInput` parcial e chama `updateEvent`, que confere dono, estado, R01 e R03 sob a trava
 * do evento. A guarda de dono é a de F05.
 */
import type { FastifyReply } from 'fastify';
import { notFoundPage } from '../../core/not-found.ts';
import { getOwnedEvent, updateEvent, type EventView } from '../events/api.ts';
import type { ManageApi, ManageRequest, ManageSection } from '../manage/api.ts';
import { seatsFor } from '../tickets/api.ts';
import { currentValues, readEditForm, toPatch, type SubmittedValues } from './domain/form.ts';
import {
  belowOccupiedMessage,
  busyPage,
  cancelledFragment,
  editFragment,
  VALIDATION_MESSAGES,
} from './views/fragment.ts';

export const SECTION_ID = 'eventedit';
export const SECTION_ORDER = 30;

/** `statement_timeout` e `lock_timeout`: a transação foi desfeita (ADR 0013). */
const BUSY_CODES = new Set(['57014', '55P03']);

const HTML_TYPE = 'text/html; charset=utf-8';

const sendNotFound = (reply: FastifyReply) => reply.code(404).type(HTML_TYPE).send(notFoundPage);

/** Operações usadas pela seção; a suíte as troca para provar o tratamento de falhas. */
export interface SectionOps {
  updateEvent: typeof updateEvent;
  getOwnedEvent: typeof getOwnedEvent;
  seatsFor: typeof seatsFor;
}

export function eventEditSection(
  manage: ManageApi,
  utcOffset: string,
  ops: SectionOps = { updateEvent, getOwnedEvent, seatsFor },
): ManageSection {
  const occupiedOf = async (event: EventView): Promise<number> =>
    (await ops.seatsFor([event])).get(event.id)?.occupied ?? 0;

  /** Formulário com os valores atuais; o que foi enviado fica por cima (reexibição do 422). */
  const form = async (event: EventView, submitted: SubmittedValues = {}) => {
    const occupied = await occupiedOf(event);
    return {
      eventId: event.id,
      occupied,
      values: { ...currentValues(event, utcOffset), ...submitted },
    };
  };

  return {
    id: SECTION_ID,
    title: 'Editar evento',
    order: SECTION_ORDER,
    isAvailable: (event) => event.state !== 'cancelled',
    async render(req) {
      return editFragment(await form(req.managedEvent));
    },
    routes(scope) {
      const root = { prefixTrailingSlash: 'no-slash' } as const;

      // O endereço que fica no navegador depois de um 422 abre a própria página de gestão.
      scope.get('/', root, async (req, reply) => {
        const managed = req as ManageRequest;
        const event = managed.managedEvent;
        return manage.renderPage(managed, reply, {
          status: 200,
          sectionId: SECTION_ID,
          fragment:
            event.state === 'cancelled' ? cancelledFragment(false) : editFragment(await form(event)),
        });
      });

      scope.post('/', root, async (req, reply) => {
        const managed = req as ManageRequest;
        const eventId = managed.managedEvent.id;
        const submitted = readEditForm(req.body);
        let result: Awaited<ReturnType<typeof updateEvent>>;
        try {
          result = await ops.updateEvent(managed.actor.id, eventId, toPatch(submitted, utcOffset));
        } catch (err) {
          // Só a operação: falha dela significa que nada foi salvo, e a página pode dizer isso.
          if (!BUSY_CODES.has((err as { code?: string }).code ?? '')) throw err;
          reply.log.warn({ err }, 'edição de evento abortada por prazo do banco');
          return reply.code(503).type(HTML_TYPE).send(busyPage);
        }
        if (result.ok) return reply.redirect(`/manage/events/${eventId}`, 303);
        const { error } = result;
        if (error === 'not_found') return sendNotFound(reply);

        // Relê: o cancelamento pode ter sido comitado depois da guarda.
        const event = await ops.getOwnedEvent(managed.actor.id, eventId);
        if (!event) return sendNotFound(reply);
        const rejected = (fragment: Parameters<ManageApi['renderPage']>[2]['fragment']) =>
          manage.renderPage(managed, reply, { status: 422, sectionId: SECTION_ID, fragment });

        if (error === 'event_cancelled' || event.state === 'cancelled') {
          return rejected(cancelledFragment(true));
        }
        const state = await form(event, submitted);
        const message =
          error === 'capacity_below_occupied'
            ? belowOccupiedMessage(state.occupied)
            : VALIDATION_MESSAGES[error];
        return rejected(editFragment({ ...state, error: message }));
      });
    },
  };
}
