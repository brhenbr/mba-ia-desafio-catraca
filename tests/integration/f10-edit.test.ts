/**
 * F10 pela tela, com a aplicação inteira e banco próprio (F10-A01 a A07, XC-F10-F02, F03 e F05).
 * As corridas usam uma transação retida pelo teste como barreira: o envio seguinte só parte depois
 * de o banco mostrar o anterior parado na trava. Nenhuma espera por tempo ordena a concorrência.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelEvent, getEvent, lockEvent, updateEvent } from '../../src/modules/events/api.ts';
import { seatsFor, summary } from '../../src/modules/tickets/api.ts';
import type { Queryable } from '../../src/core/types.ts';
import {
  get,
  hasTestId,
  localDate,
  post,
  sectionIds,
  seedPeople,
  shape,
  testIds,
  type Person,
} from '../support/f05-manage.ts';
import {
  auditViolations,
  buildTicketsApp,
  buyAsPartner,
  cancel,
  directOccupied,
  forceDue,
  holdTransaction,
  mustBuy,
  mustBuyConfirmed,
  newEvent,
  waitForStatus,
  type TicketsApp,
} from '../support/f03-tickets.ts';
import { rounds } from '../support/gate-level.ts';
import { startSampler } from '../support/sampler.ts';
import { inputValues, waitForLockWaiters } from '../support/f10-edit.ts';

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

const manageUrl = (eventId: string) => `/manage/events/${eventId}`;
const editUrl = (eventId: string) => `${manageUrl(eventId)}/eventedit`;
const page = (url: string, who: Person | undefined = a) => get(app.built, url, who);
const edit = (eventId: string, fields: Record<string, string>, who: Person | undefined = a) =>
  post(app.built, editUrl(eventId), who, fields);

/** Envio aceito: 303 para a página do evento. */
async function accepted(eventId: string, fields: Record<string, string>) {
  const res = await edit(eventId, fields);
  expect([res.statusCode, res.headers.location], res.payload).toEqual([303, manageUrl(eventId)]);
}

/** Envio recusado: 422; devolve os textos de `form-error` e a página. */
async function refused(eventId: string, fields: Record<string, string>) {
  const res = await edit(eventId, fields);
  expect(res.statusCode, JSON.stringify(fields)).toBe(422);
  return { errors: testIds(res.payload, 'form-error'), html: res.payload };
}

/** Oráculo: a linha inteira, por SQL direto (inclusive `updated_at`). */
async function row(eventId: string) {
  const { rows } = await app.db.query<Record<string, unknown>>('SELECT * FROM events WHERE id = $1', [eventId]);
  return rows[0] as Record<string, unknown>;
}

const capacityOf = async (eventId: string) => Number((await row(eventId)).capacity);

const below = (n: number) => `A lotação não pode ser menor que as vagas ocupadas (${n})`;
const CANCELLED = 'Evento cancelado: edição indisponível';

describe('a seção na página de gestão (XC-F10-F05, R13)', () => {
  it('o dono vê o formulário com os valores atuais, em rascunho e publicado; reenviá-lo não muda os campos', async () => {
    for (const publish of [false, true]) {
      const event = await newEvent(app, { publish, capacity: 7, price: '1000000,00' });
      const name = `Noite "A" <b>& cia ${event.id}`;
      expect((await updateEvent(a.id, event.id, { name, startsAt: new Date('2031-02-03T23:45:00.000Z') })).ok).toBe(true);
      for (const url of [manageUrl(event.id), editUrl(event.id)]) {
        const res = await page(url);
        expect(res.statusCode).toBe(200);
        const ids = sectionIds(res.payload).filter((id) => ['checkin', 'eventedit', 'example'].includes(id));
        expect(ids).toEqual(['checkin', 'eventedit', 'example']);
        expect(hasTestId(res.payload, 'edit-form')).toBe(true);
        expect(res.payload).toContain(`method="post" action="${editUrl(event.id)}"`);
        expect(res.payload).not.toContain('<b>& cia');
        expect(res.payload).toContain('Vagas ocupadas: 0.');
      }
      const values = inputValues((await page(manageUrl(event.id))).payload, 'edit-form');
      expect(values).toEqual({
        name: `Noite &quot;A&quot; &lt;b&gt;&amp; cia ${event.id}`,
        location: 'Bar do Zé',
        startsAt: '2031-02-03T20:45',
        capacity: '7',
        price: '1000000,00',
      });
      const before = await row(event.id);
      await accepted(event.id, { ...values, name });
      const { updated_at: _a, ...after } = await row(event.id);
      const { updated_at: _b, ...expected } = before;
      expect(after).toEqual(expected);
    }
  });

  it('A07: outro organizador e participante recebem o 404 comum; visitante vai ao login; Origin alheio é 403', async () => {
    const event = await newEvent(app);
    const before = await row(event.id);
    const unknown = shape(await post(app.built, '/rota-que-nao-existe', b, { capacity: '9' }));
    const fields = { name: 'Invadido', capacity: '9', price: '1,00' };
    for (const who of [b, participant]) {
      for (const id of [event.id, 'evt_zzzzzzzzzz']) {
        expect(shape(await edit(id, fields, who))).toEqual(unknown);
      }
      for (const url of [manageUrl(event.id), editUrl(event.id)]) {
        const res = await page(url, who);
        expect(res.statusCode).toBe(404);
        expect(res.payload).not.toContain('edit-form');
        expect(res.payload).not.toContain('eventedit');
      }
    }
    const visitor = await post(app.built, editUrl(event.id), undefined, fields);
    expect([visitor.statusCode, visitor.headers.location]).toEqual([
      303,
      `/login?next=${encodeURIComponent(manageUrl(event.id))}`,
    ]);
    for (const headers of [{}, { origin: 'http://evil.example' }] as Record<string, string>[]) {
      expect((await post(app.built, editUrl(event.id), a, fields, headers)).statusCode).toBe(403);
    }
    // A operação confere o dono mesmo sem a guarda da tela.
    for (const actor of [b.id, participant.id, '']) {
      expect(await updateEvent(actor, event.id, { capacity: 9 })).toEqual({ ok: false, error: 'not_found' });
    }
    expect(await row(event.id)).toEqual(before);
  });
});

