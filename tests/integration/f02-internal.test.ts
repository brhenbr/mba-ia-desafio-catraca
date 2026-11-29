import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildEventsApp, newActor, TEST_TOKEN, type EventsApp } from '../support/f02-events.ts';

const H = { 'x-test-token': TEST_TOKEN };

describe('F02 /internal/events (perfil de teste)', () => {
  let app: EventsApp;
  beforeAll(async () => {
    app = await buildEventsApp({ test: true });
  });
  afterAll(() => app.close());

  const call = async (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: unknown) => {
    const res = await app.app.inject({ method, url, headers: H, payload: payload as never });
    return { status: res.statusCode, body: res.json() as Record<string, unknown> };
  };
  const body = (over: Record<string, unknown> = {}) => ({
    actorId: newActor(),
    name: 'Show',
    venue: 'Bar',
    startsAt: '2027-03-01T20:00',
    capacity: 5,
    price: '100.00',
    ...over,
  });
  const created = async (over: Record<string, unknown> = {}) => {
    const b = body(over);
    const r = await call('POST', '/internal/events', b);
    expect(r.status).toBe(201);
    return { actorId: b.actorId as string, id: r.body.id as string, body: r.body };
  };

  it('sem X-Test-Token ou com token errado: 401 em todas as rotas', async () => {
    const routes: Array<['GET' | 'POST' | 'PATCH', string]> = [
      ['POST', '/internal/events'],
      ['GET', '/internal/events/on-sale'],
      ['GET', '/internal/events/evt_x'],
      ['PATCH', '/internal/events/evt_x'],
      ['POST', '/internal/events/evt_x/publish'],
      ['POST', '/internal/events/evt_x/cancel'],
    ];
    for (const [method, url] of routes) {
      for (const headers of [{}, { 'x-test-token': 'errado' }]) {
        const res = await app.app.inject({ method, url, headers, payload: {} as never });
        expect(res.statusCode, `${method} ${url}`).toBe(401);
      }
    }
  });

  it('F02-A01: cria em rascunho; devolve centavos e startsAt com -03:00', async () => {
    const { body: ev, actorId } = await created({ price: '100.00', startsAt: '2027-03-01T20:00' });
    expect(ev).toMatchObject({
      ownerId: actorId,
      name: 'Show',
      venue: 'Bar',
      startsAt: '2027-03-01T20:00:00-03:00',
      capacity: 5,
      priceCents: 10000,
      state: 'draft',
    });
    expect(ev.id).toMatch(/^evt_[a-z0-9]{10}$/); // A10
    const got = await call('GET', `/internal/events/${ev.id}`);
    expect(got).toEqual({ status: 200, body: ev });
  });

  it('F02-A01: startsAt aceita ISO com deslocamento explícito', async () => {
    const { body: ev } = await created({ startsAt: '2027-03-01T23:00:00Z' });
    expect(ev.startsAt).toBe('2027-03-01T20:00:00-03:00');
  });

  it('F02-A02 e A03: validação responde 422 com o código, e nada é criado', async () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ name: '' }, 'invalid_name'],
      [{ venue: '' }, 'invalid_venue'],
      [{ startsAt: '2026-11-27T20:00' }, 'invalid_start'], // ontem
      [{ startsAt: undefined }, 'invalid_start'],
      [{ startsAt: 'amanhã' }, 'invalid_start'],
      [{ startsAt: '2027-02-31T10:00' }, 'invalid_start'],
      [{ capacity: 0 }, 'invalid_capacity'],
      [{ capacity: 2.5 }, 'invalid_capacity'],
      [{ capacity: '5' }, 'invalid_capacity'],
      [{ price: '0' }, 'invalid_price'],
      [{ price: '-1' }, 'invalid_price'],
      [{ price: '1.234' }, 'invalid_price'],
      [{ price: 100 }, 'invalid_price'],
    ];
    for (const [over, error] of cases) {
      const b = body(over);
      expect(await call('POST', '/internal/events', b), JSON.stringify(over)).toEqual({
        status: 422,
        body: { error },
      });
    }
    expect(await call('POST', '/internal/events', body({ actorId: undefined }))).toEqual({
      status: 422,
      body: { error: 'invalid_actor' },
    });
  });

  it('F02-A03: data de hoje ou ontem pelo relógio da aplicação é rejeitada', async () => {
    const now = (await call('GET', '/internal/clock')).body.now as string;
    expect((await call('POST', '/internal/events', body({ startsAt: now }))).body).toEqual({
      error: 'invalid_start',
    });
  });

  it('F02-A04, A05, A06: rascunho fora de à venda; publicar, aparecer; cancelar, sair e travar', async () => {
    const ev = await created();
    const onSale = async () =>
      ((await call('GET', '/internal/events/on-sale')).body.events as Array<{ id: string }>).map((e) => e.id);
    expect(await onSale()).not.toContain(ev.id);

    expect(await call('POST', `/internal/events/${ev.id}/cancel`, { actorId: ev.actorId })).toEqual({
      status: 409,
      body: { error: 'invalid_state' }, // A06
    });

    const pub = await call('POST', `/internal/events/${ev.id}/publish`, { actorId: ev.actorId });
    expect(pub).toMatchObject({ status: 200, body: { state: 'published' } });
    expect(await onSale()).toContain(ev.id);

    const can = await call('POST', `/internal/events/${ev.id}/cancel`, { actorId: ev.actorId });
    expect(can).toMatchObject({ status: 200, body: { state: 'cancelled' } });
    expect(await onSale()).not.toContain(ev.id);

    const frozen = (await call('GET', `/internal/events/${ev.id}`)).body;
    const attempts = [
      await call('PATCH', `/internal/events/${ev.id}`, { actorId: ev.actorId, name: 'x' }),
      await call('POST', `/internal/events/${ev.id}/publish`, { actorId: ev.actorId }),
      await call('POST', `/internal/events/${ev.id}/cancel`, { actorId: ev.actorId }),
    ];
    expect(attempts).toEqual([
      { status: 409, body: { error: 'event_cancelled' } },
      { status: 409, body: { error: 'invalid_state' } },
      { status: 409, body: { error: 'invalid_state' } },
    ]);
    expect((await call('GET', `/internal/events/${ev.id}`)).body).toEqual(frozen);
  });

  it('F02-A07: preço de R$ 100,00 para R$ 150,00; lotação mantida', async () => {
    const ev = await created({ price: '100.00', capacity: 8 });
    const r = await call('PATCH', `/internal/events/${ev.id}`, { actorId: ev.actorId, price: '150.00' });
    expect(r).toMatchObject({ status: 200, body: { priceCents: 15000, capacity: 8 } });
  });

  it('F02-A03: edição valida a data do resultado final (relógio avançado por /internal/clock)', async () => {
    const ev = await created();
    await call('POST', `/internal/events/${ev.id}/publish`, { actorId: ev.actorId });
    await call('POST', '/internal/clock', { advanceMs: 400 * 24 * 3600_000 });
    try {
      expect(await call('PATCH', `/internal/events/${ev.id}`, { actorId: ev.actorId, name: 'Outro' })).toEqual({
        status: 422,
        body: { error: 'invalid_start' },
      });
    } finally {
      await call('POST', '/internal/clock', {});
    }
    expect((await call('GET', `/internal/events/${ev.id}`)).body.name).toBe('Show');
  });

  it('F02-A09: rascunho com data vencida não publica (relógio avançado)', async () => {
    const ev = await created();
    await call('POST', '/internal/clock', { advanceMs: 400 * 24 * 3600_000 });
    try {
      expect(await call('POST', `/internal/events/${ev.id}/publish`, { actorId: ev.actorId })).toEqual({
        status: 422,
        body: { error: 'invalid_start' },
      });
    } finally {
      await call('POST', '/internal/clock', {});
    }
    expect((await call('GET', `/internal/events/${ev.id}`)).body.state).toBe('draft');
  });

  it('F02-A08: outro dono e ninguém recebem a mesma resposta de evento inexistente', async () => {
    const ev = await created();
    await call('POST', `/internal/events/${ev.id}/publish`, { actorId: ev.actorId });
    const before = (await call('GET', `/internal/events/${ev.id}`)).body;
    const intruders: Array<Record<string, unknown>> = [{ actorId: newActor() }, {}, { actorId: '' }, { actorId: 7 }];
    for (const who of intruders) {
      for (const [method, suffix, extra] of [
        ['PATCH', '', { name: 'invadido', capacity: 0 }],
        ['POST', '/publish', {}],
        ['POST', '/cancel', {}],
      ] as const) {
        const real = await call(method, `/internal/events/${ev.id}${suffix}`, { ...who, ...extra });
        const ghost = await call(method, `/internal/events/evt_zzzzzzzzzz${suffix}`, { ...who, ...extra });
        expect(real).toEqual({ status: 404, body: { error: 'not_found' } });
        expect(real).toEqual(ghost);
      }
    }
    expect((await call('GET', `/internal/events/${ev.id}`)).body).toEqual(before);
  });

  it('evento inexistente e corpo malformado', async () => {
    expect(await call('GET', '/internal/events/evt_zzzzzzzzzz')).toEqual({
      status: 404,
      body: { error: 'not_found' },
    });
    const bad = await app.app.inject({
      method: 'POST',
      url: '/internal/events',
      headers: { ...H, 'content-type': 'application/json' },
      payload: '{nao e json',
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toEqual({ error: 'invalid_request' });
  });
});

describe('F02 fora do perfil de teste', () => {
  let app: EventsApp;
  beforeAll(async () => {
    app = await buildEventsApp();
  });
  afterAll(() => app.close());

  it('/internal/events responde o mesmo 404 de rota desconhecida, mesmo com token', async () => {
    const unknown = await app.app.inject('/rota-que-nao-existe');
    for (const [method, url] of [
      ['POST', '/internal/events'],
      ['GET', '/internal/events/on-sale'],
      ['GET', '/internal/events/evt_x'],
      ['PATCH', '/internal/events/evt_x'],
      ['POST', '/internal/events/evt_x/publish'],
    ] as const) {
      const res = await app.app.inject({ method, url, headers: H, payload: {} as never });
      expect(res.statusCode, url).toBe(404);
      expect(res.body, url).toBe(unknown.body);
    }
  });
});
