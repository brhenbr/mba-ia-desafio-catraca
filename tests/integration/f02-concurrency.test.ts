import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb } from '../../src/core/db.ts';
import type { Db, Tx } from '../../src/core/types.ts';
import {
  cancelEvent,
  createEvent,
  getEvent,
  publishEvent,
  registerCancellationHandler,
  updateEvent,
  type EventView,
} from '../../src/modules/events/api.ts';
import {
  createEventsService,
  type EventsService,
  type LockEventFn,
} from '../../src/modules/events/domain/service.ts';
import { databaseUrl } from '../support/app-env.ts';
import { burst, fulfilled } from '../support/burst.ts';
import { buildEventsApp, newActor, validInput, type EventsApp } from '../support/f02-events.ts';
import { randomSuffix } from '../support/fixture-modules.ts';
import { FakeClock } from '../support/fakes.ts';
import { rounds } from '../support/gate-level.ts';

let app: EventsApp;
let db: Db;
const simTable = `f02_sim_${randomSuffix()}`;
const cancelCalls = new Map<string, number>();

beforeAll(async () => {
  app = await buildEventsApp();
  db = createDb(databaseUrl(), { max: 20 });
  await db.query(`CREATE TABLE ${simTable} (event_id text NOT NULL, n serial)`);
  registerCancellationHandler({
    async onEventCancelled(_tx, eventId) {
      cancelCalls.set(eventId, (cancelCalls.get(eventId) ?? 0) + 1);
    },
  });
});
afterAll(async () => {
  await db.query(`DROP TABLE IF EXISTS ${simTable}`);
  await db.close();
  await app.close();
});

async function newPublished(svc?: EventsService, over = {}): Promise<{ actor: string; ev: EventView }> {
  const actor = newActor();
  const create = svc ? svc.createEvent : createEvent;
  const publish = svc ? svc.publishEvent : publishEvent;
  const r = await create(actor, validInput(over));
  if (!r.ok) throw new Error(r.error);
  const p = await publish(actor, r.value.id);
  if (!p.ok) throw new Error(p.error);
  return { actor, ev: p.value };
}

describe('F02 concorrência: edição, publicação e cancelamento disputam a trava do evento', () => {
  it('edição x cancelamento: a edição ou vale antes do cancelamento ou é recusada; nunca depois', async () => {
    const n = rounds({ fast: 10, full: 50 });
    let editedFirst = 0;
    let cancelledFirst = 0;
    for (let i = 0; i < n; i++) {
      const { actor, ev } = await newPublished();
      const results = await burst<unknown>(2, (k) =>
        k === 0 ? updateEvent(actor, ev.id, { price: '150,00' }) : cancelEvent(actor, ev.id),
      );
      const [upd, can] = fulfilled(results) as unknown as [
        Awaited<ReturnType<typeof updateEvent>>,
        Awaited<ReturnType<typeof cancelEvent>>,
      ];
      expect(can.ok, `rodada ${i}: cancelar sempre vence ou segue a edição`).toBe(true);
      const final = await getEvent(ev.id);
      expect(final?.state).toBe('cancelled');
      if (upd.ok) {
        expect(final?.priceCents).toBe(15000);
        editedFirst++;
      } else {
        expect(upd).toEqual({ ok: false, error: 'event_cancelled' });
        expect(final?.priceCents).toBe(10000);
        cancelledFirst++;
      }
    }
    expect(editedFirst + cancelledFirst).toBe(n);
  });

  it('publicar x publicar (10 simultâneos): exatamente um sucesso', async () => {
    const n = rounds({ fast: 3, full: 20 });
    for (let i = 0; i < n; i++) {
      const actor = newActor();
      const r = await createEvent(actor, validInput());
      if (!r.ok) throw new Error(r.error);
      const results = fulfilled(await burst(10, () => publishEvent(actor, r.value.id)));
      expect(results.filter((x) => x.ok)).toHaveLength(1);
      expect(results.filter((x) => !x.ok)).toEqual(Array(9).fill({ ok: false, error: 'invalid_state' }));
    }
  });

  it('cancelar x cancelar (10 simultâneos): um sucesso e o tratador roda uma só vez', async () => {
    const n = rounds({ fast: 3, full: 20 });
    for (let i = 0; i < n; i++) {
      const { actor, ev } = await newPublished();
      const results = fulfilled(await burst(10, () => cancelEvent(actor, ev.id)));
      expect(results.filter((x) => x.ok)).toHaveLength(1);
      expect(results.filter((x) => !x.ok)).toEqual(Array(9).fill({ ok: false, error: 'invalid_state' }));
      expect(cancelCalls.get(ev.id)).toBe(1);
    }
  });

  it('dois eventos distintos não se bloqueiam (trava é por evento)', async () => {
    const a = await newPublished();
    const b = await newPublished();
    await db.tx(async (tx) => {
      await tx.query('SELECT id FROM events WHERE id = $1 FOR UPDATE', [a.ev.id]);
      const other = await cancelEvent(b.actor, b.ev.id); // outra conexão, outro evento
      expect(other.ok).toBe(true);
    });
  });
});

