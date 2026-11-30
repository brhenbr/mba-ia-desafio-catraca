// R07 e R11 sob concorrência (integridade-concorrencia.md §4). Dois estilos, os dois obrigatórios:
// (a) trava retida, determinístico; (b) rajada com barreira, repetida em eventos novos.
// Oráculo: SQL direto. As auditorias A1 a A9 rodam depois de cada teste.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import * as events from '../../src/modules/events/api.ts';
import * as ticketsApi from '../../src/modules/tickets/api.ts';
import { createDb } from '../../src/core/db.ts';
import type { Tx } from '../../src/core/types.ts';
import * as loop from '../../src/modules/tickets/domain/resolve.ts';
import { applyResolution, cancelOpenTickets } from '../../src/modules/tickets/domain/transitions.ts';
import { burst, fulfilled, rejected } from '../support/burst.ts';
import { retrySpuriousTimeout as clockSafe } from '../support/f03-clock.ts';
import { rounds } from '../support/gate-level.ts';
import { ledgerProblems, recordSeatLedger } from '../support/f03-ledger.ts';
import { startSampler } from '../support/sampler.ts';
import {
  auditViolations,
  buildTicketsApp,
  buyAsPartner as rawBuyAsPartner,
  cancel,
  card,
  databaseDeadlocks,
  directCounts,
  directOccupied,
  expectBlocked,
  forceDue,
  holdTransaction,
  mustBuy as rawMustBuy,
  mustBuyConfirmed,
  newEvent,
  rawReserve,
  recordStatusChanges,
  sleep,
  statusOf,
  waitForStatus,
  type TicketsApp,
} from '../support/f03-tickets.ts';

const BUY_ROUNDS = rounds({ fast: 3, full: 20 });
const RACE_ROUNDS = rounds({ fast: 10, full: 50 });

// Operações do produto. Só um estouro de prazo IMPOSSÍVEL (salto de relógio, ADR 0013) é repetido;
// dentro de uma transação retida pelo teste, nada é repetido.
const safe = <T>(tx: Tx | undefined, op: () => Promise<T>) => (tx ? op() : clockSafe(op));
const { lockEvent } = events;
const { seatsFor } = ticketsApi;
const cancelEvent = (actor: string, id: string) => clockSafe(() => events.cancelEvent(actor, id));
const updateEvent = (actor: string, id: string, patch: Parameters<typeof events.updateEvent>[2], tx?: Tx) =>
  safe(tx, () => events.updateEvent(actor, id, patch, tx));
const purchase = (input: Parameters<typeof ticketsApi.purchase>[0]) => clockSafe(() => ticketsApi.purchase(input));
const markCheckedIn = (eventId: string, ticketId: string, tx?: Tx) =>
  safe(tx, () => ticketsApi.markCheckedIn(eventId, ticketId, tx));
const resolvePending = (...args: Parameters<typeof loop.resolvePending>) => clockSafe(() => loop.resolvePending(...args));
const buyAsPartner = (eventId: string, last4?: string) => clockSafe(() => rawBuyAsPartner(eventId, last4));
const mustBuy = (eventId: string, last4?: string) => clockSafe(() => rawMustBuy(eventId, last4));

let app: TicketsApp;
let changesOf: (ids: string[]) => Promise<string[]>;

beforeAll(async () => {
  app = await buildTicketsApp();
  changesOf = await recordStatusChanges(app.db);
});
afterAll(async () => {
  try {
    expect(await databaseDeadlocks(app.db), 'nenhum 40P01 no banco do teste').toBe(0);
  } finally {
    await app.close();
  }
});
afterEach(async () => {
  expect(await auditViolations(app.db)).toEqual({});
});

/** Falha se qualquer chamada lançou (40P01, 55P03, pool esgotado...). */
function settledValues<T>(results: PromiseSettledResult<T>[]): T[] {
  // com SQLSTATE e instante, para a causa aparecer no relatório
  const failures = rejected(results).map((e) => {
    const { code, message } = e as { code?: string; message?: string };
    return `${new Date().toISOString()} ${code ?? 'sem SQLSTATE'} ${message}`;
  });
  expect(failures).toEqual([]);
  return fulfilled(results);
}

