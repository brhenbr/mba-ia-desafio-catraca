// F07-A01 a A10 por HTTP real contra o produto montado com todos os módulos.
// Oráculo: SQL direto.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import * as events from '../../src/modules/events/api.ts';
import { listByParticipant, markCheckedIn, purchase } from '../../src/modules/tickets/api.ts';
import {
  auditViolations,
  cancel,
  card,
  forceDue,
  mustBuy,
  newEvent,
  waitForStatus,
} from '../support/f03-tickets.ts';
import { buildPartnerApp, PARTNER_KEY, purchaseBody, type PartnerApp } from '../support/f07-partner.ts';

let app: PartnerApp;

beforeAll(async () => {
  app = await buildPartnerApp();
});
afterAll(() => app?.close());
afterEach(async () => {
  expect(await auditViolations(app.db)).toEqual({});
});

const ticketCount = async () =>
  Number((await app.db.query<{ n: number }>('SELECT count(*) AS n FROM tickets')).rows[0]?.n);

const listed = async (eventId: string) =>
  ((await app.list()).json as Array<Record<string, unknown>>).find((e) => e.id === eventId);

const UNAUTHORIZED = { status: 401, text: '{"error":"unauthorized"}' };
const seen = ({ status, text }: { status: number; text: string }) => ({ status, text });

describe('F07-A01: listagem', () => {
  it('item com exatamente os cinco campos; só publicado; vaga reflete a compra logo após o 202', async () => {
    const draft = await newEvent(app, { publish: false });
    const cancelled = await newEvent(app);
    await cancel(app, cancelled.id);
    const event = await newEvent(app, { capacity: 2, price: '123,45' });

    const res = await app.list();
    expect(res.status).toBe(200);
    expect(Array.isArray(res.json)).toBe(true);
    const ids = res.json.map((e: { id: string }) => e.id);
    expect(ids).toContain(event.id);
    expect(ids).not.toContain(draft.id);
    expect(ids).not.toContain(cancelled.id);

    const item = await listed(event.id);
    expect(item).toStrictEqual({
      id: event.id,
      name: event.name,
      startsAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/),
      priceCents: 12_345,
      availableSeats: 2,
    });
    expect(new Date(item?.startsAt as string).getTime()).toBe(Math.floor(event.startsAt.getTime() / 1000) * 1000);

    expect((await app.buy(event.id, { cardNumber: card('0003') })).status).toBe(202);
    expect((await listed(event.id))?.availableSeats).toBe(1);
    expect((await app.buy(event.id)).status).toBe(202);
    // Esgotado continua à venda na listagem, com zero vagas.
    expect((await listed(event.id))?.availableSeats).toBe(0);
  });
});

describe('F07-A02 a A04: compra e consulta', () => {
  it('202 com ticketId, code e status pending, sem eco do cartão nem do e-mail', async () => {
    const event = await newEvent(app, { capacity: 1 });
    const start = performance.now();
    const res = await app.buy(event.id, { buyerEmail: 'eco@example.com' });
    expect(performance.now() - start).toBeLessThan(1_000);
    expect(res.status).toBe(202);
    expect(res.json).toStrictEqual({
      ticketId: expect.stringMatching(/^tkt_[a-z0-9]{10}$/),
      code: expect.stringMatching(/^[A-Z0-9]{8}$/),
      status: 'pending',
    });
    expect(res.text).not.toContain('400000000000');
    expect(res.text).not.toContain('eco@example.com');
    const { rows } = await app.db.query(
      'SELECT channel, participant_id, buyer_email, code FROM tickets WHERE id = $1',
      [res.json.ticketId],
    );
    expect(rows).toEqual([
      { channel: 'partner', participant_id: null, buyer_email: 'eco@example.com', code: res.json.code },
    ]);

    const view = await app.ticket(res.json.ticketId);
    expect(view.status).toBe(200);
    expect(view.json).toStrictEqual({
      ticketId: res.json.ticketId,
      code: res.json.code,
      eventId: event.id,
      status: 'pending',
      checkedIn: false,
    });
  });

  it('A03: consulta ingresso da vitrine, com check-in e depois do estorno', async () => {
    const event = await newEvent(app, { capacity: 3 });
    const sale = await purchase({
      channel: 'storefront',
      participantId: app.participantId,
      eventId: event.id,
      cardNumber: card('0001'),
    });
    if (!sale.ok) throw new Error(sale.error);
    const { ticketId, code } = sale.value;
    await forceDue(app.db, ticketId);
    await waitForStatus(app.db, ticketId, 'confirmed');
    expect((await markCheckedIn(event.id, ticketId)).ok).toBe(true);
    expect((await app.ticket(ticketId)).json).toStrictEqual({
      ticketId, code, eventId: event.id, status: 'confirmed', checkedIn: true,
    });
    await cancel(app, event.id);
    expect((await app.ticket(ticketId)).json).toStrictEqual({
      ticketId, code, eventId: event.id, status: 'refunded', checkedIn: true,
    });
  });

  it('A04: id inexistente ou malformado, mesmo enorme, é 404 ticket_not_found', async () => {
    for (const id of ['tkt_naoexiste0', 'x', 'evt_naoexiste0', '%00', "'%3B--", 'a'.repeat(150), 'a'.repeat(3000)]) {
      expect(seen(await app.ticket(id)), id.slice(0, 40)).toEqual({
        status: 404,
        text: '{"error":"ticket_not_found"}',
      });
    }
  });
});

