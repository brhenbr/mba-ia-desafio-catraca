/**
 * F09 pela tela, com a aplicação inteira e banco próprio (F09-A01 a A08, XC-F09-F03 e F05).
 * O oráculo é SQL direto e a consulta ingresso a ingresso, nunca `summary`. A corrida usa uma
 * transação retida pelo teste como barreira; nenhuma espera por tempo ordena a concorrência.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelEvent, updateEvent } from '../../src/modules/events/api.ts';
import { getDashboard } from '../../src/modules/dashboard/api.ts';
import { getTicket, markCheckedIn, purchase, type TicketView } from '../../src/modules/tickets/api.ts';
import { HOST, ORIGIN, sectionIds, seedPeople, shape, testIds, type Person } from '../support/f05-manage.ts';
import {
  buildTicketsApp,
  cancel,
  card,
  forceDue,
  holdTransaction,
  mustBuy,
  mustBuyConfirmed,
  newEvent,
  sleep,
  waitForStatus,
  type TicketsApp,
} from '../support/f03-tickets.ts';

let app: TicketsApp;
let a: Person;
let b: Person;
let participant: Person;
beforeAll(async () => {
  app = await buildTicketsApp();
  ({ a, b, participant } = await seedPeople());
  expect(a.id).toBe(app.organizerId);
});
afterAll(async () => {
  await app.close();
});

function request(url: string, who?: Person, method: 'GET' | 'POST' = 'GET') {
  return app.built.app.inject({
    method,
    url,
    headers: { host: HOST, origin: ORIGIN, ...(who ? { cookie: who.cookie } : {}) },
  });
}

const manageUrl = (eventId: string) => `/manage/events/${eventId}`;

const IDS = ['confirmed', 'pending', 'checkins', 'seats', 'revenue', 'refunded'] as const;

/** Os seis textos da página do dono, na ordem de `IDS`; cada marcador aparece uma só vez. */
function numbers(page: string): string[] {
  return IDS.map((id) => {
    const found = testIds(page, `dashboard-${id}`);
    expect(found, id).toHaveLength(1);
    return found[0] as string;
  });
}

async function panel(eventId: string, url = manageUrl(eventId)): Promise<string[]> {
  const res = await request(url, a);
  expect(res.statusCode).toBe(200);
  return numbers(res.payload);
}

async function setPrice(eventId: string, price: string): Promise<void> {
  const result = await updateEvent(app.organizerId, eventId, { price });
  if (!result.ok) throw new Error(result.error);
}

async function checkIn(eventId: string, ticketId: string): Promise<void> {
  expect((await markCheckedIn(eventId, ticketId)).ok).toBe(true);
}

async function buyAtStorefront(eventId: string): Promise<{ ticketId: string }> {
  const result = await purchase({ channel: 'storefront', participantId: app.participantId, eventId, cardNumber: card('0001') });
  if (!result.ok) throw new Error(result.error);
  await forceDue(app.db, result.value.ticketId);
  await waitForStatus(app.db, result.value.ticketId, 'confirmed');
  return result.value;
}

/** Oráculo 1: SQL direto. Oráculo 2: cada ingresso consultado por id. Os dois têm de bater. */
async function expected(eventId: string, ticketIds: string[]): Promise<string[]> {
  const { rows } = await app.db.query<{ capacity: number; state: string }>(
    'SELECT capacity, state FROM events WHERE id = $1',
    [eventId],
  );
  const { capacity, state } = rows[0] as { capacity: number; state: string };
  const direct = (
    await app.db.query<{ status: string; checked_in: boolean; paid_cents: number; channel: string }>(
      'SELECT status, checked_in, paid_cents, channel FROM tickets WHERE event_id = $1',
      [eventId],
    )
  ).rows;
  const one: TicketView[] = [];
  for (const id of ticketIds) one.push((await getTicket(id)) as TicketView);
  const count = <T>(list: T[], keep: (t: T) => boolean) => list.filter(keep).length;
  const compute = (list: Array<{ status: string; checked: boolean; paid: number }>) => {
    const occupied = count(list, (t) => t.status === 'pending' || t.status === 'confirmed');
    const cents = list.filter((t) => t.status === 'confirmed').reduce((sum, t) => sum + t.paid, 0);
    return [
      String(count(list, (t) => t.status === 'confirmed')),
      String(count(list, (t) => t.status === 'pending')),
      String(count(list, (t) => t.status === 'confirmed' && t.checked)),
      String(state === 'cancelled' ? 0 : capacity - occupied),
      `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`,
      String(count(list, (t) => t.status === 'refunded')),
    ];
  };
  const bySql = compute(direct.map((t) => ({ status: t.status, checked: t.checked_in, paid: Number(t.paid_cents) })));
  const byTicket = compute(one.map((t) => ({ status: t.status, checked: t.checkedIn, paid: t.paidCents })));
  expect(byTicket).toEqual(bySql);
  return bySql;
}