/** Alterna a ordem de largada para cobrir as duas serializações; deslocamentos pequenos e aleatórios. */
const offsets = (round: number): [number, number] => {
  const jitter = Math.floor(Math.random() * 12);
  return round % 3 === 1 ? [jitter, 0] : round % 3 === 2 ? [0, jitter] : [0, 0];
};
const after = async <T>(ms: number, fn: () => Promise<T>) => {
  if (ms > 0) await sleep(ms);
  return fn();
};

function tally(label: string, outcomes: string[], unit = 'rodadas') {
  const counts: Record<string, number> = {};
  for (const o of outcomes) counts[o] = (counts[o] ?? 0) + 1;
  console.log(`${label}: ${outcomes.length} ${unit} ${JSON.stringify(counts)}`);
}

describe('R07: compra x compra (C1)', () => {
  const mixed = (eventId: string, i: number) =>
    i % 2 === 0
      ? buyAsPartner(eventId)
      : purchase({ channel: 'storefront', participantId: app.participantId, eventId, cardNumber: card('0001') });

  async function burstRound(capacity: number, buyers: number) {
    const event = await newEvent(app, { capacity });
    const results = settledValues(await burst(buyers, (i) => mixed(event.id, i)));
    const accepted = results.flatMap((r) => (r.ok ? [r.value] : []));
    const refused = results.flatMap((r) => (r.ok ? [] : [r.error]));
    expect(accepted).toHaveLength(capacity);
    expect(refused).toEqual(Array(buyers - capacity).fill('sold_out'));
    expect(await directOccupied(app.db, event.id)).toBe(capacity); // contagem direta (F03-A07)
    expect(new Set(accepted.map((a) => a.ticketId)).size).toBe(capacity);
    expect(new Set(accepted.map((a) => a.code)).size).toBe(capacity);
    expect((await seatsFor([event])).get(event.id)?.available).toBe(0);
  }

  it(`F03-A07: 30 compras em lotação 5, ${BUY_ROUNDS} rodadas em eventos novos: sempre 5 e 25 sold_out`, async () => {
    for (let round = 0; round < BUY_ROUNDS; round++) await burstRound(5, 30);
  });

  it(`o último ingresso: 30 compras em lotação 1, e 50 em lotação 5, ${BUY_ROUNDS} rodadas`, async () => {
    for (let round = 0; round < BUY_ROUNDS; round++) {
      await burstRound(1, 30);
      await burstRound(5, 50);
    }
  });

  it('eventos distintos em paralelo: cada um vende exatamente a própria lotação', async () => {
    const events = [await newEvent(app, { capacity: 2 }), await newEvent(app, { capacity: 3 }), await newEvent(app, { capacity: 4 })];
    const results = settledValues(await burst(60, (i) => buyAsPartner((events[i % 3] as { id: string }).id)));
    expect(results.filter((r) => r.ok)).toHaveLength(9);
    for (const event of events) expect(await directOccupied(app.db, event.id)).toBe(event.capacity);
  });

  it('(a) trava retida no evento: as compras esperam e, liberadas, só uma leva o último lugar', async () => {
    const event = await newEvent(app, { capacity: 1 });
    const held = await holdTransaction(app.db, (tx) => lockEvent(tx, event.id));
    const buys = [buyAsPartner(event.id), buyAsPartner(event.id)];
    try {
      await expectBlocked(app.db, buys, 2);
      expect(await directOccupied(app.db, event.id)).toBe(0);
    } finally {
      await held.rollback();
    }
    const results = await Promise.all(buys);
    expect(results.map((r) => (r.ok ? 'ok' : r.error)).sort()).toEqual(['ok', 'sold_out']);
    expect(await directOccupied(app.db, event.id)).toBe(1);
  });

  it('(a) compra no meio do caminho (inserida, sem commit): a concorrente espera e conta a vaga dela', async () => {
    const event = await newEvent(app, { capacity: 1 });
    const held = await holdTransaction(app.db, async (tx) => {
      await lockEvent(tx, event.id);
      return rawReserve(tx, event);
    });
    const buy = buyAsPartner(event.id);
    await expectBlocked(app.db, [buy]);
    await held.commit();
    expect(await buy).toEqual({ ok: false, error: 'sold_out' });
  });

  it('F03-A08 e C12: amostrando a cada 100 ms durante compras e recusas, ocupadas nunca passa de 5', { timeout: 90_000 }, async () => {
    const event = await newEvent(app, { capacity: 5 });
    const delayMs = rounds({ fast: 600, full: 2_000 });
    const ledger = await recordSeatLedger(app.db);
    // pool próprio: a leitura não espera conexão ocupada pelo resto do teste
    const reader = createDb(app.url, { max: 1 });
    // autorizações que passam a vencer `delayMs` a partir de agora, como um 0002
    const shorten = async (...ticketIds: string[]) => {
      await app.db.query(
        `UPDATE gateway_authorizations SET due_at = clock_timestamp() + $2::int * interval '1 millisecond'
          WHERE id IN (SELECT authorization_id FROM tickets WHERE id = ANY($1::text[]))`,
        [ticketIds, delayMs],
      );
    };
    // leitura ÚNICA por amostra (A1 agregada)
    const sampler = startSampler(async () => {
      const { rows } = await reader.query<{ n: number }>(
        `SELECT count(*) AS n FROM tickets WHERE event_id = $1 AND status IN ('pending','confirmed')`,
        [event.id],
      );
      return Number(rows[0]?.n);
    });
    try {
      const start = performance.now();
      // Fase 1: rajada de 50 sem nenhuma recusa possível (autorizações vencem em 60 s), então o
      // resultado não depende de quanto a rajada demora: exatamente 5.
      const first = settledValues(await burst(50, () => buyAsPartner(event.id, '0002')));
      const accepted = first.flatMap((r) => (r.ok ? [r.value.ticketId] : []));
      expect(accepted).toHaveLength(5);
      expect(first.flatMap((r) => (r.ok ? [] : [r.error]))).toEqual(Array(45).fill('sold_out'));
      // Fase 2: as 5 passam a recusar em `delayMs`, e compra x liberação de vaga acontece o tempo
      // todo. Termina por condição observada: passou o tempo E houve revenda.
      const churn = performance.now();
      await shorten(...accepted);
      while (performance.now() - churn < delayMs * 3 || accepted.length <= 5) {
        if (performance.now() - churn > 45_000) throw new Error(`sem revenda: ${accepted.length} aceitas`);
        settledValues(
          await burst(8, async () => {
            const r = await buyAsPartner(event.id, '0002');
            if (r.ok) {
              accepted.push(r.value.ticketId);
              await shorten(r.value.ticketId);
            }
            return r;
          }),
        );
        await sleep(50);
      }
      await Promise.all(accepted.map((id) => waitForStatus(app.db, id, 'declined', 30_000)));
      const elapsed = performance.now() - start;
      const { samples, errors } = await sampler.stop();
      expect(errors).toEqual([]);
      expect(Math.max(...samples)).toBeLessThanOrEqual(5);
      expect(samples.length).toBeGreaterThanOrEqual(Math.floor((elapsed / 150) * 0.8));
      expect(accepted.length, 'houve vagas liberadas e revendidas').toBeGreaterThan(5);
      const entries = await ledger.entries(event.id);
      expect(entries.filter((e) => e.kind === 'insert')).toHaveLength(accepted.length);
      expect(entries.filter((e) => e.kind === 'declined')).toHaveLength(accepted.length);
      expect(ledgerProblems(entries, 5)).toEqual([]);
      const counts = await directCounts(app.db, event.id);
      expect((counts.pending ?? 0) + (counts.confirmed ?? 0)).toBe((await seatsFor([event])).get(event.id)?.occupied);
      expect(counts).toEqual({ declined: accepted.length });
      console.log(`F03-A08: ${samples.length} amostras em ${Math.round(elapsed)} ms, máximo ${Math.max(...samples)}, ${accepted.length} compras aceitas`);
    } finally {
      await sampler.stop();
      await reader.close();
      await ledger.drop();
    }
  });
});

