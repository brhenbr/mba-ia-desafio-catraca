// Superfície /internal/tickets (contratos §4 e §12, ADR 0005).
import { afterAll, describe, expect, it } from 'vitest';
import { randomSuffix } from '../support/fixture-modules.ts';
import {
  auditViolations,
  buildTicketsApp,
  card,
  forceDue,
  newEvent,
  waitForStatus,
  TEST_TOKEN,
  type TicketsApp,
} from '../support/f03-tickets.ts';

let app: TicketsApp | undefined;

const call = async (method: 'GET' | 'POST', url: string, payload?: unknown, token: string | null = TEST_TOKEN) => {
  const res = await (app as TicketsApp).built.app.inject({
    method,
    url,
    headers: token ? { 'x-test-token': token } : {},
    ...(payload === undefined ? {} : { payload: payload as object }),
  });
  return { status: res.statusCode, body: res.body, json: () => res.json() };
};

describe('/internal/tickets no perfil de teste', () => {
  afterAll(async () => {
    if (!app) return;
    try {
      expect(await auditViolations(app.db)).toEqual({});
    } finally {
      await app.close();
      app = undefined;
    }
  });

  it('exige o X-Test-Token', async () => {
    app = await buildTicketsApp();
    for (const token of [null, 'errado']) {
      expect((await call('GET', '/internal/tickets?eventId=x', undefined, token)).status).toBe(401);
      expect((await call('POST', '/internal/tickets/purchase', {}, token)).status).toBe(401);
    }
  });

  it('compra, consulta, lista, busca por código, check-in, resumo e vagas', async () => {
    const t = app as TicketsApp;
    const event = await newEvent(t, { capacity: 2 });
    const other = await newEvent(t);
    const bought = await call('POST', '/internal/tickets/purchase', {
      channel: 'partner',
      buyerEmail: 'ana@example.com',
      eventId: event.id,
      cardNumber: card('0001'),
    });
    expect(bought.status).toBe(202);
    const { ticketId, code, status } = bought.json();
    expect(status).toBe('pending');
    expect(Object.keys(bought.json()).sort()).toEqual(['code', 'status', 'ticketId']);

    const one = (await call('GET', `/internal/tickets/${ticketId}`)).json();
    expect(one).toMatchObject({ id: ticketId, code, eventId: event.id, status: 'pending', checkedIn: false, statusChangedAt: null, paidCents: 10000, channel: 'partner', participantId: null });
    expect(one.authorizationId).toMatch(/^gwa_/);
    expect(one.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
    expect(JSON.stringify(one)).not.toContain('ana@example.com');

    expect((await call('GET', `/internal/tickets?eventId=${event.id}`)).json().tickets).toEqual([one]);
    expect((await call('GET', `/internal/tickets/by-code?eventId=${event.id}&code=${code}`)).json()).toEqual(one);

    const early = await call('POST', `/internal/tickets/${ticketId}/check-in`, { eventId: event.id });
    expect([early.status, early.json()]).toEqual([409, { error: 'not_confirmed' }]);
    await forceDue(t.db, ticketId);
    await waitForStatus(t.db, ticketId, 'confirmed');
    expect((await call('GET', `/internal/tickets/${ticketId}`)).json().statusChangedAt).toMatch(/Z$/);
    const first = await call('POST', `/internal/tickets/${ticketId}/check-in`, { eventId: event.id });
    expect([first.status, first.json()]).toEqual([200, { ticketId, checkedIn: true }]);
    const again = await call('POST', `/internal/tickets/${ticketId}/check-in`, { eventId: event.id });
    expect([again.status, again.json()]).toEqual([409, { error: 'already_used' }]);

    expect((await call('GET', `/internal/tickets/summary?eventId=${event.id}`)).json()).toEqual({
      byStatus: { pending: 0, confirmed: 1, declined: 0, cancelled: 0, refunded: 0 },
      checkedInConfirmed: 1,
      confirmedPaidCents: 10000,
      occupied: 1,
    });
    expect((await call('GET', `/internal/tickets/seats?eventIds=${event.id},${other.id},evt_naoexiste0`)).json()).toEqual({
      seats: { [event.id]: { occupied: 1, available: 1 }, [other.id]: { occupied: 0, available: 5 } },
    });
    // o oráculo do núcleo (SQL direto) concorda
    expect((await call('GET', `/internal/audit/event/${event.id}`)).json()).toEqual({
      byStatus: { pending: 0, confirmed: 1, declined: 0, cancelled: 0, refunded: 0 },
      checkedIn: 1,
      paidCents: 10000,
      occupied: 1,
    });
  });

  it('códigos de erro do contrato, sem ecoar o que foi enviado', async () => {
    const t = app as TicketsApp;
    const full = await newEvent(t, { capacity: 1 });
    const draft = await newEvent(t, { publish: false });
    const pan = card('7777');
    const buy = (over: Record<string, unknown>) =>
      call('POST', '/internal/tickets/purchase', { channel: 'partner', buyerEmail: `x-${randomSuffix()}@example.com`, eventId: full.id, cardNumber: pan, ...over });
    expect((await buy({})).status).toBe(202);
    const cases: Array<[Record<string, unknown>, number, string]> = [
      [{}, 409, 'sold_out'],
      [{ eventId: draft.id }, 404, 'event_not_available'],
      [{ eventId: 'evt_naoexiste0' }, 404, 'event_not_available'],
      [{ eventId: 'evt_\u0000' }, 404, 'event_not_available'],
      [{ cardNumber: '123' }, 422, 'invalid_card'],
      [{ cardNumber: 4000000000000001 }, 422, 'invalid_card'],
      [{ cardNumber: undefined }, 422, 'invalid_card'],
      [{ channel: 'outro' }, 422, 'invalid_request'],
      [{ buyerEmail: undefined }, 422, 'invalid_request'],
      [{ buyerEmail: '' }, 422, 'invalid_request'],
      [{ buyerEmail: `${'a'.repeat(260)}@x.com` }, 422, 'invalid_request'],
      [{ buyerEmail: 'a\u0000@x.com' }, 422, 'invalid_request'],
      [{ participantId: t.participantId }, 422, 'invalid_request'],
      [{ eventId: undefined }, 422, 'invalid_request'],
      [{ extra: pan }, 422, 'invalid_request'],
    ];
    for (const [over, status, error] of cases) {
      const res = await buy(over);
      expect([res.status, res.json()], JSON.stringify(over)).toEqual([status, { error }]);
    }
    // participante que não é conta: a chave estrangeira recusa e nada fica
    const open = await newEvent(t);
    const ghost = await call('POST', '/internal/tickets/purchase', { channel: 'storefront', participantId: 'usr_fantasma00', eventId: open.id, cardNumber: pan });
    expect([ghost.status, ghost.json()]).toEqual([422, { error: 'invalid_request' }]);
    const real = await call('POST', '/internal/tickets/purchase', { channel: 'storefront', participantId: t.participantId, eventId: open.id, cardNumber: pan });
    expect(real.status).toBe(202);

    const malformed = await t.built.app.inject({ method: 'POST', url: '/internal/tickets/purchase', headers: { 'x-test-token': TEST_TOKEN, 'content-type': 'application/json' }, payload: `{"cardNumber":"${pan}"` });
    expect([malformed.statusCode, malformed.json()]).toEqual([400, { error: 'invalid_request' }]);

    for (const url of ['/internal/tickets/tkt_naoexiste0', '/internal/tickets/tkt_%00', `/internal/tickets/by-code?eventId=${full.id}&code=ZZZZZZZZ`]) {
      const res = await call('GET', url);
      expect([res.status, res.json()], url).toEqual([404, { error: 'ticket_not_found' }]);
    }
    const unknown = await call('POST', '/internal/tickets/tkt_naoexiste0/check-in', { eventId: full.id });
    expect([unknown.status, unknown.json()]).toEqual([404, { error: 'ticket_not_found' }]);
    for (const url of ['/internal/tickets', '/internal/tickets/summary', '/internal/tickets/seats', '/internal/tickets/by-code?eventId=x']) {
      expect((await call('GET', url)).status, url).toBe(422);
    }
    expect((await call('POST', '/internal/tickets/x/check-in', {})).status).toBe(422);
  });
});

describe('/internal/tickets no modo padrão', () => {
  it('não existe: responde a mesma página de qualquer rota desconhecida (ADR 0005 item 7)', async () => {
    app = await buildTicketsApp({ profile: 'default', delays: 'real' });
    try {
      const unknown = await call('GET', '/rota-que-nao-existe');
      for (const [method, url] of [
        ['GET', '/internal/tickets?eventId=x'],
        ['GET', '/internal/tickets/summary?eventId=x'],
        ['POST', '/internal/tickets/purchase'],
      ] as const) {
        const res = await call(method, url);
        expect([res.status, res.body], url).toEqual([404, unknown.body]);
      }
    } finally {
      await app.close();
      app = undefined;
    }
  });
});
