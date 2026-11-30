// Teste do teste (integridade-concorrencia.md §5.4) e prova do repasse de `overrides` (contratos §12),
// tudo por `buildApp`, sem instanciar serviço à mão. Cada mutação PRECISA produzir a violação.
import { describe, expect, it } from 'vitest';
import { cancelEvent, lockEvent, updateEvent, type EventView } from '../../src/modules/events/api.ts';
import type { Tx } from '../../src/core/types.ts';
import { burst, fulfilled } from '../support/burst.ts';
import {
  auditViolations,
  buildTicketsApp,
  buyAsPartner,
  cancel,
  directOccupied,
  expectBlocked,
  holdTransaction,
  mustBuy,
  mustBuyConfirmed,
  newEvent,
  sleep,
  statusOf,
  type TicketsApp,
} from '../support/f03-tickets.ts';

/** Barreira de uma leitura mutante: `arrived` quando ela já leu; só segue depois de `release()`. */
interface Hold {
  arrived: Promise<void>;
  release(): void;
  reach(): void;
  released: Promise<void>;
}
/** Barreiras para as próximas leituras, em ordem; sem barreira, vale `defaultDelay`. */
let holds: Hold[] = [];
/** Atraso (ms) para abrir a janela na rajada, onde não há uma ordem única a impor. */
let defaultDelay = 0;

function holdNextRead(): Hold {
  let reach!: () => void;
  let release!: () => void;
  const arrived = new Promise<void>((resolve) => (reach = resolve));
  const released = new Promise<void>((resolve) => (release = resolve));
  const hold = { arrived, released, reach, release };
  holds.push(hold);
  return hold;
}

async function readEvent(tx: Tx, eventId: string, lock: '' | 'FOR UPDATE'): Promise<EventView | null> {
  const { rows } = await tx.query(
    `SELECT id, owner_id AS "ownerId", name, venue, starts_at AS "startsAt", capacity,
            price_cents AS "priceCents", state FROM events WHERE id = $1 ${lock}`,
    [eventId],
  );
  return (rows[0] as unknown as EventView) ?? null;
}

/** MUTAÇÃO: lê o evento SEM `FOR UPDATE`. */
async function lockWithoutForUpdate(tx: Tx, eventId: string): Promise<EventView | null> {
  const event = await readEvent(tx, eventId, '');
  const hold = holds.shift();
  if (hold) {
    hold.reach();
    await hold.released;
  } else {
    await sleep(defaultDelay);
  }
  return event;
}

async function withApp(opts: Parameters<typeof buildTicketsApp>[0], fn: (app: TicketsApp) => Promise<void>) {
  const app = await buildTicketsApp(opts);
  try {
    await fn(app);
  } finally {
    holds = [];
    defaultDelay = 0;
    await app.close();
  }
}

