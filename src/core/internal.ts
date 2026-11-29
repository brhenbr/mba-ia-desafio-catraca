import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { OffsetClock } from './clock.ts';
import type { Db } from './types.ts';

/**
 * Rotas `/internal` do núcleo (contratos §12). Só são registradas no perfil de teste.
 * O `X-Test-Token` é exigido por um hook global (guards.ts).
 */
export function registerCoreInternal(app: FastifyInstance, deps: { clock: OffsetClock; db: Db }) {
  const clockView = () => ({ offsetMs: deps.clock.offsetMs, now: deps.clock.now().toISOString() });

  app.get('/internal/clock', async () => clockView());

  const clockBody = z
    .object({ offsetMs: z.number().int().optional(), advanceMs: z.number().int().optional() })
    .strict();
  app.post('/internal/clock', async (req, reply) => {
    const parsed = clockBody.safeParse(req.body ?? {});
    if (!parsed.success) return reply.code(422).send({ error: 'invalid_body' });
    const { offsetMs, advanceMs } = parsed.data;
    if (offsetMs !== undefined) deps.clock.offsetMs = offsetMs;
    else if (advanceMs !== undefined) deps.clock.offsetMs += advanceMs;
    else deps.clock.offsetMs = 0;
    return clockView();
  });

  // Oráculo independente: SQL direto, sem passar por operações de F03 (exceção declarada, ADR 0005 item 9).
  app.get<{ Params: { id: string } }>('/internal/audit/event/:id', async (req, reply) => {
    try {
      const event = await deps.db.query<{ id: string }>('SELECT id FROM events WHERE id = $1', [
        req.params.id,
      ]);
      if (event.rowCount === 0) return reply.code(404).send({ error: 'not_found' });
      const counts = await deps.db.query<{
        status: string;
        n: number;
        checked_in: number;
        paid: number;
      }>(
        `SELECT status, count(*) AS n,
                count(*) FILTER (WHERE checked_in) AS checked_in,
                COALESCE(sum(paid_cents) FILTER (WHERE status = 'confirmed'), 0) AS paid
           FROM tickets WHERE event_id = $1 GROUP BY status`,
        [req.params.id],
      );
      const byStatus: Record<string, number> = {
        pending: 0,
        confirmed: 0,
        declined: 0,
        cancelled: 0,
        refunded: 0,
      };
      let checkedIn = 0;
      let paidCents = 0;
      for (const row of counts.rows) {
        byStatus[row.status] = Number(row.n);
        checkedIn += Number(row.checked_in);
        paidCents += Number(row.paid);
      }
      return {
        byStatus,
        checkedIn,
        paidCents,
        occupied: (byStatus.pending ?? 0) + (byStatus.confirmed ?? 0),
      };
    } catch (err) {
      // 42P01: tabela inexistente (F02 e F03 ainda não migradas): o evento não existe.
      if ((err as { code?: string }).code === '42P01') {
        return reply.code(404).send({ error: 'not_found' });
      }
      throw err;
    }
  });
}