describe('R11: compra x cancelamento (C2)', () => {
  it('(a) cancelamento retido sem commit: a compra espera e responde indisponível', async () => {
    const event = await newEvent(app);
    const held = await holdTransaction(app.db, (tx) => cancel(app, event.id, tx));
    const buy = buyAsPartner(event.id);
    await expectBlocked(app.db, [buy]);
    await held.commit();
    expect(await buy).toEqual({ ok: false, error: 'event_not_available' });
    expect(await directOccupied(app.db, event.id)).toBe(0);
  });

  it('(a) compra retida (inserida, sem commit): o cancelamento espera e depois a cancela', async () => {
    const event = await newEvent(app);
    const held = await holdTransaction(app.db, async (tx) => {
      await lockEvent(tx, event.id);
      return rawReserve(tx, event);
    });
    const cancelling = cancel(app, event.id);
    await expectBlocked(app.db, [cancelling]);
    await held.commit();
    await cancelling;
    expect(await statusOf(app.db, held.value)).toBe('cancelled');
  });

  it(`F03-A15: compras e cancelamento simultâneos, ${RACE_ROUNDS} rodadas`, async () => {
    const outcomes: string[] = [];
    for (let round = 0; round < RACE_ROUNDS; round++) {
      const event = await newEvent(app, { capacity: 10 });
      const [buyDelay, cancelDelay] = offsets(round);
      const results = settledValues(
        await burst(7, async (i) =>
          i === 6
            ? after(cancelDelay, () => cancelEvent(app.organizerId, event.id))
            : after(buyDelay, () => buyAsPartner(event.id)),
        ),
      );
      const accepted = results.flatMap((r) => (r.ok && 'ticketId' in r.value ? [r.value.ticketId] : []));
      const refused = results.flatMap((r) => (r.ok ? [] : [r.error]));
      expect(refused.every((e) => e === 'event_not_available')).toBe(true);
      expect(accepted.length + refused.length).toBe(6);
      for (const id of accepted) expect(['cancelled', 'refunded']).toContain(await statusOf(app.db, id));
      const counts = await directCounts(app.db, event.id);
      expect((counts.pending ?? 0) + (counts.confirmed ?? 0)).toBe(0);
      expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(accepted.length);
      outcomes.push(accepted.length === 0 ? 'todas recusadas' : accepted.length === 6 ? 'todas aceitas' : 'misto');
    }
    tally('F03-A15', outcomes);
  });
});