describe('mutação de protocolo: lockEvent sem FOR UPDATE', () => {
  const mutated = { overrides: { lockEvent: lockWithoutForUpdate } };

  it('C1: a rajada estoura a lotação e a auditoria A1 acusa', async () => {
    await withApp(mutated, async (app) => {
      defaultDelay = 50;
      let worst = 0;
      for (let round = 0; round < 5 && worst <= 5; round++) {
        const event = await newEvent(app, { capacity: 5 });
        await burst(30, () => buyAsPartner(event.id));
        worst = Math.max(worst, await directOccupied(app.db, event.id));
      }
      console.log(`mutação C1: ${worst} ocupadas em lotação 5`);
      expect(worst).toBeGreaterThan(5);
      expect(await auditViolations(app.db)).toHaveProperty('A1');
    });
  });

  it('C1 (a): com a trava retida, as duas compras mutantes contam antes de esperar e vendem 2 em lotação 1', async () => {
    await withApp(mutated, async (app) => {
      const event = await newEvent(app, { capacity: 1 });
      const held = await holdTransaction(app.db, (tx) => readEvent(tx, event.id, 'FOR UPDATE'));
      // elas só param no INSERT (a chave estrangeira toma FOR KEY SHARE), já depois de contar
      const buys = [buyAsPartner(event.id), buyAsPartner(event.id)];
      await expectBlocked(app.db, buys, 2);
      const { rows } = await app.db.query<{ query: string }>(
        `SELECT query FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      for (const row of rows) expect(row.query).toMatch(/INSERT INTO tickets/);
      await held.rollback();
      expect((await Promise.all(buys)).map((r) => r.ok)).toEqual([true, true]);
      expect(await auditViolations(app.db)).toEqual({ A1: 1 });
    });
  });

  it('C4: a redução de lotação x compra deixa mais ocupadas que a lotação', async () => {
    await withApp(mutated, async (app) => {
      const event = await newEvent(app, { capacity: 5 });
      for (let i = 0; i < 4; i++) await mustBuy(event.id);
      // a compra lê primeiro (lotação 5) e para na barreira; a edição conta 4 e grava 4 enquanto isso
      const stale = holdNextRead();
      const buy = buyAsPartner(event.id);
      let edit: Awaited<ReturnType<typeof updateEvent>>;
      try {
        await stale.arrived;
        edit = await updateEvent(app.organizerId, event.id, { capacity: 4 });
      } finally {
        stale.release();
      }
      expect([edit.ok, (await buy).ok]).toEqual([true, true]);
      expect(await directOccupied(app.db, event.id)).toBe(5);
      expect(await auditViolations(app.db)).toEqual({ A1: 1 });
    });
  });

  it('C2: a compra que não relê o estado sob a trava deixa pendente em evento cancelado (A2)', async () => {
    await withApp(mutated, async (app) => {
      const event = await newEvent(app);
      // a compra lê "publicado" e para na barreira; o cancelamento passa inteiro
      const stale = holdNextRead();
      const buy = buyAsPartner(event.id);
      try {
        await stale.arrived;
        await cancel(app, event.id);
      } finally {
        stale.release();
      }
      const result = await buy;
      expect(result.ok).toBe(true);
      if (result.ok) expect(await statusOf(app.db, result.value.ticketId)).toBe('pending');
      expect(await auditViolations(app.db)).toEqual({ A2: 1 });
    });
  });
});

describe('contratos §12: tratadores injetados são adicionais e atômicos com o cancelamento', () => {
  it('o tratador que falha desfaz o efeito já aplicado pelo tratador real de F03', async () => {
    const seen: string[][] = [];
    const failing = {
      async onEventCancelled(tx: Tx, eventId: string) {
        const { rows } = await tx.query<{ status: string }>(
          'SELECT status FROM tickets WHERE event_id = $1 ORDER BY status',
          [eventId],
        );
        seen.push(rows.map((r) => r.status)); // dentro da transação: o real já rodou
        throw new Error('tratador injetado falhou');
      },
    };
    await withApp({ overrides: { cancellationHandlers: [failing] } }, async (app) => {
      const event = await newEvent(app);
      const confirmed = await mustBuyConfirmed(app, event.id);
      const pending = await mustBuy(event.id, '0003');
      await expect(cancelEvent(app.organizerId, event.id)).rejects.toThrow('tratador injetado falhou');
      expect(seen).toEqual([['cancelled', 'refunded']]);
      expect(await statusOf(app.db, confirmed.ticketId)).toBe('confirmed');
      expect(await statusOf(app.db, pending.ticketId)).toBe('pending');
      expect((await app.db.query('SELECT state FROM events WHERE id = $1', [event.id])).rows[0]).toEqual({ state: 'published' });
      expect(await auditViolations(app.db)).toEqual({});
    });
  });

  it('um buildApp seguinte sem overrides não herda nada: a trava volta e o cancelamento funciona', async () => {
    await withApp({}, async (app) => {
      const event = await newEvent(app, { capacity: 1 });
      const held = await holdTransaction(app.db, (tx) => lockEvent(tx, event.id));
      const buys = [buyAsPartner(event.id), buyAsPartner(event.id)];
      await expectBlocked(app.db, buys, 2);
      const { rows } = await app.db.query<{ query: string }>(
        `SELECT query FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      for (const row of rows) expect(row.query).toMatch(/FOR UPDATE/);
      await held.rollback();
      expect(fulfilled(await Promise.allSettled(buys)).filter((r) => r.ok)).toHaveLength(1);
      await cancel(app, event.id);
      expect(await auditViolations(app.db)).toEqual({});
    });
  });

  it('ADR 0013: um 57014 na compra é repetido uma vez; dois seguidos propagam (injeção pela leitura sob trava)', async () => {
    let failures = 0;
    let remaining = 0;
    const flaky = async (tx: Tx, eventId: string) => {
      if (remaining > 0) {
        remaining--;
        failures++;
        await tx.query("SET LOCAL statement_timeout = '20ms'");
        await tx.query('SELECT pg_sleep(1)'); // 57014 de verdade, vindo do servidor
      }
      return readEvent(tx, eventId, 'FOR UPDATE');
    };
    await withApp({ overrides: { lockEvent: flaky } }, async (app) => {
      const event = await newEvent(app);
      remaining = 1;
      expect((await buyAsPartner(event.id)).ok).toBe(true);
      expect(failures).toBe(1);
      remaining = 2;
      await expect(buyAsPartner(event.id)).rejects.toMatchObject({ code: '57014' });
      expect(failures).toBe(3);
      expect(await directOccupied(app.db, event.id)).toBe(1);
      expect(await auditViolations(app.db)).toEqual({});
    });
  });
});