describe('F02 portas (ADR 0002 e 0003)', () => {
  const svc = () => createEventsService({ db, clock: new FakeClock() });

  it('sem leitor registrado, ocupadas vale 0 e reduzir a lotação é aceito', async () => {
    const s = svc();
    const { actor, ev } = await newPublished(s, { capacity: 10 });
    expect(await s.updateEvent(actor, ev.id, { capacity: 1 })).toMatchObject({ ok: true, value: { capacity: 1 } });
  });

  it('R03: lotação nunca fica abaixo das ocupadas; igual às ocupadas é aceito; só consulta ao reduzir', async () => {
    const s = svc();
    const calls: Array<{ tx: Tx; eventId: string }> = [];
    s.registerOccupancyReader({
      async occupied(tx, eventId) {
        calls.push({ tx, eventId });
        return 2;
      },
    });
    const { actor, ev } = await newPublished(s, { capacity: 5 });

    expect(await s.updateEvent(actor, ev.id, { capacity: 1 })).toEqual({ ok: false, error: 'capacity_below_occupied' });
    expect((await getEvent(ev.id))?.capacity).toBe(5);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.eventId).toBe(ev.id);

    expect(await s.updateEvent(actor, ev.id, { capacity: 2 })).toMatchObject({ ok: true, value: { capacity: 2 } });
    expect(calls).toHaveLength(2);

    // aumentar, repetir o valor ou editar outro campo não consulta a porta
    await s.updateEvent(actor, ev.id, { capacity: 3 });
    await s.updateEvent(actor, ev.id, { capacity: 3 });
    await s.updateEvent(actor, ev.id, { name: 'Outro' });
    expect(calls).toHaveLength(2);
  });

  it('R03: precedência: validação de R01 vem antes da porta', async () => {
    const s = svc();
    let called = 0;
    s.registerOccupancyReader({ occupied: async () => ((called++), 99) });
    const { actor, ev } = await newPublished(s, { capacity: 5 });
    expect(await s.updateEvent(actor, ev.id, { capacity: 0 })).toEqual({ ok: false, error: 'invalid_capacity' });
    expect(called).toBe(0);
  });

  it('o segundo leitor é erro de programação', () => {
    const s = svc();
    s.registerOccupancyReader({ occupied: async () => 0 });
    expect(() => s.registerOccupancyReader({ occupied: async () => 0 })).toThrow(/já registrado/);
  });

  it('cancelamento: tratadores rodam na ordem, na mesma transação, depois de marcar cancelado', async () => {
    const s = svc();
    const log: string[] = [];
    let seenInside: string | undefined;
    let seenOutside: string | undefined;
    s.registerCancellationHandler({
      async onEventCancelled(tx, eventId) {
        log.push('a');
        seenInside = (await tx.query<{ state: string }>('SELECT state FROM events WHERE id = $1', [eventId])).rows[0]?.state;
        seenOutside = (await db.query<{ state: string }>('SELECT state FROM events WHERE id = $1', [eventId])).rows[0]?.state;
      },
    });
    s.registerCancellationHandler({ onEventCancelled: async () => void log.push('b') });
    const { actor, ev } = await newPublished(s);
    expect(await s.cancelEvent(actor, ev.id)).toMatchObject({ ok: true });
    expect(log).toEqual(['a', 'b']);
    expect(seenInside).toBe('cancelled');
    expect(seenOutside).toBe('published'); // ainda não confirmado para outras conexões
    expect((await getEvent(ev.id))?.state).toBe('cancelled');
  });

  it('tratador que falha desfaz o cancelamento inteiro: o evento continua publicado', async () => {
    const s = svc();
    const marks = `f02_marks_${randomSuffix()}`;
    await db.query(`CREATE TABLE ${marks} (event_id text)`);
    try {
      s.registerCancellationHandler({
        onEventCancelled: async (tx, id) => void (await tx.query(`INSERT INTO ${marks} VALUES ($1)`, [id])),
      });
      s.registerCancellationHandler({
        onEventCancelled: async () => {
          throw new Error('falha injetada');
        },
      });
      const { actor, ev } = await newPublished(s);
      await expect(s.cancelEvent(actor, ev.id)).rejects.toThrow('falha injetada');
      const row = (await db.query<{ state: string; cancelled_at: Date | null }>(
        'SELECT state, cancelled_at FROM events WHERE id = $1',
        [ev.id],
      )).rows[0];
      expect(row).toEqual({ state: 'published', cancelled_at: null });
      expect((await db.query(`SELECT 1 FROM ${marks}`)).rowCount).toBe(0); // efeito do 1º tratador desfeito
    } finally {
      await db.query(`DROP TABLE ${marks}`);
    }
  });
});