describe('R11: resposta do gateway x cancelamento (C3)', () => {
  it('F03-A12 e XC-F03-F02.3: cancelar estorna o confirmado e cancela o pendente antes de responder', async () => {
    const event = await newEvent(app, { capacity: 5 });
    const confirmed = await mustBuyConfirmed(app, event.id);
    const pending = await mustBuy(event.id, '0003');
    await cancel(app, event.id);
    // sem espera: o efeito está no commit que precede a resposta (folga sobre os 10 s)
    expect(await statusOf(app.db, confirmed.ticketId)).toBe('refunded');
    expect(await statusOf(app.db, pending.ticketId)).toBe('cancelled');
    expect((await seatsFor([{ ...event, state: 'cancelled' }])).get(event.id)).toEqual({ occupied: 0, available: 0 });
  });

  it('F03-A13: resposta tardia (aprovada ou recusada) depois do cancelamento não muda nada', async () => {
    const event = await newEvent(app);
    const approved = await mustBuy(event.id, '0003');
    const declined = await mustBuy(event.id, '0004');
    await cancel(app, event.id);
    await forceDue(app.db, approved.ticketId, declined.ticketId);
    await resolvePending(app.db);
    await sleep(600); // duas voltas do laço de fundo
    for (const id of [approved.ticketId, declined.ticketId]) {
      expect(await statusOf(app.db, id)).toBe('cancelled');
      expect(await changesOf([id])).toEqual([`${id}:pending>cancelled`]);
    }
  });

  it.each([
    ['confirmed', 'refunded'],
    ['declined', 'declined'],
  ] as const)('(a) laço no meio (%s sem commit): o cancelamento espera a linha; termina %s', async (answer, final) => {
    const event = await newEvent(app);
    const { ticketId } = await mustBuy(event.id);
    const held = await holdTransaction(app.db, async (tx) => {
      await tx.query('SELECT id FROM tickets WHERE id = $1 FOR UPDATE', [ticketId]);
      expect(await applyResolution(tx, ticketId, answer)).toBe(true);
    });
    const cancelling = cancel(app, event.id);
    await expectBlocked(app.db, [cancelling]);
    await held.commit();
    await cancelling;
    expect(await statusOf(app.db, ticketId)).toBe(final);
  });

  it('(a) cancelamento no meio: o laço pula a linha sem esperar e um UPDATE atrasado afeta 0 linhas', async () => {
    const event = await newEvent(app);
    const { ticketId } = await mustBuy(event.id);
    const held = await holdTransaction(app.db, (tx) => cancel(app, event.id, tx));
    await forceDue(app.db, ticketId);
    const started = performance.now();
    await resolvePending(app.db); // SKIP LOCKED: não espera o cancelamento
    expect(performance.now() - started).toBeLessThan(2_000);
    // quem já tinha lido a linha como pendente antes do cancelamento: espera e perde
    const late = app.db.tx((tx) => applyResolution(tx, ticketId, 'confirmed'));
    await expectBlocked(app.db, [late]);
    await held.commit();
    expect(await late).toBe(false);
    expect(await statusOf(app.db, ticketId)).toBe('cancelled');
  });

  it.each([
    ['0001', 'aprovação', ['cancelled', 'refunded']],
    ['0002', 'recusa', ['cancelled', 'declined']],
  ] as const)(
    `F03-A14: ${RACE_ROUNDS} coincidências de %s (%s) com o cancelamento`,
    async (last4, label, legitimate) => {
      const outcomes: string[] = [];
      for (let round = 0; round < RACE_ROUNDS; round++) {
        const event = await newEvent(app, { capacity: 4 });
        const ids: string[] = [];
        for (let i = 0; i < 4; i++) ids.push((await mustBuy(event.id, last4)).ticketId);
        const [resolveDelay, cancelDelay] = offsets(round);
        await forceDue(app.db, ...ids);
        settledValues(
          await burst<unknown>(2, (i) =>
            i === 0
              ? after(resolveDelay, () => resolvePending(app.db))
              : after(cancelDelay, () => cancel(app, event.id)),
          ),
        );
        const changes = await changesOf(ids);
        for (const id of ids) {
          const final = await statusOf(app.db, id);
          expect(legitimate).toContain(final);
          const path = changes.filter((c) => c.startsWith(id)).map((c) => c.slice(id.length + 1));
          // cada ingresso seguiu exatamente um caminho da tabela de estados
          expect(path).toEqual(
            final === 'refunded' ? ['pending>confirmed', 'confirmed>refunded'] : [`pending>${final}`],
          );
          outcomes.push(final);
        }
      }
      tally(`F03-A14 ${label}, ${RACE_ROUNDS} rodadas`, outcomes, 'ingressos');
    },
  );

  it('C11: dois laços em paralelo (mais o de fundo) sobre 200 vencidos: cada ingresso muda uma única vez', async () => {
    const event = await newEvent(app, { capacity: 200 });
    const bought = settledValues(await burst(200, (i) => buyAsPartner(event.id, i % 2 ? '0002' : '0001')));
    const ids = bought.map((r) => (r.ok ? r.value.ticketId : ''));
    await forceDue(app.db, ...ids);
    settledValues(await burst(2, () => resolvePending(app.db, 25)));
    for (let i = 0; i < 100; i++) {
      if (!(await directCounts(app.db, event.id)).pending) break;
      await sleep(50);
    }
    expect(await directCounts(app.db, event.id)).toEqual({ confirmed: 100, declined: 100 });
    expect(await changesOf(ids)).toHaveLength(200);
    const mismatches = await app.db.query(
      `SELECT t.id FROM tickets t JOIN gateway_authorizations a ON a.id = t.authorization_id
        WHERE t.event_id = $1 AND (t.status = 'confirmed') <> (a.outcome = 'approved')`,
      [event.id],
    );
    expect(mismatches.rowCount).toBe(0);
  });

  it('atomicidade: o tratador roda na transação do cancelamento (rollback desfaz o evento e os ingressos)', async () => {
    const event = await newEvent(app);
    const { ticketId } = await mustBuyConfirmed(app, event.id);
    const held = await holdTransaction(app.db, async (tx) => {
      await cancel(app, event.id, tx);
      await cancelOpenTickets(tx, event.id); // repetir é no-op
    });
    await held.rollback();
    expect(await statusOf(app.db, ticketId)).toBe('confirmed');
    expect((await app.db.query('SELECT state FROM events WHERE id = $1', [event.id])).rows[0]).toEqual({ state: 'published' });
  });
});

