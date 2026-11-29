// XC-F07-F00 (modo padrão), XC-F07-F02, XC-F07-F03, listagem durante cancelamento e a resposta
// de prazo estourado (ADR 0013), tudo por HTTP.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { lockEvent, publishEvent, updateEvent } from '../../src/modules/events/api.ts';
import {
  auditViolations,
  cancel,
  card,
  forceDue,
  holdTransaction,
  mustBuy,
  newEvent,
  waitForStatus,
} from '../support/f03-tickets.ts';
import { rounds } from '../support/gate-level.ts';
import { startSampler } from '../support/sampler.ts';
import { buildPartnerApp, PARTNER_KEY, type PartnerApp } from '../support/f07-partner.ts';

const itemOf = async (app: PartnerApp, eventId: string) => {
  const res = await app.list();
  expect(res.status).toBe(200);
  return (res.json as Array<{ id: string; priceCents: number; availableSeats: number }>).find(
    (e) => e.id === eventId,
  );
};

describe('XC-F07-F00: no modo padrão, a chave da fonte única vale', () => {
  let app: PartnerApp;
  beforeAll(async () => {
    app = await buildPartnerApp({ profile: 'default', delays: 'real' });
  });
  afterAll(() => app?.close());

  it('200 com a chave de config/demo-credentials.json; 401 com chave errada', async () => {
    expect(PARTNER_KEY.length).toBeGreaterThan(0);
    const ok = await app.list();
    expect([ok.status, ok.json]).toEqual([200, []]);
    expect((await app.request('/api/partner/events', { key: 'errada' })).status).toBe(401);
    expect((await app.request('/api/partner/events', { key: null })).status).toBe(401);
    const event = await newEvent(app, { capacity: 2 });
    expect((await app.buy(event.id)).status).toBe(202);
  });
});

describe('XC-F07-F02, XC-F07-F03 e erros do servidor', () => {
  let app: PartnerApp;
  beforeAll(async () => {
    app = await buildPartnerApp();
  });
  afterAll(() => app?.close());
  afterEach(async () => {
    expect(await auditViolations(app.db)).toEqual({});
  });

  it('XC-F07-F02: publicar, mudar preço e cancelar aparecem na API na leitura seguinte', async () => {
    const event = await newEvent(app, { capacity: 4, price: '25,50', publish: false });
    expect(await itemOf(app, event.id)).toBeUndefined();
    expect((await publishEvent(app.organizerId, event.id)).ok).toBe(true);
    expect(await itemOf(app, event.id)).toMatchObject({ availableSeats: 4, priceCents: 2550 });
    expect((await updateEvent(app.organizerId, event.id, { price: '150,00' })).ok).toBe(true);
    expect(await itemOf(app, event.id)).toMatchObject({ availableSeats: 4, priceCents: 15_000 });
    await cancel(app, event.id);
    expect(await itemOf(app, event.id)).toBeUndefined();
    const res = await app.buy(event.id);
    expect([res.status, res.json]).toEqual([404, { error: 'event_not_available' }]);
  });

  it('XC-F07-F03: a vaga cai na hora; a consulta segue o gateway; recusa libera a vaga', async () => {
    const event = await newEvent(app, { capacity: 2 });
    const approved = await app.buy(event.id, { cardNumber: card('0001') });
    expect((await itemOf(app, event.id))?.availableSeats).toBe(1);
    const declined = await app.buy(event.id, { cardNumber: card('0002') });
    expect((await itemOf(app, event.id))?.availableSeats).toBe(0);
    for (const res of [approved, declined]) {
      expect((await app.ticket(res.json.ticketId)).json.status).toBe('pending');
    }
    await forceDue(app.db, approved.json.ticketId, declined.json.ticketId);
    await waitForStatus(app.db, approved.json.ticketId, 'confirmed');
    await waitForStatus(app.db, declined.json.ticketId, 'declined');
    expect((await app.ticket(approved.json.ticketId)).json.status).toBe('confirmed');
    expect((await app.ticket(declined.json.ticketId)).json.status).toBe('declined');
    expect((await itemOf(app, event.id))?.availableSeats).toBe(1);
  });

  it('listagem durante o cancelamento: evento esgotado nunca aparece com vaga', async () => {
    for (let round = 0; round < rounds({ fast: 5, full: 20 }); round++) {
      const event = await newEvent(app, { capacity: 1 });
      await mustBuy(event.id, '0003');
      const sampler = startSampler(async () => (await itemOf(app, event.id))?.availableSeats, 1);
      await new Promise((r) => setTimeout(r, 20));
      await cancel(app, event.id);
      await new Promise((r) => setTimeout(r, 20));
      const { samples, errors } = await sampler.stop();
      expect(errors).toEqual([]);
      expect(samples.length).toBeGreaterThan(0);
      expect(samples.filter((s) => s !== 0 && s !== undefined), `rodada ${round}`).toEqual([]);
    }
  });

  it('ADR 0013: trava presa além do prazo, nas duas tentativas de F03, é 503 busy e nada é criado', { timeout: 60_000 }, async () => {
    const event = await newEvent(app, { capacity: 1 });
    const held = await holdTransaction(app.db, (tx) => lockEvent(tx, event.id));
    let res;
    try {
      res = await app.buy(event.id);
    } finally {
      await held.rollback();
    }
    expect([res.status, res.json]).toEqual([503, { error: 'busy' }]);
    expect((await itemOf(app, event.id))?.availableSeats).toBe(1);
    expect((await app.buy(event.id)).status).toBe(202);
  });
});