describe('F02 R03 x R07: reduzir a lotação e comprar ao mesmo tempo', () => {
  /** Compra simulada (F03 ainda não existe): protocolo da ADR 0002, trava do evento e contagem. */
  async function simulatedPurchase(s: EventsService, eventId: string): Promise<'accepted' | 'sold_out'> {
    return db.tx(async (tx) => {
      const ev = await s.lockEvent(tx, eventId);
      if (!ev || ev.state !== 'published') return 'sold_out';
      const occ = Number((await tx.query<{ n: number }>(`SELECT count(*) AS n FROM ${simTable} WHERE event_id = $1`, [eventId])).rows[0]?.n);
      if (occ >= ev.capacity) return 'sold_out';
      await tx.query(`INSERT INTO ${simTable} (event_id) VALUES ($1)`, [eventId]);
      return 'accepted';
    });
  }
  const occupiedOf = async (eventId: string) =>
    Number((await db.query<{ n: number }>(`SELECT count(*) AS n FROM ${simTable} WHERE event_id = $1`, [eventId])).rows[0]?.n);

  async function seeded(s: EventsService, filled: number, capacity: number) {
    const { actor, ev } = await newPublished(s, { capacity });
    for (let i = 0; i < filled; i++) await db.query(`INSERT INTO ${simTable} (event_id) VALUES ($1)`, [ev.id]);
    return { actor, ev };
  }

  const withReader = (s: EventsService) =>
    s.registerOccupancyReader({
      async occupied(tx, eventId) {
        return Number((await tx.query<{ n: number }>(`SELECT count(*) AS n FROM ${simTable} WHERE event_id = $1`, [eventId])).rows[0]?.n);
      },
    });

  it('lotação 5 com 4 ocupadas, redução para 4 e compra simultâneas: ocupadas nunca excedem a lotação final', async () => {
    const n = rounds({ fast: 10, full: 50 });
    const outcomes = new Set<string>();
    for (let i = 0; i < n; i++) {
      const s = createEventsService({ db, clock: new FakeClock() });
      withReader(s);
      const { actor, ev } = await seeded(s, 4, 5);
      const results = await burst<unknown>(2, (k) =>
        k === 0 ? s.updateEvent(actor, ev.id, { capacity: 4 }) : simulatedPurchase(s, ev.id),
      );
      const [upd, buy] = fulfilled(results) as unknown as [Awaited<ReturnType<typeof s.updateEvent>>, 'accepted' | 'sold_out'];
      const final = await getEvent(ev.id);
      const occ = await occupiedOf(ev.id);
      expect(occ, `rodada ${i}: ocupadas excedem a lotação`).toBeLessThanOrEqual(final?.capacity ?? 0);
      // desfechos legítimos: (4, sold_out) ou (5, aceita com redução recusada)
      if (upd.ok) {
        expect([final?.capacity, buy, occ]).toEqual([4, 'sold_out', 4]);
      } else {
        expect(upd).toEqual({ ok: false, error: 'capacity_below_occupied' });
        expect([final?.capacity, buy, occ]).toEqual([5, 'accepted', 5]);
      }
      outcomes.add(upd.ok ? 'reduced' : 'purchased');
    }
    expect(outcomes.size).toBeGreaterThanOrEqual(1);
  });

  /**
   * Intercalação determinística (sem sleep para provocar coincidência): a edição lê as ocupadas, avisa
   * e espera a compra terminar por até 400 ms; a compra só começa depois do aviso.
   * Com a trava do evento, a compra fica bloqueada e a espera expira; sem a trava, a compra conclui
   * no meio da edição e o invariante quebra.
   */
  async function interleaved(lockEvent?: LockEventFn) {
    const s = createEventsService({ db, clock: new FakeClock(), lockEvent });
    let readDone!: () => void;
    const read = new Promise<void>((r) => (readDone = r));
    let purchaseDone!: () => void;
    const purchased = new Promise<void>((r) => (purchaseDone = r));
    s.registerOccupancyReader({
      async occupied(tx, eventId) {
        const count = Number((await tx.query<{ n: number }>(`SELECT count(*) AS n FROM ${simTable} WHERE event_id = $1`, [eventId])).rows[0]?.n);
        readDone();
        await Promise.race([purchased, new Promise((r) => setTimeout(r, 400))]);
        return count;
      },
    });
    const { actor, ev } = await seeded(s, 4, 5);
    const update = s.updateEvent(actor, ev.id, { capacity: 4 });
    await read;
    const buy = simulatedPurchase(s, ev.id).finally(purchaseDone);
    const [upd, bought] = await Promise.all([update, buy]);
    return { upd, bought, capacity: (await getEvent(ev.id))?.capacity ?? 0, occupied: await occupiedOf(ev.id) };
  }

  it('com a trava, a compra espera a edição e é recusada: invariante preservado', async () => {
    const r = await interleaved();
    expect(r.upd.ok).toBe(true);
    expect(r).toMatchObject({ bought: 'sold_out', capacity: 4, occupied: 4 });
  });

  it('mutação: lockEvent sem FOR UPDATE quebra o invariante (prova que o teste detecta a falta da trava)', async () => {
    const noLock: LockEventFn = async (tx, id) => {
      const res = await tx.query<{ id: string; owner_id: string; name: string; venue: string; starts_at: Date; capacity: number; price_cents: number; state: EventView['state'] }>(
        'SELECT id, owner_id, name, venue, starts_at, capacity, price_cents, state FROM events WHERE id = $1',
        [id],
      );
      const r = res.rows[0];
      return r
        ? { id: r.id, ownerId: r.owner_id, name: r.name, venue: r.venue, startsAt: r.starts_at, capacity: r.capacity, priceCents: r.price_cents, state: r.state }
        : null;
    };
    const r = await interleaved(noLock);
    expect(r.occupied).toBeGreaterThan(r.capacity); // 5 ocupadas com lotação 4: violação detectada
  });
});