describe('check-in (C5, C6)', () => {
  it(`F03-A17 e C6: marcações simultâneas (2 e 10), ${RACE_ROUNDS} rodadas: exatamente uma entra`, async () => {
    const event = await newEvent(app, { capacity: RACE_ROUNDS });
    for (let round = 0; round < RACE_ROUNDS; round++) {
      const { ticketId } = await mustBuy(event.id);
      await app.db.tx((tx) => applyResolution(tx, ticketId, 'confirmed'));
      const results = settledValues(await burst(round % 2 ? 10 : 2, () => markCheckedIn(event.id, ticketId)));
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok).map((r) => !r.ok && r.error)).toEqual(
        Array(results.length - 1).fill('already_used'),
      );
    }
    expect(
      (await app.db.query('SELECT count(*) AS n FROM tickets WHERE event_id = $1 AND checked_in AND checked_in_at IS NOT NULL', [event.id])).rows[0],
    ).toEqual({ n: RACE_ROUNDS });
  });

  it('(a) check-in retido: o cancelamento espera e estorna preservando a marca', async () => {
    const event = await newEvent(app);
    const { ticketId } = await mustBuyConfirmed(app, event.id);
    const held = await holdTransaction(app.db, async (tx) => {
      expect(await markCheckedIn(event.id, ticketId, tx)).toMatchObject({ ok: true });
    });
    const cancelling = cancel(app, event.id);
    await expectBlocked(app.db, [cancelling]);
    await held.commit();
    await cancelling;
    expect((await app.db.query('SELECT status, checked_in FROM tickets WHERE id = $1', [ticketId])).rows[0]).toEqual({ status: 'refunded', checked_in: true });
  });

  it('(a) cancelamento retido: o check-in espera, é recusado e nada é marcado', async () => {
    const event = await newEvent(app);
    const { ticketId } = await mustBuyConfirmed(app, event.id);
    const held = await holdTransaction(app.db, (tx) => cancel(app, event.id, tx));
    const checkIn = markCheckedIn(event.id, ticketId);
    await expectBlocked(app.db, [checkIn]);
    await held.commit();
    expect(await checkIn).toEqual({ ok: false, error: 'not_confirmed' });
    expect((await app.db.query('SELECT status, checked_in FROM tickets WHERE id = $1', [ticketId])).rows[0]).toEqual({ status: 'refunded', checked_in: false });
  });

  it(`F03-A25: check-in x cancelamento, ${RACE_ROUNDS} rodadas: a marca só existe se a entrada foi liberada`, async () => {
    const outcomes: string[] = [];
    for (let round = 0; round < RACE_ROUNDS; round++) {
      const event = await newEvent(app);
      const { ticketId } = await mustBuy(event.id);
      await app.db.tx((tx) => applyResolution(tx, ticketId, 'confirmed'));
      const [checkDelay, cancelDelay] = offsets(round);
      const [checkIn] = settledValues(
        await burst<unknown>(2, (i) =>
          i === 0
            ? after(checkDelay, () => markCheckedIn(event.id, ticketId))
            : after(cancelDelay, () => cancel(app, event.id)),
        ),
      ) as [Awaited<ReturnType<typeof markCheckedIn>>, void];
      const row = (await app.db.query<{ status: string; checked_in: boolean }>('SELECT status, checked_in FROM tickets WHERE id = $1', [ticketId])).rows[0];
      expect(row).toEqual({ status: 'refunded', checked_in: checkIn.ok });
      if (!checkIn.ok) expect(checkIn.error).toBe('not_confirmed');
      outcomes.push(checkIn.ok ? 'entrada antes' : 'cancelado antes');
    }
    tally('F03-A25', outcomes);
  });
});