describe('campos e regras de R01 (A04, XC-F10-F02)', () => {
  it('envio parcial altera só o enviado; campos fora do formulário são ignorados', async () => {
    const event = await newEvent(app, { capacity: 5 });
    const before = await row(event.id);
    await accepted(event.id, { price: '150,00' });
    expect((await getEvent(event.id))?.priceCents).toBe(15_000);
    await accepted(event.id, { location: '  Galpão  ' });
    await accepted(event.id, { ownerId: b.id, owner_id: b.id, state: 'cancelled', id: 'evt_zzzzzzzzzz' });
    const after = await row(event.id);
    expect(after).toEqual({ ...before, price_cents: 15_000, venue: 'Galpão', updated_at: after.updated_at });
    expect((await page(manageUrl(event.id))).payload).toContain('R$ 150,00');

    const startsAt = localDate(60);
    await accepted(event.id, { name: 'Novo nome', location: 'Praça', startsAt, capacity: '8', price: '99.9' });
    expect(await getEvent(event.id)).toMatchObject({
      name: 'Novo nome',
      venue: 'Praça',
      startsAt: new Date(`${startsAt}:00-03:00`),
      capacity: 8,
      priceCents: 9_990,
      state: 'published',
    });
  });

  it('A04: data de ontem mostra a mensagem de F02 e nada muda, nem os outros campos enviados', async () => {
    const event = await newEvent(app);
    const before = await row(event.id);
    const yesterday = localDate(-1);
    const { errors, html } = await refused(event.id, { name: 'Outro', startsAt: yesterday, price: '1,00' });
    expect(errors).toEqual(['A data deve ser futura']);
    expect(inputValues(html, 'edit-form')).toMatchObject({
      name: 'Outro',
      startsAt: yesterday,
      price: '1,00',
      location: 'Bar do Zé',
      capacity: '5',
    });
    expect(await row(event.id)).toEqual(before);
  });

  it('cada campo inválido ou enviado vazio dá a mensagem dele, na precedência de F02', async () => {
    const event = await newEvent(app);
    const before = await row(event.id);
    const cases: Array<[Record<string, string>, string]> = [
      [{ name: '   ' }, 'Informe o nome'],
      [{ location: '' }, 'Informe o local'],
      [{ startsAt: '' }, 'A data deve ser futura'],
      [{ startsAt: '2031-02-31T10:00' }, 'A data deve ser futura'],
      [{ capacity: '0' }, 'Lotação deve ser um inteiro de 1 ou mais'],
      [{ capacity: '2,5' }, 'Lotação deve ser um inteiro de 1 ou mais'],
      [{ capacity: '' }, 'Lotação deve ser um inteiro de 1 ou mais'],
      [{ price: '0' }, 'Preço inválido (até 2 casas, maior que zero)'],
      [{ price: '1.000,00' }, 'Preço inválido (até 2 casas, maior que zero)'],
      [{ name: '', location: '', startsAt: '', capacity: '0', price: '0' }, 'Informe o nome'],
      [{ location: '', capacity: '0' }, 'Informe o local'],
    ];
    for (const [fields, message] of cases) {
      expect((await refused(event.id, fields)).errors, JSON.stringify(fields)).toEqual([message]);
    }
    expect(await row(event.id)).toEqual(before);
  });
});

