import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { login, register } from '../../src/modules/accounts/api.ts';
import { updateEvent } from '../../src/modules/events/api.ts';
import {
  findByCode,
  getTicket,
  listByParticipant,
  markCheckedIn,
  purchase,
  seatsFor,
  summary,
} from '../../src/modules/tickets/api.ts';
import { RESOLVE_BATCH, resolvePending } from '../../src/modules/tickets/domain/resolve.ts';
import { applyResolution, cancelOpenTickets, checkInTicket } from '../../src/modules/tickets/domain/transitions.ts';
import { burst, fulfilled } from '../support/burst.ts';
import { randomSuffix } from '../support/fixture-modules.ts';
import {
  auditViolations,
  buildTicketsApp,
  buyAsPartner,
  cancel,
  card,
  directCounts,
  directOccupied,
  forceDue,
  holdTransaction,
  mustBuy,
  mustBuyConfirmed,
  newEvent,
  recordStatusChanges,
  sleep,
  statusOf,
  waitForStatus,
  type TicketsApp,
} from '../support/f03-tickets.ts';

let app: TicketsApp;
let changesOf: (ids: string[]) => Promise<string[]>;

beforeAll(async () => {
  app = await buildTicketsApp();
  changesOf = await recordStatusChanges(app.db);
});
afterAll(async () => {
  try {
    expect(await auditViolations(app.db)).toEqual({});
  } finally {
    await app.close();
  }
});

const ticketCount = async () =>
  Number((await app.db.query<{ n: number }>('SELECT count(*) AS n FROM tickets')).rows[0]?.n);
const authorizationCount = async () =>
  Number((await app.db.query<{ n: number }>('SELECT count(*) AS n FROM gateway_authorizations')).rows[0]?.n);

