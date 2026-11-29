/** Compra pela vitrine e "Meus ingressos": F06-A02 a A09 e XC-F06-F01. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { purchase } from '../../src/modules/tickets/api.ts';
import {
  auditViolations,
  buildTicketsApp,
  cancel,
  card,
  directOccupied,
  forceDue,
  holdTransaction,
  newEvent,
  rowsWithText,
  waitForStatus,
  type TicketsApp,
} from '../support/f03-tickets.ts';
import { hasTestId } from '../support/f05-manage.ts';
import {
  buyOnScreen,
  cookieFrom,
  formErrors,
  myTickets,
  newAccount,
  nonceIn,
  openForm,
  PASSWORD,
  sendPurchase,
  shownTickets,
  signInOrganizer,
  signUp,
  submit,
  ticketRows,
  visit,
} from '../support/f06-storefront.ts';
import { rounds } from '../support/gate-level.ts';

let app: TicketsApp;
beforeAll(async () => {
  app = await buildTicketsApp();
});
afterAll(async () => {
  await app.close();
});

const USED = 'Compra já enviada; veja Meus ingressos';
const RELOAD = 'Recarregue a página';

describe('F06-A02: visitante entra e volta ao evento', () => {
  it('o POST do visitante leva ao login sem criar nada; login e cadastro voltam ao evento', async () => {
    const event = await newEvent(app);
    const next = `/events/${event.id}`;
    const denied = await sendPurchase(app, undefined, event.id, card('0001'));
    expect(denied.statusCode).toBe(303);
    expect(denied.headers.location).toBe(`/login?next=${encodeURIComponent(next)}`);
    expect(await ticketRows(app.db, event.id)).toBe(0);

    const form = await visit(app, String(denied.headers.location));
    expect(form.payload).toContain(`name="next" value="${next}"`);

    const account = newAccount();
    const signedUp = await submit(app, '/signup', undefined, { ...account, next });
    expect(signedUp.headers.location).toBe(next);
    const loggedIn = await submit(app, '/login', undefined, { email: account.email, password: PASSWORD, next });
    expect(loggedIn.headers.location).toBe(next);
    const back = await visit(app, next, { id: '', cookie: cookieFrom(loggedIn) });
    expect(nonceIn(back.payload)).toBeTruthy();
  });

  it('visitante em Meus ingressos vai ao login', async () => {
    const res = await visit(app, '/my-tickets');
    expect(res.statusCode).toBe(303);
    expect(res.headers.location).toBe('/login?next=%2Fmy-tickets');
  });

  it('id malformado no POST é o 404 do núcleo; id desconhecido de visitante vai ao login', async () => {
    const bad = await sendPurchase(app, undefined, 'a%00b', card('0001'));
    expect(bad.statusCode).toBe(404);
    expect(bad.payload).toBe((await visit(app, '/rota-que-nao-existe')).payload);
    expect((await sendPurchase(app, undefined, 'evt_zzzzzzzzzz', card('0001'))).statusCode).toBe(303);
  });
});

describe('F06-A03, A04 e A08: status em Meus ingressos', () => {
  it('pendente na hora; depois confirmado ou recusado; o cancelamento mostra cancelado e estornado', async () => {
    const event = await newEvent(app, { capacity: 10, price: '100,00' });
    const person = await signUp(app);

    await buyOnScreen(app, person, event.id, '0001');
    let [first] = await myTickets(app, person);
    expect(first).toMatchObject({ event: event.name, status: 'pendente' });
    expect(first?.code).toMatch(/^[A-Z0-9]{8}$/);
    await forceDue(app.db, first!.id);
    await waitForStatus(app.db, first!.id, 'confirmed');
    expect(await myTickets(app, person)).toEqual([{ ...first!, status: 'confirmado' }]);

    await buyOnScreen(app, person, event.id, '0002');
    const [second] = await myTickets(app, person);
    expect(second?.id).not.toBe(first!.id); // mais recente primeiro
    await forceDue(app.db, second!.id);
    await waitForStatus(app.db, second!.id, 'declined');
    expect((await myTickets(app, person)).map((t) => t.status)).toEqual(['recusado', 'confirmado']);

    await buyOnScreen(app, person, event.id, '0003');
    await cancel(app, event.id);
    expect((await myTickets(app, person)).map((t) => t.status)).toEqual(['cancelado', 'recusado', 'estornado']);
    const page = (await visit(app, '/my-tickets', person)).payload;
    expect(page.match(/R\$ 100,00/g)).toHaveLength(3);
    expect(await auditViolations(app.db)).toEqual({});
  });
});

describe('F06-A06: cartão inválido', () => {
  it('422 com mensagem, nenhum ingresso, número nunca devolvido; o formulário da resposta funciona', async () => {
    const event = await newEvent(app);
    const person = await signUp(app);
    let nonce = await openForm(app, person, event.id);
    for (const bad of [
      '400000000000001',
      '40000000000000011',
      '400000000000000a',
      '4000 0000 0000 0001',
      ' 4000000000000001',
      '',
    ]) {
      const res = await sendPurchase(app, person, event.id, bad, nonce);
      expect(res.statusCode, JSON.stringify(bad)).toBe(422);
      expect(formErrors(res.payload)).toEqual(['Cartão inválido: informe 16 dígitos']);
      if (bad !== '') expect(res.payload).not.toContain(bad.trim());
      expect(hasTestId(res.payload, 'purchase-form')).toBe(true);
      const next = nonceIn(res.payload) as string;
      expect(next).not.toBe(nonce);
      // O nonce gasto não volta a valer, mesmo com a compra falha.
      const again = await sendPurchase(app, person, event.id, card('0001'), nonce);
      expect(formErrors(again.payload)).toEqual([USED]);
      nonce = next;
    }
    expect(await ticketRows(app.db, event.id)).toBe(0);
    expect(await myTickets(app, person)).toEqual([]);
    expect((await sendPurchase(app, person, event.id, card('0001'), nonce)).statusCode).toBe(303);
    expect(await ticketRows(app.db, event.id)).toBe(1);
  });

  it('o número completo não fica no banco nem volta em página alguma', async () => {
    const pan = '4000000000000001';
    const event = await newEvent(app);
    const person = await signUp(app);
    const res = await sendPurchase(app, person, event.id, pan, await openForm(app, person, event.id));
    expect(res.statusCode).toBe(303);
    expect(res.payload).not.toContain(pan);
    expect((await visit(app, '/my-tickets', person)).payload).not.toContain(pan);
    expect(await rowsWithText(app.db, pan)).toEqual([]);
  });
});

describe('F06-A07 e XC-F06-F01: cada um vê só os seus', () => {
  it('contas criadas pela tela; compra de parceiro com o mesmo e-mail não aparece', async () => {
    const event = await newEvent(app, { capacity: 10 });
    const p1 = await signUp(app);
    const p2 = await signUp(app);
    await buyOnScreen(app, p1, event.id);
    await buyOnScreen(app, p1, event.id);
    await buyOnScreen(app, p2, event.id);
    const partner = await purchase({
      channel: 'partner',
      buyerEmail: p2.email,
      eventId: event.id,
      cardNumber: card('0001'),
    });
    if (!partner.ok) throw new Error(partner.error);

    const mine1 = await myTickets(app, p1);
    const mine2 = await myTickets(app, p2);
    expect(mine1).toHaveLength(2);
    expect(mine2).toHaveLength(1);
    expect(mine1.map((t) => t.id)).not.toContain(mine2[0]?.id);
    expect([...mine1, ...mine2].map((t) => t.code)).not.toContain(partner.value.code);

    // O identificador vem da sessão: parâmetros não trocam de conta.
    const forged = await visit(app, `/my-tickets?participantId=${p1.id}`, p2);
    expect(shownTickets(forged.payload)).toEqual(mine2);
    const forgedBuy = await submit(app, `/events/${event.id}/purchase`, p2, {
      cardNumber: card('0001'),
      nonce: await openForm(app, p2, event.id),
      participantId: p1.id,
    });
    expect(forgedBuy.statusCode).toBe(303);
    expect(await myTickets(app, p1)).toEqual(mine1);
    expect(await myTickets(app, p2)).toHaveLength(2);
  });

  it('organizador não compra: 403 e nenhum ingresso', async () => {
    const event = await newEvent(app);
    const res = await sendPurchase(app, await signInOrganizer(app), event.id, card('0001'), 'qualquer');
    expect(res.statusCode).toBe(403);
    expect(hasTestId(res.payload, 'organizer-notice')).toBe(true);
    expect(await ticketRows(app.db, event.id)).toBe(0);
  });
});

describe('F06-A09: no máximo um ingresso por formulário enviado', () => {
  it('reenvio do mesmo formulário: 422 com o aviso e o link, um ingresso só', async () => {
    const event = await newEvent(app);
    const person = await signUp(app);
    const nonce = await openForm(app, person, event.id);
    expect((await sendPurchase(app, person, event.id, card('0001'), nonce)).statusCode).toBe(303);
    for (let i = 0; i < 3; i++) {
      const again = await sendPurchase(app, person, event.id, card('0001'), nonce);
      expect(again.statusCode).toBe(422);
      expect(formErrors(again.payload)).toEqual([USED]);
      expect(again.payload).toContain('<a href="/my-tickets">Ir para Meus ingressos</a>');
    }
    expect(await ticketRows(app.db, event.id)).toBe(1);
  });

  it(`envios simultâneos do mesmo formulário (${rounds({ fast: 3, full: 20 })} rodadas de 10): um 303 e nove 422`, async () => {
    const person = await signUp(app);
    for (let round = 0; round < rounds({ fast: 3, full: 20 }); round++) {
      const event = await newEvent(app, { capacity: 10 });
      const nonce = await openForm(app, person, event.id);
      const all = await Promise.all(
        Array.from({ length: 10 }, () => sendPurchase(app, person, event.id, card('0001'), nonce)),
      );
      expect(all.map((r) => r.statusCode).sort(), `rodada ${round}`).toEqual([303, ...Array(9).fill(422)]);
      for (const res of all.filter((r) => r.statusCode === 422)) expect(formErrors(res.payload)).toEqual([USED]);
      expect(await ticketRows(app.db, event.id), `rodada ${round}`).toBe(1);
    }
  });

  it('formulários diferentes são envios diferentes', async () => {
    const event = await newEvent(app);
    const person = await signUp(app);
    const nonces = [await openForm(app, person, event.id), await openForm(app, person, event.id)];
    for (const nonce of nonces) {
      expect((await sendPurchase(app, person, event.id, card('0001'), nonce)).statusCode).toBe(303);
    }
    expect(await ticketRows(app.db, event.id)).toBe(2);
  });

  it('nonce ausente, inventado, de outro participante ou de outro evento: recarregue, nada criado', async () => {
    const event = await newEvent(app);
    const other = await newEvent(app);
    const person = await signUp(app);
    const stranger = await signUp(app);
    const theirs = await openForm(app, stranger, event.id);
    const elsewhere = await openForm(app, person, other.id);
    for (const nonce of [undefined, '', 'inventado', theirs, elsewhere]) {
      const res = await sendPurchase(app, person, event.id, card('0001'), nonce);
      expect(res.statusCode).toBe(422);
      expect(formErrors(res.payload)).toEqual([RELOAD]);
      expect(nonceIn(res.payload)).toBeTruthy();
    }
    expect(await ticketRows(app.db, event.id)).toBe(0);
    // O dono de cada nonce continua podendo usá-lo.
    expect((await sendPurchase(app, stranger, event.id, card('0001'), theirs)).statusCode).toBe(303);
    expect((await sendPurchase(app, person, other.id, card('0001'), elsewhere)).statusCode).toBe(303);
  });
});

describe('Evento fora de venda e lotação', () => {
  it('POST em rascunho, cancelado ou inexistente: 422 "Evento indisponível", sem vazar nada', async () => {
    const draft = await newEvent(app, { publish: false });
    const closing = await newEvent(app);
    const person = await signUp(app);
    const openedBefore = await openForm(app, person, closing.id);
    await cancel(app, closing.id);
    const cases: Array<[string, string | undefined, string]> = [
      [draft.id, undefined, draft.name],
      [draft.id, 'inventado', draft.name],
      [closing.id, openedBefore, closing.name],
      ['evt_zzzzzzzzzz', undefined, 'evt_zzzzzzzzzz'],
    ];
    for (const [id, nonce, secret] of cases) {
      const res = await sendPurchase(app, person, id, card('0001'), nonce);
      expect(res.statusCode).toBe(422);
      expect(formErrors(res.payload)).toEqual(['Evento indisponível']);
      expect(res.payload).not.toContain(secret);
      expect(hasTestId(res.payload, 'purchase-form')).toBe(false);
    }
    expect(await ticketRows(app.db, draft.id)).toBe(0);
    expect(await ticketRows(app.db, closing.id)).toBe(0);
  });

  it('12 participantes ao mesmo tempo em lotação 3: três 303 e nove "Ingressos esgotados"', async () => {
    const event = await newEvent(app, { capacity: 3 });
    const people = [];
    for (let i = 0; i < 12; i++) people.push(await signUp(app));
    const forms = [];
    for (const who of people) forms.push({ who, nonce: await openForm(app, who, event.id) });
    const all = await Promise.all(
      forms.map(({ who, nonce }) => sendPurchase(app, who, event.id, card('0001'), nonce)),
    );
    expect(all.map((r) => r.statusCode).sort()).toEqual([303, 303, 303, ...Array(9).fill(422)]);
    for (const res of all.filter((r) => r.statusCode === 422)) {
      expect(formErrors(res.payload)).toEqual(['Ingressos esgotados']);
    }
    expect(await directOccupied(app.db, event.id)).toBe(3);
    expect(await auditViolations(app.db)).toEqual({});
  });

  it('linha do evento presa além do prazo: 503 "tente de novo", nada criado, nonce não revive', async () => {
    const event = await newEvent(app);
    const person = await signUp(app);
    const nonce = await openForm(app, person, event.id);
    const held = await holdTransaction(app.db, (tx) =>
      tx.query('SELECT id FROM events WHERE id = $1 FOR UPDATE', [event.id]),
    );
    try {
      const res = await sendPurchase(app, person, event.id, card('0001'), nonce);
      expect(res.statusCode).toBe(503);
      expect(res.payload).toContain('Tente de novo');
    } finally {
      await held.rollback();
    }
    expect(await ticketRows(app.db, event.id)).toBe(0);
    expect(formErrors((await sendPurchase(app, person, event.id, card('0001'), nonce)).payload)).toEqual([USED]);
  });
});

describe('Reinício', () => {
  it('um formulário aberto antes do reinício é recusado com "Recarregue a página", sem duplicar', async () => {
    const event = await newEvent(app);
    const person = await signUp(app);
    const spent = await openForm(app, person, event.id);
    expect((await sendPurchase(app, person, event.id, card('0001'), spent)).statusCode).toBe(303);
    const open = await openForm(app, person, event.id);
    await app.restart();
    for (const nonce of [spent, open]) {
      const res = await sendPurchase(app, person, event.id, card('0001'), nonce);
      expect(res.statusCode).toBe(422);
      expect(formErrors(res.payload)).toEqual([RELOAD]);
    }
    expect(await ticketRows(app.db, event.id)).toBe(1);
  });
});