describe('os seis números pela tela (R12)', () => {
  it('A01 e A02: cenário do passo 9, com o preço de cada compra; check-in não tira de Confirmados', async () => {
    const event = await newEvent(app, { capacity: 3, price: '100,00' });
    const first = await mustBuyConfirmed(app, event.id);
    const second = await mustBuyConfirmed(app, event.id);
    await setPrice(event.id, '150,00');
    const third = await mustBuyConfirmed(app, event.id);
    const ids = [first.ticketId, second.ticketId, third.ticketId];

    expect(await panel(event.id)).toEqual(['3', '0', '0', '0', 'R$ 350,00', '0']);
    expect(await panel(event.id)).toEqual(await expected(event.id, ids));
    await checkIn(event.id, first.ticketId);
    expect(await panel(event.id)).toEqual(['3', '0', '1', '0', 'R$ 350,00', '0']);
    expect(await panel(event.id)).toEqual(await expected(event.id, ids));
  });

  it('XC-F09-F03, A03 a A07: todos os status e os dois canais, antes e depois do cancelamento', async () => {
    const event = await newEvent(app, { capacity: 6, price: '100,00' });
    const partner = await mustBuyConfirmed(app, event.id);
    await setPrice(event.id, '150,00');
    const store = await buyAtStorefront(event.id);
    await setPrice(event.id, '999,99'); // a receita não usa o preço vigente
    const pending = await mustBuy(event.id, '0003');
    const declined = await mustBuy(event.id, '0002');
    await forceDue(app.db, declined.ticketId);
    await waitForStatus(app.db, declined.ticketId, 'declined');
    await checkIn(event.id, store.ticketId);
    const ids = [partner, store, pending, declined].map((t) => t.ticketId);
    expect((await app.db.query('SELECT DISTINCT channel FROM tickets WHERE event_id = $1 ORDER BY channel', [event.id])).rows)
      .toEqual([{ channel: 'partner' }, { channel: 'storefront' }]);

    const before = await panel(event.id);
    expect(before).toEqual(['2', '1', '1', '3', 'R$ 250,00', '0']);
    expect(before).toEqual(await expected(event.id, ids));
    // O endereço da própria seção mostra os mesmos números.
    expect(await panel(event.id, `${manageUrl(event.id)}/dashboard`)).toEqual(before);

    await cancel(app, event.id);
    // O pendente vira cancelado e o confirmado com check-in vira estornado.
    const after = await panel(event.id);
    expect(after).toEqual(['0', '0', '0', '0', 'R$ 0,00', '2']);
    expect(after).toEqual(await expected(event.id, ids));
    expect((await getTicket(store.ticketId))?.checkedIn).toBe(true);
  });

  it('rascunho: seção presente, antes das demais, com zeros e a lotação disponível', async () => {
    const event = await newEvent(app, { capacity: 7, publish: false });
    const res = await request(manageUrl(event.id), a);
    expect(sectionIds(res.payload)[0]).toBe('dashboard');
    expect(numbers(res.payload)).toEqual(['0', '0', '0', '7', 'R$ 0,00', '0']);
  });
});

describe('A08 e XC-F09-F05: a guarda é a de F05', () => {
  it('outro organizador e participante recebem o 404 de rota desconhecida; visitante vai ao login', async () => {
    const event = await newEvent(app, { capacity: 4 });
    await mustBuyConfirmed(app, event.id);
    for (const who of [b, participant]) {
      const unknown = shape(await request('/rota-que-nao-existe', who));
      for (const id of [event.id, 'evt_zzzzzzzzzz']) {
        for (const url of [manageUrl(id), `${manageUrl(id)}/dashboard`]) {
          expect(shape(await request(url, who)), url).toEqual(unknown);
        }
      }
      expect(unknown.body).not.toContain('dashboard');
    }
    for (const url of [manageUrl(event.id), `${manageUrl(event.id)}/dashboard`]) {
      const res = await request(url);
      expect(res.statusCode).toBe(303);
      expect(res.headers.location).toBe(`/login?next=${encodeURIComponent(url)}`);
      expect(res.payload).not.toContain('dashboard-');
    }
    // A seção é só leitura.
    expect((await request(`${manageUrl(event.id)}/dashboard`, a, 'POST')).statusCode).toBe(404);
    // A operação confere o dono mesmo sem a guarda da tela.
    for (const actor of [b.id, participant.id, '']) {
      expect(await getDashboard(actor, event.id)).toEqual({ ok: false, error: 'not_found' });
    }
  });
});

describe('A07: um só instantâneo', () => {
  it('cancelamento comitado entre a leitura do evento e a dos ingressos não mistura antes e depois', async () => {
    const event = await newEvent(app, { capacity: 5, price: '100,00' });
    await mustBuyConfirmed(app, event.id);
    await mustBuy(event.id, '0003');
    // Barreira: a tabela de ingressos fica travada; o painel lê o evento e para na leitura de
    // ingressos. A mesma transação cancela o evento e comita.
    const hold = await holdTransaction(app.db, async (tx) => {
      await tx.query('LOCK TABLE tickets IN ACCESS EXCLUSIVE MODE');
      const result = await cancelEvent(app.organizerId, event.id, tx);
      if (!result.ok) throw new Error(result.error);
    });
    let reading: ReturnType<typeof getDashboard> | undefined;
    try {
      reading = getDashboard(app.organizerId, event.id);
      let settled = false;
      void reading.then(() => (settled = true), () => (settled = true));
      const start = performance.now();
      for (;;) {
        // Só a leitura do painel: o laço de resolução também para na mesma trava.
        const { rows } = await app.db.query<{ n: number }>(
          `SELECT count(*) AS n FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
              AND query LIKE '%FILTER (WHERE status = %'`,
        );
        if (Number(rows[0]?.n) === 1) break;
        if (settled) throw new Error('a leitura terminou sem esperar a trava');
        if (performance.now() - start > 4_000) throw new Error('não vi a leitura do painel parada');
        await sleep(10); // intervalo de sondagem: a ordem vem da condição acima
      }
    } finally {
      await hold.commit();
    }
    // Tudo de antes do cancelamento (com READ COMMITTED sairiam 5 vagas e nenhum ingresso).
    expect(await reading).toEqual({
      ok: true,
      value: { confirmed: 1, pending: 1, checkedIn: 0, seatsAvailable: 3, revenueCents: 10_000, refunded: 0 },
    });
    expect(await panel(event.id)).toEqual(['0', '0', '0', '0', 'R$ 0,00', '1']);
  });
});