describe('F07-A05: autenticação antes de qualquer outra verificação', () => {
  const routes = [
    ['GET', '/api/partner/events'],
    ['GET', '/api/partner/tickets/tkt_naoexiste0'],
    ['POST', '/api/partner/events/evt_naoexiste0/purchases'],
    // ids que o roteador recusaria antes da chave se a rota tivesse parâmetro
    ['GET', `/api/partner/tickets/${'a'.repeat(300)}`],
    ['POST', `/api/partner/events/${'a'.repeat(300)}/purchases`],
  ] as const;

  it('sem chave, vazia, errada ou com sobra: 401 nas três rotas, mesmo com corpo ilegível', async () => {
    const before = await ticketCount();
    for (const [method, path] of routes) {
      for (const key of [null, '', 'errada', `${PARTNER_KEY}x`, PARTNER_KEY.slice(0, -1), PARTNER_KEY.toUpperCase()]) {
        const bodies = method === 'POST' ? ['{quebrado', '{}', purchaseBody()] : [undefined];
        for (const body of bodies) {
          expect(seen(await app.request(path, { method, key, body })), `${method} ${path.slice(0, 60)} ${key}`).toEqual(UNAUTHORIZED);
        }
      }
    }
    expect(seen(await app.request(routes[2][1], { method: 'POST', key: null, body: 'a=1', contentType: 'text/xml' }))).toEqual(UNAUTHORIZED);
    expect(await ticketCount()).toBe(before);
  });

  it('caminho codificado ou em forma absoluta não contorna a chave (falha fechada, spec 3.1)', async () => {
    const event = await newEvent(app);
    const real = await mustBuy(event.id);
    const before = await ticketCount();
    const targets: Array<[string, string]> = [
      ['GET', '/api/%70artner/events'],
      ['GET', '/%61pi/partner/events'],
      ['GET', `/api/%70artner/tickets/${real.ticketId}`],
      ['POST', `/api/%70artner/events/${event.id}/purchases`],
      ['GET', `${app.base}/api/partner/events`],
      ['POST', `${app.base}/api/partner/events/${event.id}/purchases`],
    ];
    for (const [method, target] of targets) {
      for (const key of [undefined, 'errada', PARTNER_KEY]) {
        const headers: Record<string, string> = {
          'content-type': 'application/json',
          origin: app.base,
          ...(key === undefined ? {} : { 'x-api-key': key }),
        };
        const res = await app.raw(method, target, headers, method === 'POST' ? purchaseBody() : '');
        expect(seen(res), `${method} ${target} ${key}`).toEqual(UNAUTHORIZED);
      }
    }
    expect(await ticketCount()).toBe(before);
    // O mesmo transporte, com o caminho canônico, funciona.
    expect((await app.raw('GET', '/api/partner/events', { 'x-api-key': PARTNER_KEY })).status).toBe(200);
  });

  it('rota de parceiro inexistente: 401 sem chave; com chave, o 404 padrão', async () => {
    const unknown = await app.request('/rota-que-nao-existe');
    for (const [method, path] of [
      ['GET', '/api/partner'],
      ['GET', '/api/partner/nada'],
      ['GET', '/api/partner/tickets/'],
      ['GET', '/api/partner/tickets/a/b'],
      ['POST', '/api/partner/events/evt_x/tickets'],
      ['POST', '/api/partner/events/a/b/purchases'],
    ] as const) {
      const body = method === 'POST' ? purchaseBody() : undefined;
      expect((await app.request(path, { method, body, key: null })).status, path).toBe(401);
      expect(seen(await app.request(path, { method, body })), path).toEqual(seen(unknown));
    }
  });
});

