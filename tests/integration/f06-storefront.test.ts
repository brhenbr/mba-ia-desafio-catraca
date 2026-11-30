/** Vitrine e página do evento: F06-A01, A05, XC-F06-F02 e XC-F06-F03. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createEvent, publishEvent, updateEvent } from '../../src/modules/events/api.ts';
import {
  auditViolations,
  buildTicketsApp,
  cancel,
  card,
  directOccupied,
  forceDue,
  mustBuy,
  mustBuyConfirmed,
  newEvent,
  waitForStatus,
  type TicketsApp,
} from '../support/f03-tickets.ts';
import { hasTestId, shape, testIds } from '../support/f05-manage.ts';
import {
  buyOnScreen,
  eventCard,
  formErrors,
  myTickets,
  nonceIn,
  openForm,
  sendPurchase,
  signInOrganizer,
  signUp,
  ticketRows,
  visit,
} from '../support/f06-storefront.ts';

let app: TicketsApp;
beforeAll(async () => {
  app = await buildTicketsApp();
});
afterAll(async () => {
  await app.close();
});

const home = async () => (await visit(app, '/')).payload;

describe('F06-A01 e XC-F06-F02: o que a vitrine mostra', () => {
  it('sem evento à venda, a vitrine de F06 substitui a abertura do núcleo', async () => {
    const res = await visit(app, '/');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.payload).toContain('Nenhum evento à venda no momento.');
    expect(res.payload).not.toContain('data-testid="event-card"');
  });

  it('só o publicado aparece; publicar, mudar o preço e cancelar valem na carga seguinte', async () => {
    const draft = await newEvent(app, { publish: false });
    const published = await newEvent(app, { price: '100,00' });
    const cancelled = await newEvent(app);
    await cancel(app, cancelled.id);

    let page = await home();
    expect(eventCard(page, draft.id)).toBeNull();
    expect(eventCard(page, cancelled.id)).toBeNull();
    expect(page).not.toContain(draft.name);
    expect(page).not.toContain(cancelled.name);
    const shown = eventCard(page, published.id) as string;
    expect(shown).toContain(`<a href="/events/${published.id}">${published.name}</a>`);
    expect(shown).toContain('R$ 100,00');
    expect(shown).not.toContain('sold-out');

    const updated = await updateEvent(app.organizerId, published.id, { price: '150,00' });
    expect(updated.ok).toBe(true);
    expect(eventCard(await home(), published.id)).toContain('R$ 150,00');
    expect((await visit(app, `/events/${published.id}`)).payload).toContain('R$ 150,00');

    await cancel(app, published.id);
    page = await home();
    expect(eventCard(page, published.id)).toBeNull();
    expect(page).not.toContain(published.name);
    expect((await visit(app, `/events/${published.id}`)).statusCode).toBe(404);
  });
});

describe('Página do evento', () => {
  it('fora de venda, inexistente ou id malformado: igual à rota desconhecida, para qualquer papel', async () => {
    const draft = await newEvent(app, { publish: false });
    const cancelled = await newEvent(app);
    await cancel(app, cancelled.id);
    const people = [undefined, await signUp(app), await signInOrganizer(app)];
    for (const who of people) {
      const reference = shape(await visit(app, '/rota-que-nao-existe', who));
      expect(reference.status).toBe(404);
      for (const id of [draft.id, cancelled.id, 'evt_zzzzzzzzzz', 'a%00b', 'x'.repeat(65), '..%2F', "1'--"]) {
        expect(shape(await visit(app, `/events/${id}`, who)), id).toEqual(reference);
      }
    }
  });

  it('com vaga: visitante e participante têm o formulário; só o participante recebe nonce, um por carga', async () => {
    const event = await newEvent(app);
    const participant = await signUp(app);

    const visitor = (await visit(app, `/events/${event.id}`)).payload;
    expect(hasTestId(visitor, 'purchase-form')).toBe(true);
    expect(visitor).toContain(`action="/events/${event.id}/purchase"`);
    expect(nonceIn(visitor)).toBeUndefined();

    const first = await visit(app, `/events/${event.id}`, participant);
    expect(hasTestId(first.payload, 'purchase-form')).toBe(true);
    expect(first.headers['cache-control']).toBe('no-store');
    expect(nonceIn(first.payload)).toBeTruthy();
    expect(await openForm(app, participant, event.id)).not.toBe(nonceIn(first.payload));

    const organizer = (await visit(app, `/events/${event.id}`, await signInOrganizer(app))).payload;
    expect(hasTestId(organizer, 'purchase-form')).toBe(false);
    expect(testIds(organizer, 'organizer-notice')).toHaveLength(1);
  });
});

describe('F06-A05 e XC-F06-F03: esgotado e vaga liberada', () => {
  it('1 confirmado e 1 pendente em lotação 2 esgotam; a recusa do pendente reabre a compra', async () => {
    const event = await newEvent(app, { capacity: 2 });
    const participant = await signUp(app);
    await mustBuyConfirmed(app, event.id);
    // Formulário aberto quando ainda havia vaga: serve para tentar comprar depois de esgotar.
    const staleNonce = await openForm(app, participant, event.id);
    const pending = await mustBuy(event.id, '0004');

    const full = (await visit(app, `/events/${event.id}`, participant)).payload;
    expect(testIds(full, 'sold-out')).toEqual(['Ingressos esgotados']);
    expect(hasTestId(full, 'purchase-form')).toBe(false);
    expect(eventCard(await home(), event.id)).toContain('data-testid="sold-out">Ingressos esgotados<');
    const anonymous = (await visit(app, `/events/${event.id}`)).payload;
    expect(hasTestId(anonymous, 'sold-out')).toBe(true);
    expect(hasTestId(anonymous, 'purchase-form')).toBe(false);

    const attempt = await sendPurchase(app, participant, event.id, card('0001'), staleNonce);
    expect(attempt.statusCode).toBe(422);
    expect(formErrors(attempt.payload)).toEqual(['Ingressos esgotados']);
    expect(testIds(attempt.payload, 'sold-out')).toEqual(['Ingressos esgotados']);
    expect(hasTestId(attempt.payload, 'purchase-form')).toBe(false);
    expect(await ticketRows(app.db, event.id)).toBe(2);
    expect(await directOccupied(app.db, event.id)).toBe(2);
    expect(await myTickets(app, participant)).toEqual([]);

    await forceDue(app.db, pending.ticketId);
    await waitForStatus(app.db, pending.ticketId, 'declined');
    const reopened = (await visit(app, `/events/${event.id}`, participant)).payload;
    expect(hasTestId(reopened, 'purchase-form')).toBe(true);
    expect(hasTestId(reopened, 'sold-out')).toBe(false);
    expect(eventCard(await home(), event.id)).not.toContain('sold-out');
    await buyOnScreen(app, participant, event.id);
    expect(await ticketRows(app.db, event.id)).toBe(3);
    expect(await auditViolations(app.db)).toEqual({});
  });
});

describe('Escape (estratégia §7)', () => {
  it('nome e local hostis saem escapados na vitrine, na página do evento e em Meus ingressos', async () => {
    const created = await createEvent(app.organizerId, {
      name: '<script>alert("x")</script>',
      venue: '"><img src=x onerror=alert(1)>',
      startsAt: new Date(Date.now() + 400 * 24 * 3600 * 1000),
      capacity: 3,
      price: '10,00',
    });
    if (!created.ok) throw new Error(created.error);
    const { id } = created.value;
    expect((await publishEvent(app.organizerId, id)).ok).toBe(true);
    const participant = await signUp(app);
    await buyOnScreen(app, participant, id);

    for (const url of ['/', `/events/${id}`, '/my-tickets']) {
      const page = (await visit(app, url, participant)).payload;
      expect(page, url).not.toMatch(/<script|<img/);
      expect(page, url).toContain('&lt;script&gt;');
    }
  });
});