describe('F03 compra e vagas', () => {
  it('F03-A03 e A24: pendente e confirmado ocupam; vagas em lote batem com R05 logo após a resposta', async () => {
    const full = await newEvent(app, { capacity: 2 });
    const empty = await newEvent(app, { capacity: 7 });
    const draft = await newEvent(app, { capacity: 3, publish: false });
    const cancelled = await newEvent(app, { capacity: 4 });
    await cancel(app, cancelled.id);
    cancelled.state = 'cancelled';

    await mustBuyConfirmed(app, full.id);
    expect((await seatsFor([full])).get(full.id)).toEqual({ occupied: 1, available: 1 });
    await mustBuy(full.id, '0003');
    // sem espera: a compra só responde depois do commit
    const seats = await seatsFor([full, empty, draft, cancelled]);
    expect(Object.fromEntries(seats)).toEqual({
      [full.id]: { occupied: 2, available: 0 },
      [empty.id]: { occupied: 0, available: 7 },
      [draft.id]: { occupied: 0, available: 3 },
      [cancelled.id]: { occupied: 0, available: 0 },
    });
    expect(await directCounts(app.db, full.id)).toEqual({ confirmed: 1, pending: 1 });
    expect((await seatsFor([])).size).toBe(0);
  });

  it('F03-A04 e A05: o gateway aprova (confirmed) e recusa (declined), e a recusa libera a vaga', async () => {
    const event = await newEvent(app, { capacity: 2 });
    const approved = await mustBuy(event.id, '0001');
    const declined = await mustBuy(event.id, '0002');
    expect((await seatsFor([event])).get(event.id)?.available).toBe(0);
    expect(await buyAsPartner(event.id)).toEqual({ ok: false, error: 'sold_out' });
    await forceDue(app.db, approved.ticketId, declined.ticketId);
    await waitForStatus(app.db, approved.ticketId, 'confirmed');
    await waitForStatus(app.db, declined.ticketId, 'declined');
    expect((await seatsFor([event])).get(event.id)).toEqual({ occupied: 1, available: 1 });
    await expect(mustBuy(event.id)).resolves.toBeDefined();
  });

  it('F03-A06: sem vaga a compra é recusada e nada é criado, nem autorização', async () => {
    const event = await newEvent(app, { capacity: 1 });
    await mustBuy(event.id);
    const before = [await ticketCount(), await authorizationCount()];
    expect(await buyAsPartner(event.id)).toEqual({ ok: false, error: 'sold_out' });
    expect([await ticketCount(), await authorizationCount()]).toEqual(before);
    expect(await directOccupied(app.db, event.id)).toBe(1);
  });

  it('F03-A10, XC-F03-F02.1 e F02.2: rascunho, cancelado, inexistente e id hostil são indisponíveis', async () => {
    const draft = await newEvent(app, { publish: false });
    const cancelled = await newEvent(app);
    await cancel(app, cancelled.id);
    const before = [await ticketCount(), await authorizationCount()];
    for (const id of [draft.id, cancelled.id, 'evt_naoexiste0', '', 'evt_\u0000', "x' OR '1'='1"]) {
      expect(await buyAsPartner(id), JSON.stringify(id)).toEqual({ ok: false, error: 'event_not_available' });
    }
    expect([await ticketCount(), await authorizationCount()]).toEqual(before);
  });

  it('XC-F03-F02.1: preço e lotação usados são os de F02, e o valor pago não muda depois (F03-A09)', async () => {
    const event = await newEvent(app, { capacity: 2, price: '100,00' });
    const first = await mustBuyConfirmed(app, event.id);
    const edited = await updateEvent(app.organizerId, event.id, { price: '150,00', capacity: 3 });
    expect(edited.ok).toBe(true);
    const second = await mustBuyConfirmed(app, event.id);
    await mustBuy(event.id, '0003');
    expect(await buyAsPartner(event.id)).toEqual({ ok: false, error: 'sold_out' });
    expect((await getTicket(first.ticketId))?.paidCents).toBe(10000);
    expect((await getTicket(second.ticketId))?.paidCents).toBe(15000);
    expect((await summary(event.id)).confirmedPaidCents).toBe(25000);
    // R03 com o leitor real: não dá para reduzir abaixo das ocupadas
    expect(await updateEvent(app.organizerId, event.id, { capacity: 2 })).toEqual({
      ok: false,
      error: 'capacity_below_occupied',
    });
    expect((await updateEvent(app.organizerId, event.id, { capacity: 3 })).ok).toBe(true);
  });

  it('F03-A11: cartão sem 16 dígitos é recusado antes de qualquer consulta, nos dois canais', async () => {
    const event = await newEvent(app, { capacity: 1 });
    // a linha do evento está travada: se a compra consultasse o evento, ficaria esperando
    const held = await holdTransaction(app.db, (tx) =>
      tx.query('SELECT id FROM events WHERE id = $1 FOR UPDATE', [event.id]),
    );
    try {
      for (const cardNumber of ['400000000000001', '40000000000000011', '400000000000000a', '']) {
        const started = performance.now();
        expect(
          await purchase({ channel: 'partner', buyerEmail: 'a@x.com', eventId: event.id, cardNumber }),
        ).toEqual({ ok: false, error: 'invalid_card' });
        expect(
          await purchase({ channel: 'storefront', participantId: app.participantId, eventId: event.id, cardNumber }),
        ).toEqual({ ok: false, error: 'invalid_card' });
        expect(performance.now() - started).toBeLessThan(1_000);
      }
      // inclusive em evento inexistente: o cartão vem primeiro
      expect(await buyAsPartner('evt_naoexiste0', 'abc')).toEqual({ ok: false, error: 'invalid_card' });
    } finally {
      await held.rollback();
    }
    expect(await directOccupied(app.db, event.id)).toBe(0);
  });

  it('combinação inválida de canal e comprador lança e não cria nada', async () => {
    const event = await newEvent(app);
    const bad = { channel: 'partner', participantId: app.participantId, eventId: event.id, cardNumber: card('0001') };
    await expect(purchase(bad as never)).rejects.toThrow(/combinação inválida/);
    expect(await directOccupied(app.db, event.id)).toBe(0);
  });

  it('F03-A16: consulta por id traz id, código, evento, status e checkedIn; desconhecido é nulo', async () => {
    const event = await newEvent(app);
    const receipt = await mustBuy(event.id);
    expect(await getTicket(receipt.ticketId)).toMatchObject({
      id: receipt.ticketId,
      code: receipt.code,
      eventId: event.id,
      status: 'pending',
      checkedIn: false,
      channel: 'partner',
      participantId: null,
    });
    expect(receipt.ticketId).toMatch(/^tkt_[a-z0-9]{10}$/);
    expect(receipt.code).toMatch(/^[A-Z0-9]{8}$/);
    expect(await getTicket('tkt_naoexiste0')).toBeNull();
    expect(await getTicket('tkt_\u0000')).toBeNull();
  });

  it('findByCode distingue o evento: código de outro evento e inexistente dão o mesmo nulo', async () => {
    const [a, b] = [await newEvent(app), await newEvent(app)];
    const receipt = await mustBuy(a.id);
    expect((await findByCode(a.id, receipt.code))?.id).toBe(receipt.ticketId);
    expect(await findByCode(b.id, receipt.code)).toBeNull();
    expect(await findByCode(a.id, 'ZZZZZZZZ')).toBeNull();
    expect(await findByCode(a.id, 'ZZ\u0000')).toBeNull();
  });

  it('F03-A23 e XC-F03-F01: o ingresso é da conta; e-mail igual em canal sem conta não vincula', async () => {
    const email = `ana-${randomSuffix()}@example.com`;
    const ids: string[] = [];
    for (const mail of [email, `bia-${randomSuffix()}@example.com`]) {
      const created = await register({ name: 'Pessoa', email: mail, password: 'senha-de-teste-1' });
      if (!created.ok) throw new Error(created.error);
      const session = await login({ email: mail, password: 'senha-de-teste-1' });
      if (!session.ok) throw new Error(session.error);
      ids.push(session.value.userId);
    }
    const [ana, bia] = ids as [string, string];
    const event = await newEvent(app, { capacity: 10 });
    const mine = async (participantId: string) => {
      const r = await purchase({ channel: 'storefront', participantId, eventId: event.id, cardNumber: card('0001') });
      if (!r.ok) throw new Error(r.error);
      return r.value.ticketId;
    };
    const ana1 = await mine(ana);
    const bia1 = await mine(bia);
    await sleep(5);
    const ana2 = await mine(ana);
    const partner = await purchase({ channel: 'partner', buyerEmail: email, eventId: event.id, cardNumber: card('0001') });
    expect(partner.ok).toBe(true);
    expect((await listByParticipant(ana)).map((t) => t.id)).toEqual([ana2, ana1]); // mais recentes primeiro
    expect((await listByParticipant(bia)).map((t) => t.id)).toEqual([bia1]);
    expect((await listByParticipant(ana))[0]).toMatchObject({ participantId: ana, channel: 'storefront' });
    expect(await listByParticipant('usr_ninguem000')).toEqual([]);
  });
});