describe('R03 com as vagas de F03 (A01, A02, A03, XC-F10-F03)', () => {
  it('A01 e A02: com 2 ocupadas, 1 é recusada pela tela e pela operação; 2 e 3 são aceitas', async () => {
    const event = await newEvent(app, { capacity: 5 });
    await mustBuyConfirmed(app, event.id);
    await mustBuy(event.id, '0003');
    const before = await row(event.id);
    const { errors, html } = await refused(event.id, { name: 'Não salva', capacity: '1' });
    expect(errors).toEqual([below(2)]);
    expect(inputValues(html, 'edit-form')).toMatchObject({ name: 'Não salva', capacity: '1' });
    expect(html).toContain('Vagas ocupadas: 2.');
    expect(await updateEvent(a.id, event.id, { capacity: 1 })).toEqual({
      ok: false,
      error: 'capacity_below_occupied',
    });
    expect(await row(event.id)).toEqual(before);
    await accepted(event.id, { capacity: '5' });
    expect(await capacityOf(event.id)).toBe(5);

    await accepted(event.id, { capacity: '2' });
    expect(await capacityOf(event.id)).toBe(2);
    await accepted(event.id, { capacity: '3' });
    expect((await seatsFor([(await getEvent(event.id))!])).get(event.id)).toEqual({ occupied: 2, available: 1 });
  });

  it('A03: a recusa do gateway libera a vaga e a redução passa a ser aceita', async () => {
    const event = await newEvent(app, { capacity: 3 });
    await mustBuyConfirmed(app, event.id);
    const toDecline = await mustBuy(event.id, '0002');
    expect((await refused(event.id, { capacity: '1' })).errors).toEqual([below(2)]);
    await forceDue(app.db, toDecline.ticketId);
    await waitForStatus(app.db, toDecline.ticketId, 'declined');
    await accepted(event.id, { capacity: '1' });
    expect(await capacityOf(event.id)).toBe(1);
  });

  it('XC-F10-F03: o preço novo vale só para as próximas compras', async () => {
    const event = await newEvent(app, { capacity: 3, price: '100,00' });
    await mustBuyConfirmed(app, event.id);
    await mustBuyConfirmed(app, event.id);
    await accepted(event.id, { price: '150,00', capacity: '3' });
    await mustBuyConfirmed(app, event.id);
    expect((await summary(event.id)).confirmedPaidCents).toBe(35_000);
    expect((await refused(event.id, { capacity: '1' })).errors).toEqual([below(3)]);
    expect(await capacityOf(event.id)).toBe(3);
  });
});

describe('evento cancelado (A05, XC-F10-F02, R11)', () => {
  it('a página não oferece edição e o envio, válido ou não, é recusado sem mudança', async () => {
    const event = await newEvent(app);
    await cancel(app, event.id);
    const before = await row(event.id);
    const managed = await page(manageUrl(event.id));
    expect(sectionIds(managed.payload)).not.toContain('eventedit');
    expect(hasTestId(managed.payload, 'edit-form')).toBe(false);

    const own = await page(editUrl(event.id));
    expect(own.statusCode).toBe(200);
    expect(own.payload).toContain(CANCELLED);
    expect(hasTestId(own.payload, 'edit-form')).toBe(false);
    expect(testIds(own.payload, 'form-error')).toEqual([]);

    for (const fields of [{ name: 'Alterado' }, { name: '', capacity: '0' }, {}] as Record<string, string>[]) {
      const { errors, html } = await refused(event.id, fields);
      expect(errors).toEqual([CANCELLED]);
      expect(hasTestId(html, 'edit-form')).toBe(false);
      expect(sectionIds(html)).not.toContain('eventedit');
    }
    expect(await row(event.id)).toEqual(before);
  });

  it('cancelamento comitado entre a guarda e a edição: recusada, sem mudar os campos', async () => {
    const event = await newEvent(app);
    // Cancelamento real retido sem commit: a guarda ainda lê publicado e a edição para na trava.
    const hold = await holdTransaction(app.db, async (tx) => {
      const result = await cancelEvent(a.id, event.id, tx);
      if (!result.ok) throw new Error(result.error);
    });
    let sent: ReturnType<typeof edit> | undefined;
    try {
      sent = edit(event.id, { name: 'Tarde demais', capacity: '9' });
      await waitForLockWaiters(app.db, 1, [sent]);
    } finally {
      await hold.commit();
    }
    const res = await sent;
    expect(res.statusCode).toBe(422);
    expect(testIds(res.payload, 'form-error')).toEqual([CANCELLED]);
    expect(hasTestId(res.payload, 'edit-form')).toBe(false);
    expect(await row(event.id)).toMatchObject({ name: event.name, capacity: 5, state: 'cancelled' });
  });
});

