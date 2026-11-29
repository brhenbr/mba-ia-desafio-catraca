import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb } from '../../src/core/db.ts';
import type { Db } from '../../src/core/types.ts';
import {
  cancelEvent,
  createEvent,
  getEvent,
  getEventsByIds,
  getOwnedEvent,
  listOnSale,
  listOwnedEvents,
  lockEvent,
  publishEvent,
  updateEvent,
  type EventView,
} from '../../src/modules/events/api.ts';
import { databaseUrl } from '../support/app-env.ts';
import { buildEventsApp, newActor, validInput, type EventsApp } from '../support/f02-events.ts';

let app: EventsApp;
let db: Db;

beforeAll(async () => {
  app = await buildEventsApp();
  db = createDb(databaseUrl(), { max: 4 });
});
afterAll(async () => {
  await db.close();
  await app.close();
});

async function row(id: string) {
  const res = await db.query<Record<string, unknown>>('SELECT * FROM events WHERE id = $1', [id]);
  return res.rows[0];
}

async function create(actor: string, over = {}): Promise<EventView> {
  const r = await createEvent(actor, validInput(over));
  if (!r.ok) throw new Error(`criação falhou: ${r.error}`);
  return r.value;
}

async function createPublished(actor: string, over = {}): Promise<EventView> {
  const ev = await create(actor, over);
  const r = await publishEvent(actor, ev.id);
  if (!r.ok) throw new Error(`publicação falhou: ${r.error}`);
  return r.value;
}