describe('edição x compra (C4, C7)', () => {
  it(`R03 x R07 (base de F10-A06): reduzir para 4 e comprar o 5º, ${RACE_ROUNDS} rodadas`, async () => {
    const outcomes: string[] = [];
    for (let round = 0; round < RACE_ROUNDS; round++) {
      const event = await newEvent(app, { capacity: 5 });
      for (let i = 0; i < 4; i++) await mustBuy(event.id, '0003');
      const [editDelay, buyDelay] = offsets(round);
      const [edit, buy] = settledValues(
        await burst<{ ok: boolean; error?: string }>(2, (i) =>
          i === 0
            ? after(editDelay, () => updateEvent(app.organizerId, event.id, { capacity: 4 }))
            : after(buyDelay, () => buyAsPartner(event.id)),
        ),
      ) as [{ ok: boolean; error?: string }, { ok: boolean; error?: string }];
      const { capacity } = (await app.db.query<{ capacity: number }>('SELECT capacity FROM events WHERE id = $1', [event.id])).rows[0] as { capacity: number };
      const state = [capacity, await directOccupied(app.db, event.id), edit.ok ? 'edit ok' : edit.error, buy.ok ? 'compra ok' : buy.error];
      expect([
        [4, 4, 'edit ok', 'sold_out'],
        [5, 5, 'capacity_below_occupied', 'compra ok'],
      ]).toContainEqual(state);
      outcomes.push(edit.ok ? 'edição antes' : 'compra antes');
    }
    tally('C4 edição de lotação x compra', outcomes);
  });

  it(`F03-A09 e C7: preço x compra simultâneos, ${RACE_ROUNDS} rodadas: o pago é o de antes ou o de depois`, async () => {
    const outcomes: string[] = [];
    for (let round = 0; round < RACE_ROUNDS; round++) {
      const event = await newEvent(app, { price: '100,00' });
      const [editDelay, buyDelay] = offsets(round);
      const [, buy] = settledValues(
        await burst<unknown>(2, (i) =>
          i === 0
            ? after(editDelay, () => updateEvent(app.organizerId, event.id, { price: '150,00' }))
            : after(buyDelay, () => mustBuy(event.id)),
        ),
      ) as [unknown, { ticketId: string }];
      const paid = async () => (await app.db.query<{ paid_cents: number }>('SELECT paid_cents FROM tickets WHERE id = $1', [buy.ticketId])).rows[0]?.paid_cents;
      const value = await paid();
      expect([10000, 15000]).toContain(value);
      // nunca muda depois: nem com nova edição, nem com a resolução
      await updateEvent(app.organizerId, event.id, { price: '300,00' });
      await forceDue(app.db, buy.ticketId);
      await waitForStatus(app.db, buy.ticketId, 'confirmed');
      expect(await paid()).toBe(value);
      outcomes.push(String(value));
    }
    tally('F03-A09 preço pago', outcomes);
  });

  it('(a) edição retida: a compra espera e vê a lotação nova; compra retida: a edição conta a vaga dela', async () => {
    const first = await newEvent(app, { capacity: 2 });
    await mustBuy(first.id, '0003');
    const edit = await holdTransaction(app.db, async (tx) => {
      expect((await updateEvent(app.organizerId, first.id, { capacity: 1 }, tx)).ok).toBe(true);
    });
    const buy = buyAsPartner(first.id);
    await expectBlocked(app.db, [buy]);
    await edit.commit();
    expect(await buy).toEqual({ ok: false, error: 'sold_out' });

    const second = await newEvent(app, { capacity: 2 });
    await mustBuy(second.id, '0003');
    const reserve = await holdTransaction(app.db, async (tx) => {
      await lockEvent(tx, second.id);
      return rawReserve(tx, second);
    });
    const shrink = updateEvent(app.organizerId, second.id, { capacity: 1 });
    await expectBlocked(app.db, [shrink]);
    await reserve.commit();
    expect(await shrink).toEqual({ ok: false, error: 'capacity_below_occupied' });
  });
});

describe('ADR 0013: nova tentativa da compra com o banco real', () => {
  it('55P03 (trava retida além de 5 s) é repetido uma vez e a compra conclui', { timeout: 30_000 }, async () => {
    const event = await newEvent(app);
    const held = await holdTransaction(app.db, (tx) => lockEvent(tx, event.id));
    const buy = buyAsPartner(event.id);
    await sleep(6_500); // passa do lock_timeout de 5 s da primeira tentativa
    await held.rollback();
    expect((await buy).ok).toBe(true);
    expect(await directOccupied(app.db, event.id)).toBe(1);
  });
});