describe('A06: redução e compra simultâneas', () => {
  /** Evento com lotação 5 e 4 ocupadas. */
  async function almostFull() {
    const event = await newEvent(app, { capacity: 5 });
    for (let i = 0; i < 4; i++) await mustBuy(event.id, '0003');
    return event;
  }

  /** Resposta da redução: `ok` ou o motivo da recusa, pela tela ou pela operação. */
  async function byScreen(eventId: string): Promise<string> {
    const res = await edit(eventId, { capacity: '4' });
    if (res.statusCode === 303) return 'ok';
    return `${res.statusCode} ${testIds(res.payload, 'form-error').join('|')}`;
  }
  async function byOperation(eventId: string): Promise<string> {
    const result = await updateEvent(a.id, eventId, { capacity: 4 });
    return result.ok ? 'ok' : result.error;
  }
  const rejection = new Map([
    [byScreen, `422 ${below(5)}`],
    [byOperation, 'capacity_below_occupied'],
  ]);

  /** Só há dois desfechos válidos; devolve qual lado venceu. */
  async function outcome(
    eventId: string,
    reduce: typeof byScreen,
    reduced: string,
    bought: Awaited<ReturnType<typeof buyAsPartner>>,
  ): Promise<'edit' | 'purchase'> {
    const final = [await capacityOf(eventId), await directOccupied(app.db, eventId)];
    if (bought.ok) {
      expect(reduced).toBe(rejection.get(reduce));
      expect(final).toEqual([5, 5]);
      return 'purchase';
    }
    expect(bought.error).toBe('sold_out');
    expect(reduced).toBe('ok');
    expect(final).toEqual([4, 4]);
    return 'edit';
  }

  it.each(['edit', 'purchase'] as const)('na fila da trava com %s primeiro, vence quem chegou antes', async (first) => {
    const event = await almostFull();
    // Trava do evento retida pelo teste: a ordem de chegada à fila é a ordem de execução.
    const hold = await holdTransaction(app.db, (tx: Queryable) => lockEvent(tx, event.id));
    let edited: Promise<string> | undefined;
    let bought: ReturnType<typeof buyAsPartner> | undefined;
    try {
      const pending: Promise<unknown>[] = [];
      const startEdit = () => pending.push((edited = byScreen(event.id)));
      const startPurchase = () => pending.push((bought = buyAsPartner(event.id, '0003')));
      const order = first === 'edit' ? [startEdit, startPurchase] : [startPurchase, startEdit];
      for (const [index, start] of order.entries()) {
        start();
        await waitForLockWaiters(app.db, index + 1, pending);
      }
    } finally {
      await hold.rollback();
    }
    expect(await outcome(event.id, byScreen, await edited!, await bought!)).toBe(first);
  });

  const total = rounds({ fast: 10, full: 50 });
  it(`${total} rodadas sem barreira: ocupadas nunca excedem a lotação, nem durante`, async () => {
    const ids: string[] = [];
    const sampler = startSampler(async () => {
      const { rows } = await app.db.query<{ n: number }>(
        `SELECT count(*) AS n FROM events e
          WHERE e.id = ANY($1::text[])
            AND (SELECT count(*) FROM tickets t
                  WHERE t.event_id = e.id AND t.status IN ('pending','confirmed')) > e.capacity`,
        [ids],
      );
      return Number(rows[0]?.n);
    }, 5);
    const winners = { edit: 0, purchase: 0 };
    let sampled: Awaited<ReturnType<typeof sampler.stop>> | undefined;
    try {
      for (let round = 0; round < total; round++) {
        const event = await almostFull();
        ids.push(event.id);
        // Metade pela tela, metade pela operação; a ordem de disparo alterna a cada par.
        const reduce = round % 2 === 0 ? byScreen : byOperation;
        const early = round % 4 < 2 ? reduce(event.id) : undefined;
        const bought = buyAsPartner(event.id, '0003');
        const [reduced, receipt] = await Promise.all([early ?? reduce(event.id), bought]);
        winners[await outcome(event.id, reduce, reduced, receipt)]++;
      }
    } finally {
      sampled = await sampler.stop();
    }
    console.log(`F10-A06: ${total} rodadas; venceu a edição ${winners.edit}, a compra ${winners.purchase}`);
    expect(winners.edit + winners.purchase).toBe(total);
    expect(sampled.errors).toEqual([]);
    expect(sampled.samples.length).toBeGreaterThan(0);
    expect(sampled.samples.every((n) => n === 0)).toBe(true);
  });

  it('as auditorias do banco seguem sem violação', async () => {
    expect(await auditViolations(app.db)).toEqual({});
  });
});