describe('F02-A01: criar evento', () => {
  it('nasce em rascunho, com preço em centavos inteiros e dono', async () => {
    const actor = newActor();
    const r = await createEvent(actor, validInput({ price: '100.00', capacity: 7 }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({
      ownerId: actor,
      name: 'Show no bar',
      venue: 'Bar do Zé',
      capacity: 7,
      priceCents: 10000,
      state: 'draft',
    });
    const stored = await row(r.value.id);
    expect(stored).toMatchObject({ price_cents: 10000, state: 'draft', published_at: null, cancelled_at: null });
    expect(typeof stored?.price_cents).toBe('number');
  });

  it('aceita vírgula e uma casa decimal', async () => {
    const r = await createEvent(newActor(), validInput({ price: '99,5' }));
    expect(r).toMatchObject({ ok: true, value: { priceCents: 9950 } });
  });
});

describe('F02-A02: entradas inválidas são rejeitadas e nada é gravado', () => {
  it.each([
    ['lotação 0', { capacity: 0 }, 'invalid_capacity'],
    ['lotação fracionária', { capacity: 1.5 }, 'invalid_capacity'],
    ['preço 0', { price: '0' }, 'invalid_price'],
    ['preço negativo', { price: '-5' }, 'invalid_price'],
    ['preço com 3 casas', { price: '10.123' }, 'invalid_price'],
    ['nome vazio', { name: '' }, 'invalid_name'],
    ['local vazio', { venue: '  ' }, 'invalid_venue'],
  ])('%s', async (_label, over, error) => {
    const actor = newActor();
    const r = await createEvent(actor, validInput(over));
    expect(r).toEqual({ ok: false, error });
    expect(await listOwnedEvents(actor)).toEqual([]);
  });
});

describe('F02-A03: data de início no futuro, também no resultado final da edição', () => {
  it('criar com ontem ou com o instante atual é rejeitado', async () => {
    const actor = newActor();
    const yesterday = new Date(app.fakeClock.now().getTime() - 24 * 3600_000);
    expect(await createEvent(actor, validInput({ startsAt: yesterday }))).toEqual({
      ok: false,
      error: 'invalid_start',
    });
    expect(await createEvent(actor, validInput({ startsAt: app.fakeClock.now() }))).toEqual({
      ok: false,
      error: 'invalid_start',
    });
    expect(await listOwnedEvents(actor)).toEqual([]);
  });

  it('editar para data passada é rejeitado e nada muda', async () => {
    const actor = newActor();
    const ev = await create(actor);
    const before = await row(ev.id);
    const r = await updateEvent(actor, ev.id, { startsAt: new Date('2026-11-30T12:00:00Z') });
    expect(r).toEqual({ ok: false, error: 'invalid_start' });
    expect(await row(ev.id)).toEqual(before);
  });

  it('a data do resultado final vale mesmo sem o patch mexer nela', async () => {
    const actor = newActor();
    const ev = await createPublished(actor);
    app.fakeClock.set(new Date(ev.startsAt.getTime() + 1000));
    try {
      expect(await updateEvent(actor, ev.id, { name: 'Outro nome' })).toEqual({
        ok: false,
        error: 'invalid_start',
      });
      // corrigir a data na mesma edição resolve
      const fixed = new Date(ev.startsAt.getTime() + 7 * 24 * 3600_000);
      const r = await updateEvent(actor, ev.id, { name: 'Outro nome', startsAt: fixed });
      expect(r).toMatchObject({ ok: true, value: { name: 'Outro nome' } });
    } finally {
      app.fakeClock.set('2026-12-01T12:00:00.000Z');
    }
  });

  it('F02-A09: rascunho com data vencida não publica', async () => {
    const actor = newActor();
    const ev = await create(actor);
    app.fakeClock.set(new Date(ev.startsAt.getTime() + 1000));
    try {
      expect(await publishEvent(actor, ev.id)).toEqual({ ok: false, error: 'invalid_start' });
      expect((await row(ev.id))?.state).toBe('draft');
    } finally {
      app.fakeClock.set('2026-12-01T12:00:00.000Z');
    }
  });
});

describe('F02-A04: eventos à venda', () => {
  it('rascunho não aparece; depois de publicar, aparece', async () => {
    const actor = newActor();
    const ev = await create(actor);
    expect((await listOnSale()).map((e) => e.id)).not.toContain(ev.id);
    const pub = await publishEvent(actor, ev.id);
    expect(pub).toMatchObject({ ok: true, value: { state: 'published' } });
    expect((await listOnSale()).map((e) => e.id)).toContain(ev.id);
  });

  it('ordena por data de início', async () => {
    const actor = newActor();
    const late = await createPublished(actor, { startsAt: new Date('2027-09-01T20:00:00Z') });
    const early = await createPublished(actor, { startsAt: new Date('2027-04-01T20:00:00Z') });
    const ids = (await listOnSale()).map((e) => e.id);
    expect(ids.indexOf(early.id)).toBeLessThan(ids.indexOf(late.id));
  });

  it('publicar duas vezes ou publicar cancelado é invalid_state', async () => {
    const actor = newActor();
    const ev = await createPublished(actor);
    expect(await publishEvent(actor, ev.id)).toEqual({ ok: false, error: 'invalid_state' });
    await cancelEvent(actor, ev.id);
    expect(await publishEvent(actor, ev.id)).toEqual({ ok: false, error: 'invalid_state' });
  });
});

describe('F02-A05 e A06: cancelar', () => {
  it('publicado vira cancelado, sai de à venda e nada mais é aceito, sem efeito', async () => {
    const actor = newActor();
    const ev = await createPublished(actor);
    const r = await cancelEvent(actor, ev.id);
    expect(r).toMatchObject({ ok: true, value: { state: 'cancelled' } });
    expect((await listOnSale()).map((e) => e.id)).not.toContain(ev.id);

    const frozen = await row(ev.id);
    expect(await updateEvent(actor, ev.id, { name: 'x' })).toEqual({ ok: false, error: 'event_cancelled' });
    expect(await updateEvent(actor, ev.id, { price: '1' })).toEqual({ ok: false, error: 'event_cancelled' });
    expect(await publishEvent(actor, ev.id)).toEqual({ ok: false, error: 'invalid_state' });
    expect(await cancelEvent(actor, ev.id)).toEqual({ ok: false, error: 'invalid_state' });
    expect(await row(ev.id)).toEqual(frozen);
  });

  it('rascunho não cancela (R11 só cancela publicado)', async () => {
    const actor = newActor();
    const ev = await create(actor);
    expect(await cancelEvent(actor, ev.id)).toEqual({ ok: false, error: 'invalid_state' });
    expect((await row(ev.id))?.state).toBe('draft');
  });
});

describe('F02-A07: preço muda, lotação não', () => {
  it('R$ 100,00 para R$ 150,00 dá 15000 centavos e mantém a lotação', async () => {
    const actor = newActor();
    const ev = await createPublished(actor, { price: '100,00', capacity: 9 });
    const r = await updateEvent(actor, ev.id, { price: '150,00' });
    expect(r).toMatchObject({ ok: true, value: { priceCents: 15000, capacity: 9, state: 'published' } });
    expect(await getEvent(ev.id)).toMatchObject({ priceCents: 15000, capacity: 9 });
  });

  it('campos omitidos mantêm o valor e a edição vale em rascunho e publicado', async () => {
    const actor = newActor();
    const ev = await create(actor, { name: 'Original', venue: 'Local 1' });
    const draft = await updateEvent(actor, ev.id, { venue: 'Local 2' });
    expect(draft).toMatchObject({ ok: true, value: { name: 'Original', venue: 'Local 2', state: 'draft' } });
    await publishEvent(actor, ev.id);
    const pub = await updateEvent(actor, ev.id, { name: 'Novo', capacity: 12 });
    expect(pub).toMatchObject({
      ok: true,
      value: { name: 'Novo', venue: 'Local 2', capacity: 12, priceCents: 10000, state: 'published' },
    });
  });

  it('valida o estado final na ordem de R01 e não grava quando falha', async () => {
    const actor = newActor();
    const ev = await create(actor);
    const before = await row(ev.id);
    const bad = { name: '', venue: '', startsAt: new Date(0), capacity: 0, price: '0' };
    expect(await updateEvent(actor, ev.id, bad)).toEqual({ ok: false, error: 'invalid_name' });
    expect(await updateEvent(actor, ev.id, { ...bad, name: 'x' })).toEqual({ ok: false, error: 'invalid_venue' });
    expect(await updateEvent(actor, ev.id, { ...bad, name: 'x', venue: 'y' })).toEqual({
      ok: false,
      error: 'invalid_start',
    });
    expect(await updateEvent(actor, ev.id, { capacity: 0 })).toEqual({ ok: false, error: 'invalid_capacity' });
    expect(await updateEvent(actor, ev.id, { price: '0,001' })).toEqual({ ok: false, error: 'invalid_price' });
    expect(await row(ev.id)).toEqual(before);
  });
});

describe('F02-A08: só o dono altera, e a negação é igual a "não existe"', () => {
  it('outro organizador, ator vazio e evento inexistente dão o mesmo resultado, sem efeito', async () => {
    const a = newActor();
    const b = newActor();
    const draft = await create(a);
    const pub = await createPublished(a);
    const before = [await row(draft.id), await row(pub.id)];
    const missing = 'evt_zzzzzzzzzz';

    for (const intruder of [b, '', 'usr_participante']) {
      for (const id of [draft.id, pub.id]) {
        const upd = await updateEvent(intruder, id, { name: 'invadido' });
        const pubr = await publishEvent(intruder, id);
        const can = await cancelEvent(intruder, id);
        expect(upd).toEqual(await updateEvent(intruder, missing, { name: 'invadido' }));
        expect(pubr).toEqual(await publishEvent(intruder, missing));
        expect(can).toEqual(await cancelEvent(intruder, missing));
        expect([upd, pubr, can]).toEqual(Array(3).fill({ ok: false, error: 'not_found' }));
      }
    }
    expect([await row(draft.id), await row(pub.id)]).toEqual(before);
  });

  it('a negação vem antes das demais regras (não vaza estado do evento alheio)', async () => {
    const a = newActor();
    const b = newActor();
    const ev = await createPublished(a);
    await cancelEvent(a, ev.id);
    // cancelado: o dono recebe event_cancelled, o intruso continua recebendo not_found
    expect(await updateEvent(a, ev.id, { name: 'x' })).toEqual({ ok: false, error: 'event_cancelled' });
    expect(await updateEvent(b, ev.id, { name: 'x' })).toEqual({ ok: false, error: 'not_found' });
    expect(await updateEvent(b, ev.id, { capacity: 0 })).toEqual({ ok: false, error: 'not_found' });
  });

  it('leituras por dono: getOwnedEvent e listOwnedEvents', async () => {
    const a = newActor();
    const b = newActor();
    const first = await create(a, { name: 'Primeiro' });
    const second = await create(a, { name: 'Segundo' });
    expect(await getOwnedEvent(a, first.id)).toMatchObject({ id: first.id, ownerId: a });
    expect(await getOwnedEvent(b, first.id)).toBeNull();
    expect(await getOwnedEvent(a, 'evt_zzzzzzzzzz')).toBeNull();
    expect((await listOwnedEvents(a)).map((e) => e.id)).toEqual([second.id, first.id]);
    expect(await listOwnedEvents(b)).toEqual([]);
  });
});

describe('F02-A10: identificador opaco', () => {
  it('é string evt_ + 10 caracteres, não inteiro sequencial, e único', async () => {
    const actor = newActor();
    const ids: string[] = [];
    for (let i = 0; i < 20; i++) ids.push((await create(actor)).id);
    for (const id of ids) {
      expect(typeof id).toBe('string');
      expect(id).toMatch(/^evt_[a-z0-9]{10}$/);
      expect(Number.isInteger(Number(id))).toBe(false);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('leituras e trava', () => {
  it('getEvent e getEventsByIds', async () => {
    const actor = newActor();
    const a = await create(actor);
    const b = await create(actor);
    expect(await getEvent(a.id)).toEqual(a);
    expect(await getEvent('evt_zzzzzzzzzz')).toBeNull();
    const map = await getEventsByIds([a.id, b.id, 'evt_zzzzzzzzzz']);
    expect([...map.keys()].sort()).toEqual([a.id, b.id].sort());
    expect((await getEventsByIds([])).size).toBe(0);
  });

  it('lockEvent lê sob FOR UPDATE: outra conexão não consegue travar a mesma linha', async () => {
    const actor = newActor();
    const ev = await create(actor);
    await db.tx(async (tx) => {
      const locked = await lockEvent(tx, ev.id);
      expect(locked).toEqual(ev);
      await expect(
        db.tx(async (other) => {
          await other.query('SELECT id FROM events WHERE id = $1 FOR UPDATE NOWAIT', [ev.id]);
        }),
      ).rejects.toMatchObject({ code: '55P03' });
    });
    expect(await db.tx((tx) => lockEvent(tx, 'evt_zzzzzzzzzz'))).toBeNull();
  });

  it('operações com tx participam da transação do chamador (rollback desfaz)', async () => {
    const actor = newActor();
    class Abort extends Error {}
    let id = '';
    await expect(
      db.tx(async (tx) => {
        const r = await createEvent(actor, validInput(), tx);
        if (r.ok) id = r.value.id;
        throw new Abort();
      }),
    ).rejects.toBeInstanceOf(Abort);
    expect(await row(id)).toBeUndefined();
  });
});

describe('restrições do banco (última defesa)', () => {
  const insert = (id: string, extra = '') =>
    db.query(
      `INSERT INTO events (id, owner_id, name, venue, starts_at, capacity, price_cents ${extra ? ', state, published_at, cancelled_at' : ''})
       VALUES ($1, 'o', 'n', 'v', now() + interval '1 day', 1, 100 ${extra})`,
      [id],
    );

  it('id fora do formato, estado e carimbos incoerentes são recusados', async () => {
    await expect(insert('1')).rejects.toMatchObject({ code: '23514' });
    await expect(insert('evt_ABCDEFGHIJ')).rejects.toMatchObject({ code: '23514' });
    await expect(insert('evt_aaaaaaaaaa', ", 'published', NULL, NULL")).rejects.toMatchObject({ code: '23514' });
    await expect(insert('evt_aaaaaaaaab', ", 'cancelled', now(), NULL")).rejects.toMatchObject({ code: '23514' });
    await expect(insert('evt_aaaaaaaaac', ", 'weird', NULL, NULL")).rejects.toMatchObject({ code: '23514' });
  });

  it('lotação e preço fora dos limites são recusados', async () => {
    for (const [cap, price] of [[0, 100], [100001, 100], [1, 0], [1, 100000001]]) {
      await expect(
        db.query(
          `INSERT INTO events (id, owner_id, name, venue, starts_at, capacity, price_cents)
           VALUES ('evt_bbbbbbbbbb', 'o', 'n', 'v', now(), $1, $2)`,
          [cap, price],
        ),
      ).rejects.toMatchObject({ code: '23514' });
    }
  });

  it('owner_id não tem chave estrangeira (F02 não depende de F01)', async () => {
    const res = await db.query<{ n: number }>(
      `SELECT count(*) AS n FROM pg_constraint WHERE conrelid = 'events'::regclass AND contype = 'f'`,
    );
    expect(res.rows[0]?.n).toBe(0);
  });
});