describe('F03 check-in e contagens', () => {
  it('F03-A17: duas marcações do mesmo ingresso confirmado: uma entra, a outra é "já utilizado"', async () => {
    const event = await newEvent(app);
    const { ticketId } = await mustBuyConfirmed(app, event.id);
    expect(await markCheckedIn(event.id, ticketId)).toEqual({ ok: true, value: { ticketId } });
    expect(await markCheckedIn(event.id, ticketId)).toEqual({ ok: false, error: 'already_used' });
    expect((await getTicket(ticketId))?.checkedIn).toBe(true);
    const other = await newEvent(app);
    expect(await markCheckedIn(other.id, ticketId)).toEqual({ ok: false, error: 'ticket_not_found' });
    expect(await markCheckedIn(event.id, 'tkt_naoexiste0')).toEqual({ ok: false, error: 'ticket_not_found' });
    // estornado depois de usado: a marca fica e a resposta passa a ser "não confirmado"
    await cancel(app, event.id);
    expect(await getTicket(ticketId)).toMatchObject({ status: 'refunded', checkedIn: true });
    expect(await markCheckedIn(event.id, ticketId)).toEqual({ ok: false, error: 'not_confirmed' });
  });

  it('F03-A20: contagem por status, check-ins só de confirmados e soma paga em uma leitura', async () => {
    const event = await newEvent(app, { capacity: 20, price: '10,00' });
    const a = await mustBuyConfirmed(app, event.id);
    await mustBuyConfirmed(app, event.id);
    await markCheckedIn(event.id, a.ticketId);
    const declined = await mustBuy(event.id, '0002');
    await forceDue(app.db, declined.ticketId);
    await waitForStatus(app.db, declined.ticketId, 'declined');
    await mustBuy(event.id, '0003');
    expect(await summary(event.id)).toEqual({
      byStatus: { pending: 1, confirmed: 2, declined: 1, cancelled: 0, refunded: 0 },
      checkedInConfirmed: 1,
      confirmedPaidCents: 2000,
      occupied: 3,
    });
    await cancel(app, event.id);
    expect(await summary(event.id)).toEqual({
      byStatus: { pending: 0, confirmed: 0, declined: 1, cancelled: 1, refunded: 2 },
      checkedInConfirmed: 0,
      confirmedPaidCents: 0,
      occupied: 0,
    });
    expect((await summary('evt_naoexiste0')).occupied).toBe(0);
  });
});

