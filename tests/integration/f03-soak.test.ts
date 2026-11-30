// C14: soak misto, rede de segurança contra deadlock e combinações que ninguém desenhou.
// 30 s no gate rápido, 120 s no completo. Roda no grupo ISOLADO do vitest (vitest.config.ts).
import { describe, expect, it } from 'vitest';
import { cancelEvent, updateEvent, type EventView } from '../../src/modules/events/api.ts';
import { markCheckedIn, purchase, summary } from '../../src/modules/tickets/api.ts';
import { isSpuriousTimeout } from '../support/f03-clock.ts';
import { rounds } from '../support/gate-level.ts';
import {
  auditViolations,
  buildTicketsApp,
  buyAsPartner,
  card,
  databaseDeadlocks,
  forceDue,
  newEvent,
  sleep,
  type TicketsApp,
} from '../support/f03-tickets.ts';

const DURATION_MS = rounds({ fast: 30_000, full: 120_000 });
const CLIENTS = 12;
const LIVE_EVENTS = 3;

const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)] as T;

describe('C14: compras, edições, check-ins, recusas, aprovações e cancelamentos ao acaso', () => {
  it(`${DURATION_MS / 1000} s sem erro, sem deadlock e com as auditorias limpas a cada segundo`, { timeout: DURATION_MS + 60_000 }, async () => {
    const app: TicketsApp = await buildTicketsApp();
    try {
      const events: EventView[] = [];
      for (let i = 0; i < LIVE_EVENTS; i++) events.push(await newEvent(app, { capacity: 8 }));
      const stats: Record<string, number> = {};
      const count = (key: string) => (stats[key] = (stats[key] ?? 0) + 1);
      const errors: unknown[] = [];
      const violations: Array<Record<string, number>> = [];
      const start = performance.now();
      const running = () => performance.now() - start < DURATION_MS && errors.length === 0;
      /** Roda uma ação; um estouro de prazo impossível (salto de relógio) só é contado. */
      const attempt = async (action: () => Promise<unknown>) => {
        const began = performance.now();
        try {
          await action();
        } catch (err) {
          if (isSpuriousTimeout(err, performance.now() - began)) count('salto de relógio');
          else {
            // para uma falha se explicar sozinha: o que estourou, depois de quanto tempo
            const code = (err as { code?: string }).code ?? 'sem SQLSTATE';
            console.log(`C14 erro ${code} após ${Math.round(performance.now() - began)} ms: ${(err as Error).message}`);
            errors.push(err);
          }
        }
      };

      const randomTicket = async (eventId: string, status: string) => {
        const { rows } = await app.db.query<{ id: string }>(
          'SELECT id FROM tickets WHERE event_id = $1 AND status = $2 ORDER BY random() LIMIT 1',
          [eventId, status],
        );
        return rows[0]?.id;
      };

      const actions: Array<[number, (event: EventView) => Promise<void>]> = [
        [30, async (e) => {
          const r = await buyAsPartner(e.id, pick(['0001', '0002', '0003', '0004']));
          count(r.ok ? 'compra parceiro' : r.error);
        }],
        [15, async (e) => {
          const r = await purchase({ channel: 'storefront', participantId: app.participantId, eventId: e.id, cardNumber: card(pick(['0001', '0002'])) });
          count(r.ok ? 'compra vitrine' : r.error);
        }],
        [25, async (e) => {
          const id = await randomTicket(e.id, 'pending');
          if (id) {
            await forceDue(app.db, id);
            count('vencimento forçado');
          }
        }],
        [10, async (e) => {
          const r = await updateEvent(app.organizerId, e.id, {
            capacity: 1 + Math.floor(Math.random() * 12),
            price: pick(['10,00', '25,50', '100,00']),
          });
          count(r.ok ? 'edição' : `edição ${r.error}`);
        }],
        [15, async (e) => {
          const id = await randomTicket(e.id, 'confirmed');
          if (!id) return;
          const r = await markCheckedIn(e.id, id);
          count(r.ok ? 'check-in' : `check-in ${r.error}`);
        }],
        [5, async (e) => {
          const s = await summary(e.id);
          expect(s.occupied).toBe(s.byStatus.pending + s.byStatus.confirmed);
        }],
      ];
      const total = actions.reduce((sum, [w]) => sum + w, 0);
      const randomAction = () => {
        let n = Math.random() * total;
        return (actions.find(([w]) => (n -= w) < 0) ?? (actions[0] as (typeof actions)[0]))[1];
      };

      const clients = Array.from({ length: CLIENTS }, async () => {
        while (running()) {
          await attempt(() => randomAction()(pick(events)));
          await sleep(Math.random() * 15);
        }
      });

      // cada evento é cancelado uma vez ao longo da execução e substituído por um novo
      const canceller = (async () => {
        while (running()) {
          await sleep(DURATION_MS / 12);
          if (!running()) break;
          await attempt(async () => {
            const index = Math.floor(Math.random() * events.length);
            const victim = events[index] as EventView;
            const fresh = await newEvent(app, { capacity: 8 });
            const r = await cancelEvent(app.organizerId, victim.id);
            count(r.ok ? 'cancelamento' : `cancelamento ${r.error}`);
            // clientes que já tinham escolhido o cancelado continuam a usá-lo nesta volta
            await sleep(200);
            events[index] = fresh;
          });
        }
      })();

      const auditor = (async () => {
        while (running()) {
          await sleep(1_000);
          await attempt(async () => {
            const v = await auditViolations(app.db);
            if (Object.keys(v).length > 0) violations.push(v);
            count('auditoria');
          });
        }
      })();

      // diagnóstico (não é asserção): a maior espera por trava e quem a segurava
      let worstWait = { ms: 0, blockers: '' };
      const watcher = (async () => {
        while (running()) {
          const { rows } = await app.db.query<{ ms: number; blockers: string | null }>(
            `SELECT round(extract(epoch FROM clock_timestamp() - a.query_start) * 1000) AS ms,
                    (SELECT string_agg(b.state || '/' || coalesce(b.wait_event, '-') || ': ' || left(b.query, 60), ' ; ')
                       FROM pg_stat_activity b WHERE b.pid = ANY(pg_blocking_pids(a.pid))) AS blockers
               FROM pg_stat_activity a
              WHERE a.datname = current_database() AND a.wait_event_type = 'Lock'
              ORDER BY 1 DESC LIMIT 1`,
          );
          const ms = Number(rows[0]?.ms ?? 0);
          if (ms > worstWait.ms) worstWait = { ms, blockers: String(rows[0]?.blockers).replace(/\s+/g, ' ') };
          await sleep(500);
        }
      })();

      await Promise.all([...clients, canceller, auditor, watcher]);
      console.log(`C14 maior espera por trava observada: ${worstWait.ms} ms (${worstWait.blockers || 'nenhuma'})`);
      console.log(`C14 (${DURATION_MS / 1000} s): ${JSON.stringify(stats)}`);
      // inclui 40P01 (deadlock) e 55P03/57014 que a nova tentativa não tenha absorvido
      expect(errors).toEqual([]);
      expect(violations).toEqual([]);
      expect(await databaseDeadlocks(app.db)).toBe(0);
      expect(await auditViolations(app.db)).toEqual({});
      for (const key of ['compra parceiro', 'compra vitrine', 'sold_out', 'event_not_available', 'check-in', 'edição', 'cancelamento']) {
        expect(stats[key] ?? 0, key).toBeGreaterThan(0);
      }
    } finally {
      await app.close();
    }
  });
});
