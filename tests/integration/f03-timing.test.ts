// Prazos de R08 e R11 e retomada após reinício.
// Rápido: atrasos curtos fixados. Completo: modo padrão, atrasos reais (5, 10, 30 e 45 s).
// Origem de cada prazo: a resposta da compra ou do cancelamento (PRD §7), relógio único do teste.
import { describe, expect, it } from 'vitest';
import { seatsFor } from '../../src/modules/tickets/api.ts';
import { measureWithStableClock, startClockWindow } from '../support/f03-clock.ts';
import { gateLevel } from '../support/gate-level.ts';
import {
  auditViolations,
  buildTicketsApp,
  buyAsPartner,
  cancel,
  directCounts,
  mustBuy,
  newEvent,
  sleep,
  statusOf,
  waitForStatus,
  type TicketsApp,
} from '../support/f03-tickets.ts';

const full = gateLevel() === 'full';

async function withApp<T>(opts: Parameters<typeof buildTicketsApp>[0], fn: (app: TicketsApp) => Promise<T>) {
  const app = await buildTicketsApp(opts);
  try {
    const value = await fn(app);
    expect(await auditViolations(app.db)).toEqual({});
    return value;
  } finally {
    await app.close();
  }
}

describe('F03 atrasos curtos (perfil de teste)', () => {
  it('F03-A13: com o gateway respondendo de verdade depois do cancelamento, nada muda', async () => {
    await withApp({ delays: { '0003': 1_200, '0004': 1_200 } }, async (app) => {
      const event = await newEvent(app);
      const approved = await mustBuy(event.id, '0003');
      const declined = await mustBuy(event.id, '0004');
      await cancel(app, event.id);
      await sleep(2_400); // duas vezes o atraso
      expect(await directCounts(app.db, event.id)).toEqual({ cancelled: 2 });
      expect([await statusOf(app.db, approved.ticketId), await statusOf(app.db, declined.ticketId)]).toEqual(['cancelled', 'cancelled']);
    });
  });

  it('F03-A19 e C13: pendentes sobrevivem ao reinício do app e são resolvidos depois', async () => {
    await withApp({ delays: { '0001': 1_500, '0004': 2_500 } }, async (app) => {
      const event = await newEvent(app);
      const window = startClockWindow();
      const approved = await mustBuy(event.id, '0001');
      const declined = await mustBuy(event.id, '0004');
      await app.restart();
      if (window.elapsed() < 1_000) expect(await statusOf(app.db, declined.ticketId)).toBe('pending');
      await waitForStatus(app.db, approved.ticketId, 'confirmed', 8_000);
      await waitForStatus(app.db, declined.ticketId, 'declined', 8_000);
    });
  });

  it('F03-A19: resposta que venceu com o app desligado é aplicada ao subir', async () => {
    await withApp({}, async (app) => {
      const event = await newEvent(app);
      const { ticketId } = await mustBuy(event.id, '0001');
      await app.stop();
      await app.db.query(`UPDATE gateway_authorizations SET due_at = '-infinity'`);
      expect(await statusOf(app.db, ticketId)).toBe('pending');
      await app.restart();
      await waitForStatus(app.db, ticketId, 'confirmed', 3_000);
    });
  });
});

describe.runIf(full)('F03 tempo real: modo padrão, atrasos do gateway sem configuração', () => {
  it('XC-F03-F04.1 e .2: 0001 confirmado e 0002 recusado (vaga liberada) em até 5 s', { timeout: 60_000 }, async () => {
    await withApp({ profile: 'default', delays: 'real' }, (app) =>
      measureWithStableClock('XC-F03-F04.1/.2', async () => {
        const open = await newEvent(app);
        const lot = await newEvent(app, { capacity: 1 });
        const approved = await mustBuy(open.id, '0001');
        const first = startClockWindow();
        const declined = await mustBuy(lot.id, '0002');
        const second = startClockWindow();
        expect(await buyAsPartner(lot.id)).toEqual({ ok: false, error: 'sold_out' });
        const [a, b] = await Promise.all([
          waitForStatus(app.db, approved.ticketId, 'confirmed', 5_000).then(() => first.elapsed()),
          waitForStatus(app.db, declined.ticketId, 'declined', 5_000).then(() => second.elapsed()),
        ]);
        expect(a).toBeLessThanOrEqual(5_000);
        expect(b).toBeLessThanOrEqual(5_000);
        expect((await seatsFor([lot])).get(lot.id)).toEqual({ occupied: 0, available: 1 });
        console.log(`XC-F03-F04: 0001 confirmado em ${Math.round(a)} ms; 0002 recusado em ${Math.round(b)} ms`);
      }),
    );
  });

  it('F03-A12, A13, A19 e XC-F03-F04.3: cancelamento, resposta tardia aos 45 s e reinício aos 10 s', { timeout: 200_000 }, async () => {
    await withApp({ profile: 'default', delays: 'real' }, (app) =>
      measureWithStableClock('F03-A12/A13/A19', async () => {
        const toCancel = await newEvent(app);
        const survivor = await newEvent(app);
        // A19: ficam pendentes e atravessam o reinício
        const slowDeclined = await mustBuy(survivor.id, '0004');
        const fastApproved = await mustBuy(survivor.id, '0001');
        const clock = startClockWindow(); // origem: respostas das compras (todas em milissegundos)
        const until = (ms: number) => sleep(Math.max(0, ms - clock.elapsed()));
        // A12 e A13: 1 confirmado, mais um aprovado e um recusado lentos
        const confirmed = await mustBuy(toCancel.id, '0001');
        const lateApproved = await mustBuy(toCancel.id, '0003');
        const lateDeclined = await mustBuy(toCancel.id, '0004');
        await waitForStatus(app.db, confirmed.ticketId, 'confirmed', 5_000);

        await cancel(app, toCancel.id);
        const cancelled = startClockWindow();
        await waitForStatus(app.db, confirmed.ticketId, 'refunded', 10_000);
        await waitForStatus(app.db, lateApproved.ticketId, 'cancelled', 10_000);
        await waitForStatus(app.db, lateDeclined.ticketId, 'cancelled', 10_000);
        const effectMs = cancelled.elapsed();
        expect(effectMs).toBeLessThanOrEqual(10_000);
        expect((await seatsFor([{ ...toCancel, state: 'cancelled' }])).get(toCancel.id)?.available).toBe(0);
        expect(clock.elapsed(), 'cancelado antes de o gateway responder').toBeLessThan(30_000);

        await until(10_000);
        await app.restart();

        await until(29_500);
        expect(await statusOf(app.db, slowDeclined.ticketId), 'ainda pendente aos 29,5 s').toBe('pending');
        await waitForStatus(app.db, fastApproved.ticketId, 'confirmed', 100);

        await until(45_000);
        expect(await statusOf(app.db, slowDeclined.ticketId), 'recusado até os 45 s').toBe('declined');
        expect(await directCounts(app.db, toCancel.id)).toEqual({ cancelled: 2, refunded: 1 });
        for (const id of [lateApproved.ticketId, lateDeclined.ticketId]) {
          expect(await statusOf(app.db, id)).toBe('cancelled');
        }
        // as autorizações lentas venceram de fato antes da conferência
        const due = await app.db.query<{ n: number }>(
          `SELECT count(*) AS n FROM gateway_authorizations WHERE due_at <= clock_timestamp()`,
        );
        expect(Number(due.rows[0]?.n)).toBe(5);
        console.log(`F03 tempo real: efeito do cancelamento em ${Math.round(effectMs)} ms; conferência aos ${Math.round(clock.elapsed())} ms`);
      }),
    );
  });
});