describe('F03-A18, A21: matriz de transições (estados.md §2)', () => {
  const STATES = ['pending', 'confirmed', 'declined', 'cancelled', 'refunded'] as const;

  /** Um ingresso levado a cada estado de origem pelos caminhos do produto. */
  async function ticketIn(state: (typeof STATES)[number]) {
    const event = await newEvent(app);
    const { ticketId } = await mustBuy(event.id, '0003');
    await app.db.tx(async (tx) => {
      if (state === 'confirmed' || state === 'refunded') await applyResolution(tx, ticketId, 'confirmed');
      if (state === 'declined') await applyResolution(tx, ticketId, 'declined');
      if (state === 'cancelled' || state === 'refunded') await cancelOpenTickets(tx, event.id);
    });
    // `cancelled` e `refunded` só existem em evento cancelado (A5): cancela o evento de verdade
    if (state === 'cancelled' || state === 'refunded') await cancel(app, event.id);
    expect(await statusOf(app.db, ticketId)).toBe(state);
    return { eventId: event.id, ticketId };
  }

  const operations = {
    'resolve confirmed': { apply: (e: string, t: string) => app.db.tx((tx) => applyResolution(tx, t, 'confirmed')), table: { pending: 'confirmed' } },
    'resolve declined': { apply: (e: string, t: string) => app.db.tx((tx) => applyResolution(tx, t, 'declined')), table: { pending: 'declined' } },
    'cancel hook': { apply: (e: string) => cancel(app, e), table: { pending: 'cancelled', confirmed: 'refunded' } },
    'check-in': { apply: (e: string, t: string) => checkInTicket(app.db, e, t), table: {} },
  } as const;

  for (const [name, operation] of Object.entries(operations)) {
    it(`${name}: só muda o que a tabela permite`, async () => {
      for (const state of STATES) {
        const { eventId, ticketId } = await ticketIn(state);
        const before = (await app.db.query('SELECT * FROM tickets WHERE id = $1', [ticketId])).rows[0];
        const eventCancelled = state === 'cancelled' || state === 'refunded';
        if (name === 'cancel hook' && eventCancelled) {
          // o evento já está cancelado: o tratador é chamado direto
          await app.db.tx((tx) => cancelOpenTickets(tx, eventId));
        } else {
          await operation.apply(eventId, ticketId);
        }
        const after = (await app.db.query('SELECT * FROM tickets WHERE id = $1', [ticketId])).rows[0];
        const expected = (operation.table as Record<string, string>)[state] ?? state;
        expect(after?.status, `${name} sobre ${state}`).toBe(expected);
        if (name === 'check-in') {
          expect(after?.checked_in).toBe(state === 'confirmed');
          if (state !== 'confirmed') expect(after).toEqual(before);
        } else if (expected === state) {
          expect(after).toEqual(before); // linha intacta
        }
        expect([after?.paid_cents, after?.code]).toEqual([before?.paid_cents, before?.code]);
      }
    });
  }

  it('F03-A21: resposta repetida tem um só efeito; contraditória não muda a primeira', async () => {
    const event = await newEvent(app);
    const { ticketId } = await mustBuy(event.id, '0001');
    const results: boolean[] = [];
    for (const status of ['confirmed', 'confirmed', 'declined'] as const) {
      results.push(await app.db.tx((tx) => applyResolution(tx, ticketId, status)));
    }
    expect(results).toEqual([true, false, false]);
    // o gateway "responde de novo" com a autorização vencida: o laço não acha pendente
    await forceDue(app.db, ticketId);
    await resolvePending(app.db);
    expect(await statusOf(app.db, ticketId)).toBe('confirmed');
    expect(await changesOf([ticketId])).toEqual([`${ticketId}:pending>confirmed`]);
  });
});

