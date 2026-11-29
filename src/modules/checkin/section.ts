/**
 * Seção `checkin` da página de gestão. A guarda de dono é a de F05 (nada aqui confere dono para
 * deixar passar); `checkIn` confere de novo antes de qualquer efeito.
 */
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { notFoundPage } from '../../core/not-found.ts';
import { getOwnedEvent } from '../events/api.ts';
import type { ManageApi, ManageRequest, ManageSection } from '../manage/api.ts';
import { checkIn } from './api.ts';
import { busyPage, checkinFragment, EMPTY_CODE_MESSAGE } from './views/fragment.ts';

export const SECTION_ID = 'checkin';
export const SECTION_ORDER = 20;

const checkinForm = z.object({ code: z.string().catch('') });

const readCode = (body: unknown): string =>
  checkinForm.parse(typeof body === 'object' && body !== null ? body : {}).code.trim();

/** `statement_timeout` e `lock_timeout`: o servidor abortou a instrução (ADR 0013). */
const BUSY_CODES = new Set(['57014', '55P03']);

const HTML_TYPE = 'text/html; charset=utf-8';

const sendNotFound = (reply: FastifyReply) => reply.code(404).type(HTML_TYPE).send(notFoundPage);

/** Operações usadas pela seção; a suíte as troca para provar o tratamento de falhas. */
export interface SectionOps {
  checkIn: typeof checkIn;
  getOwnedEvent: typeof getOwnedEvent;
}

export function checkinSection(
  manage: ManageApi,
  ops: SectionOps = { checkIn, getOwnedEvent },
): ManageSection {
  const current = async (req: ManageRequest) =>
    checkinFragment({
      eventId: req.managedEvent.id,
      cancelled: req.managedEvent.state === 'cancelled',
    });

  return {
    id: SECTION_ID,
    title: 'Check-in',
    order: SECTION_ORDER,
    render: current,
    routes(scope) {
      const root = { prefixTrailingSlash: 'no-slash' } as const;

      // O endereço que fica no navegador depois do envio abre a própria página de gestão.
      scope.get('/', root, async (req, reply) => {
        const managed = req as ManageRequest;
        return manage.renderPage(managed, reply, {
          status: 200,
          sectionId: SECTION_ID,
          fragment: await current(managed),
        });
      });

      // 200 com a mensagem (não é 303, contratos §13); código vazio, 422.
      scope.post('/', root, async (req, reply) => {
        const managed = req as ManageRequest;
        const eventId = managed.managedEvent.id;
        const code = readCode(req.body);
        if (code === '') {
          return manage.renderPage(managed, reply, {
            status: 422,
            sectionId: SECTION_ID,
            fragment: checkinFragment({
              eventId,
              cancelled: managed.managedEvent.state === 'cancelled',
              error: EMPTY_CODE_MESSAGE,
            }),
          });
        }
        let result: Awaited<ReturnType<typeof checkIn>>;
        try {
          result = await ops.checkIn(managed.actor.id, eventId, code);
        } catch (err) {
          // Só a operação: falha dela significa que nada foi marcado, e a página pode dizer isso.
          if (!BUSY_CODES.has((err as { code?: string }).code ?? '')) throw err;
          reply.log.warn({ err }, 'check-in abortado por prazo do banco');
          return reply.code(503).type(HTML_TYPE).send(busyPage);
        }
        if (!result.ok) return sendNotFound(reply);
        // Relê o estado depois da operação para decidir se o campo ainda aparece.
        const event = await ops.getOwnedEvent(managed.actor.id, eventId);
        if (!event) return sendNotFound(reply);
        return manage.renderPage(managed, reply, {
          status: 200,
          sectionId: SECTION_ID,
          fragment: checkinFragment({
            eventId,
            cancelled: event.state === 'cancelled',
            outcome: result.value.outcome,
          }),
        });
      });
    },
  };
}
