/**
 * F06-A03 e A08 com os atrasos reais do gateway: o status final aparece em "Meus ingressos" em até
 * 5 s da resposta da compra, só recarregando a página. Medição válida só com relógio estável.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTicketsApp, newEvent, sleep, type TicketsApp } from '../support/f03-tickets.ts';
import { measureWithStableClock } from '../support/f03-clock.ts';
import { buyOnScreen, myTickets, signUp } from '../support/f06-storefront.ts';

const DEADLINE_MS = 5_000;

let app: TicketsApp;
beforeAll(async () => {
  app = await buildTicketsApp({ delays: 'real' });
});
afterAll(async () => {
  await app.close();
});

describe('F06-A03 e A08 em tempo real', () => {
  it.each([
    ['0001', 'confirmado'],
    ['0002', 'recusado'],
  ])('cartão final %s aparece como %s em até 5 s', async (last4, label) => {
    await measureWithStableClock(`F06 tempo real ${last4}`, async () => {
      const event = await newEvent(app);
      const person = await signUp(app);
      await buyOnScreen(app, person, event.id, last4);
      const answered = performance.now();
      expect((await myTickets(app, person)).map((t) => t.status)).toEqual(['pendente']);
      let status = 'pendente';
      while (status === 'pendente' && performance.now() - answered < DEADLINE_MS) {
        await sleep(250);
        status = (await myTickets(app, person))[0]?.status as string;
      }
      expect(status).toBe(label);
      console.log(`F06 ${last4}: "${status}" em ${Math.round(performance.now() - answered)} ms`);
    });
  });
});