describe('F07-A06: corpo inválido é 422 invalid_request e não cria nada', () => {
  const invalid = { status: 422, text: '{"error":"invalid_request"}' };

  it('campo faltando, e-mail mal formado e cartão sem 16 dígitos', async () => {
    const event = await newEvent(app);
    const before = await ticketCount();
    const overrides: Array<Record<string, unknown>> = [
      { buyerEmail: undefined },
      { cardNumber: undefined },
      { buyerEmail: 'sem-arroba' },
      { buyerEmail: 'a@b' },
      { buyerEmail: ' a@example.com' },
      { buyerEmail: 'a\u0000@example.com' },
      { buyerEmail: `${'a'.repeat(250)}@example.com` },
      { buyerEmail: 42 },
      { cardNumber: 4000000000000001 },
      { cardNumber: '400000000000001' },
      { cardNumber: '40000000000000011' },
      { cardNumber: '400000000000000a' },
      { cardNumber: '4000 0000 0000 0001' },
      { cardNumber: '' },
    ];
    for (const over of overrides) {
      expect(seen(await app.buy(event.id, over)), JSON.stringify(over)).toEqual(invalid);
    }
    expect(await ticketCount()).toBe(before);
  });

  it('JSON malformado, corpo vazio, outro tipo de conteúdo e corpo gigante', async () => {
    const event = await newEvent(app);
    const path = `/api/partner/events/${event.id}/purchases`;
    const before = await ticketCount();
    const attempts: Array<[string | undefined, string | null]> = [
      ['{"cardNumber":"4000000000000001"', 'application/json'],
      ['', 'application/json'],
      [undefined, null],
      ['null', 'application/json'],
      ['[]', 'application/json'],
      ['"texto"', 'application/json'],
      ['{"__proto__":{"a":1},"buyerEmail":"a@example.com","cardNumber":"4000000000000001"}', 'application/json'],
      [purchaseBody(), 'text/plain'],
      [purchaseBody(), 'application/x-www-form-urlencoded'],
      ['buyerEmail=a%40example.com&cardNumber=4000000000000001', 'application/x-www-form-urlencoded'],
      [purchaseBody(), null],
      [purchaseBody(), ';;;'],
      [purchaseBody({ extra: 'x'.repeat(2_000_000) }), 'application/json'],
    ];
    for (const [body, contentType] of attempts) {
      const res = await app.request(path, { method: 'POST', body, contentType });
      expect(seen(res), `${contentType} ${body?.slice(0, 60)}`).toEqual(invalid);
    }
    expect(await ticketCount()).toBe(before);
    const withCharset = await app.request(path, {
      method: 'POST', body: purchaseBody(), contentType: 'application/json; charset=utf-8',
    });
    expect(withCharset.status).toBe(202);
  });

  it('campos a mais são ignorados: o parceiro não escolhe canal, conta nem preço', async () => {
    const event = await newEvent(app, { price: '10,00' });
    const res = await app.buy(event.id, {
      channel: 'storefront', participantId: app.participantId, paidCents: 1, eventId: 'evt_outro00000',
    });
    expect(res.status).toBe(202);
    const { rows } = await app.db.query(
      'SELECT event_id, channel, participant_id, paid_cents FROM tickets WHERE id = $1',
      [res.json.ticketId],
    );
    expect(rows).toEqual([{ event_id: event.id, channel: 'partner', participant_id: null, paid_cents: 1000 }]);
  });
});

describe('F07-A07 a A09: evento, vaga e precedência', () => {
  const notAvailable = { status: 404, text: '{"error":"event_not_available"}' };
  const soldOut = { status: 409, text: '{"error":"sold_out"}' };

  it('A07: inexistente, malformado, rascunho e cancelado', async () => {
    const draft = await newEvent(app, { publish: false });
    const cancelled = await newEvent(app);
    await cancel(app, cancelled.id);
    for (const id of ['evt_naoexiste0', 'x', '%00', 'a'.repeat(150), draft.id, cancelled.id]) {
      expect(seen(await app.buy(id)), id.slice(0, 40)).toEqual(notAvailable);
    }
  });

  it('A08 e A09: corpo, depois evento, depois vaga', async () => {
    const full = await newEvent(app, { capacity: 1 });
    await mustBuy(full.id, '0003');
    expect(seen(await app.buy(full.id))).toEqual(soldOut);
    for (const over of [{ buyerEmail: 'x' }, { cardNumber: '123' }, { cardNumber: undefined }]) {
      expect((await app.buy('evt_naoexiste0', over)).status).toBe(422);
      expect((await app.buy(full.id, over)).status).toBe(422);
    }
    expect(seen(await app.buy('evt_naoexiste0'))).toEqual(notAvailable);
    expect(seen(await app.buy(full.id))).toEqual(soldOut);
    // Cancelado e antes lotado: o evento vem antes da vaga.
    await cancel(app, full.id);
    expect(seen(await app.buy(full.id))).toEqual(notAvailable);
  });
});

describe('F07-A10: compra pela API não tem vínculo com conta', () => {
  it('com o e-mail de um participante, não aparece nos ingressos dele', async () => {
    const event = await newEvent(app);
    const { rows } = await app.db.query<{ email: string }>('SELECT email FROM users WHERE id = $1', [app.participantId]);
    const before = (await listByParticipant(app.participantId)).map((t) => t.id);
    const res = await app.buy(event.id, { buyerEmail: rows[0]?.email });
    expect(res.status).toBe(202);
    expect((await listByParticipant(app.participantId)).map((t) => t.id)).toEqual(before);
    expect((await events.getEvent(event.id))?.state).toBe('published');
  });
});