describe('F03 laço de resolução', () => {
  it('cursor: mais de um lote de pendentes lentos não esconde o vencido de maior id (laço de fundo)', async () => {
    const event = await newEvent(app, { capacity: 300 });
    const bought = fulfilled(await burst(RESOLVE_BATCH + 20, () => mustBuy(event.id, '0003')));
    expect(bought).toHaveLength(RESOLVE_BATCH + 20);
    const last = bought.map((r) => r.ticketId).sort().at(-1) as string;
    await forceDue(app.db, last);
    await waitForStatus(app.db, last, 'confirmed', 3_000); // só o laço de fundo age aqui
    expect(await directCounts(app.db, event.id)).toEqual({ pending: RESOLVE_BATCH + 19, confirmed: 1 });
  });

  it('erro em um lote não impede os lotes seguintes e é relançado', async () => {
    const event = await newEvent(app, { capacity: 20 });
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) ids.push((await mustBuy(event.id, '0001')).ticketId);
    ids.sort();
    const poisoned = ids[0] as string;
    // ids[1] pode cair no mesmo lote de 2 do envenenado; ids[2] em diante, nunca
    const healthy = ids.slice(2);
    // A sequência não é desfeita pelo rollback: conta quantas vezes o lote envenenado falhou.
    await app.db.query(`CREATE SEQUENCE test_poison_hits;
      CREATE FUNCTION test_poison() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF OLD.id = '${poisoned}' THEN PERFORM nextval('test_poison_hits'); RAISE EXCEPTION 'linha envenenada'; END IF;
      RETURN NEW; END $$;
      CREATE TRIGGER test_poison BEFORE UPDATE ON tickets FOR EACH ROW EXECUTE FUNCTION test_poison()`);
    const hits = async () =>
      Number((await app.db.query<{ n: number }>('SELECT CASE WHEN is_called THEN last_value ELSE 0 END AS n FROM test_poison_hits')).rows[0]?.n);
    const statuses = (list: string[]) => Promise.all(list.map((id) => statusOf(app.db, id)));
    const removePoison = () =>
      app.db.query(`DROP TRIGGER IF EXISTS test_poison ON tickets; DROP FUNCTION IF EXISTS test_poison();
        DROP SEQUENCE IF EXISTS test_poison_hits`);
    let stopped = false;
    try {
      // 1. Uma única passada, sem o laço de fundo (app desligado): com ele no ar, o SKIP LOCKED
      //    faz a passada pular as linhas que ele trava, e o resultado dependeria de quem chega antes.
      await app.stop();
      stopped = true;
      await forceDue(app.db, ...ids);
      await expect(resolvePending(app.db, 2)).rejects.toThrow(/envenenada/);
      expect(await statuses(healthy)).toEqual(healthy.map(() => 'confirmed'));
      expect(await statusOf(app.db, poisoned)).toBe('pending');
      expect(await hits()).toBe(1);

      // 2. Com o app de volta, o laço de fundo falha, registra e volta a tentar (não morre).
      await app.restart();
      stopped = false;
      const deadline = performance.now() + 30_000;
      while ((await hits()) < 3) {
        if (performance.now() > deadline) throw new Error('o laço de fundo não voltou a tentar');
        await sleep(20);
      }
      expect(await statusOf(app.db, poisoned)).toBe('pending');

      // 3. Sem a causa, o MESMO laço, no ar durante as falhas, recupera: nada é reiniciado aqui.
      await removePoison();
      await waitForStatus(app.db, poisoned, 'confirmed', 30_000);
    } finally {
      // só limpeza: depois de uma asserção reprovada, o arquivo segue sem gatilho e com o app no ar
      await removePoison();
      if (stopped) await app.restart();
    }
  });
});
