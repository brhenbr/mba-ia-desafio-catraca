import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../core/types.ts';
import type { Gateway } from './domain/gateway.ts';

const authorizeBody = z.object({ cardNumber: z.string() }).strict();
const resultsQuery = z.object({ ids: z.string().min(1) });

/**
 * `/internal/gateway` (contratos §3 e §12): só registrado no perfil de teste; o `X-Test-Token`
 * é exigido pelo hook global do núcleo. Nenhuma resposta ecoa o que foi enviado.
 */
export function internalRoutes(deps: { gateway: Gateway; db: Db }) {
  return async (app: FastifyInstance): Promise<void> => {
    app.post('/authorize', async (req, reply) => {
      const body = authorizeBody.safeParse(req.body);
      if (!body.success) return reply.code(422).send({ error: 'invalid_card' });
      const result = await deps.db.tx((tx) => deps.gateway.authorize(tx, body.data.cardNumber));
      if (!result.ok) return reply.code(422).send({ error: result.error });
      return result.value;
    });

    app.get('/results', async (req, reply) => {
      const query = resultsQuery.safeParse(req.query);
      if (!query.success) return reply.code(422).send({ error: 'invalid_query' });
      const results = await deps.gateway.resultsFor(query.data.ids.split(','));
      return { results: Object.fromEntries(results) };
    });

    app.get<{ Params: { id: string } }>('/authorizations/:id', async (req, reply) => {
      const found = await deps.gateway.find(req.params.id);
      if (!found) return reply.code(404).send({ error: 'not_found' });
      return {
        outcome: found.outcome,
        dueAt: found.dueAt.toISOString(),
        createdAt: found.createdAt.toISOString(),
      };
    });
  };
}
