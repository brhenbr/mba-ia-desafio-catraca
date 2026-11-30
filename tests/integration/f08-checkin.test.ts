/**
 * F08 pela tela, com a aplicação inteira e banco próprio (F08-A01 a A10, XC-F08-F03, F05 e F02).
 * As corridas usam uma transação retida pelo teste como barreira: os envios só são liberados depois
 * de o banco mostrá-los parados na trava. Nenhuma espera por tempo ordena a concorrência.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelEvent } from '../../src/modules/events/api.ts';
import { checkIn } from '../../src/modules/checkin/api.ts';
import { getTicket } from '../../src/modules/tickets/api.ts';
import type { Queryable } from '../../src/core/types.ts';
import { hasTestId, HOST, ORIGIN, sectionIds, seedPeople, shape, testIds, type Person } from '../support/f05-manage.ts';
import {
  buildTicketsApp,
  cancel,
  forceDue,
  holdTransaction,
  mustBuy,
  mustBuyConfirmed,
  newEvent,
  sleep,
  waitForStatus,
  type TicketsApp,
} from '../support/f03-tickets.ts';

let app: TicketsApp;
let a: Person;
let b: Person;
let participant: Person;
beforeAll(async () => {
  app = await buildTicketsApp();
  ({ a, b, participant } = await seedPeople());
  expect(a.id).toBe(app.organizerId);
});
afterAll(async () => {
  await app.close();
});

function request(
  method: 'GET' | 'POST',
  url: string,
  who?: Person,
  fields: Record<string, string> = {},
  headers: Record<string, string> = { origin: ORIGIN },
) {
  const post = method === 'POST';
  return app.built.app.inject({
    method,
    url,
    headers: {
      host: HOST,
      ...(post ? { 'content-type': 'application/x-www-form-urlencoded', ...headers } : {}),
      ...(who ? { cookie: who.cookie } : {}),
    },
    ...(post ? { payload: new URLSearchParams(fields).toString() } : {}),
  });
}

const manageUrl = (eventId: string) => `/manage/events/${eventId}`;
const send = (eventId: string, code: string, who: Person | undefined = a) =>
  request('POST', `${manageUrl(eventId)}/checkin`, who, { code });

/** Envio do dono que precisa responder 200; devolve a lista de `checkin-message` da página. */
async function door(eventId: string, code: string): Promise<string[]> {
  const res = await send(eventId, code);
  expect(res.statusCode).toBe(200);
  return testIds(res.payload, 'checkin-message');
}

async function codeOf(ticketId: string): Promise<string> {
  const { rows } = await app.db.query<{ code: string }>('SELECT code FROM tickets WHERE id = $1', [ticketId]);
  return (rows[0] as { code: string }).code;
}

/** Oráculo: SQL direto, com o instante da marcação (que não pode mudar numa recusa). */
async function mark(ticketId: string) {
  const { rows } = await app.db.query<{ status: string; checked_in: boolean; checked_in_at: Date | null }>(
    'SELECT status, checked_in, checked_in_at FROM tickets WHERE id = $1',
    [ticketId],
  );
  const row = rows[0] as { status: string; checked_in: boolean; checked_in_at: Date | null };
  return { status: row.status, checkedIn: row.checked_in, at: row.checked_in_at?.toISOString() ?? null };
}

const untouched = (status: string) => ({ status, checkedIn: false, at: null });

describe('cinco mensagens pela tela (R10)', () => {
  it('XC-F08-F03, A01, A03, A04, A05: confirmado entra uma vez; pendente e recusado não; código alheio é inválido', async () => {
    const event = await newEvent(app, { capacity: 5 });
    const c1 = await mustBuyConfirmed(app, event.id);
    const pending = await mustBuy(event.id, '0003');
    const declined = await mustBuy(event.id, '0002');
    await forceDue(app.db, declined.ticketId);
    await waitForStatus(app.db, declined.ticketId, 'declined');

    // minúsculas e espaços nas pontas, como num leitor ou num texto colado
    const first = await send(event.id, `  ${c1.code.toLowerCase()} `);
    expect(first.statusCode).toBe(200);
    expect(testIds(first.payload, 'checkin-message')).toEqual(['Entrada liberada']);
    expect(hasTestId(first.payload, 'checkin-form')).toBe(true);
    expect(first.payload).not.toContain(c1.code);
    expect((await getTicket(c1.ticketId))?.checkedIn).toBe(true);
    const admitted = await mark(c1.ticketId);

    expect(await door(event.id, c1.code)).toEqual(['Ingresso já utilizado']);
    expect(await mark(c1.ticketId)).toEqual(admitted);
    expect(await door(event.id, pending.code)).toEqual(['Ingresso não confirmado']);
    expect(await door(event.id, declined.code)).toEqual(['Ingresso não confirmado']);
    expect(await mark(pending.ticketId)).toEqual(untouched('pending'));
    expect(await mark(declined.ticketId)).toEqual(untouched('declined'));
    for (const code of ['ZZZZZZZZ', 'x', `${c1.code}9`, "' OR 1=1 --", '<b>a</b>', 'A'.repeat(5000)]) {
      expect(await door(event.id, code), code.slice(0, 20)).toEqual(['Ingresso inválido para este evento']);
    }
  });

  it('A03: cancelado e estornado em evento não cancelado (estado forçado por SQL: o produto não o gera)', async () => {
    const event = await newEvent(app);
    for (const status of ['cancelled', 'refunded']) {
      const { ticketId, code } = await mustBuy(event.id, '0003');
      await app.db.query('UPDATE tickets SET status = $2, status_changed_at = now() WHERE id = $1', [ticketId, status]);
      expect(await door(event.id, code)).toEqual(['Ingresso não confirmado']);
      expect(await mark(ticketId)).toEqual(untouched(status));
      // Devolve ao estado válido para as auditorias do banco.
      await app.db.query("UPDATE tickets SET status = 'declined' WHERE id = $1", [ticketId]);
    }
  });

  it('A06: ingresso de outro evento é inválido, mesmo com o outro cancelado, e continua intacto', async () => {
    const e1 = await newEvent(app);
    const e2 = await newEvent(app);
    const other = await mustBuyConfirmed(app, e2.id);
    expect(await door(e1.id, other.code)).toEqual(['Ingresso inválido para este evento']);
    expect(await mark(other.ticketId)).toEqual(untouched('confirmed'));
    await cancel(app, e2.id);
    expect(await door(e1.id, other.code)).toEqual(['Ingresso inválido para este evento']);
    // E1 cancelado: a regra 1 continua precedendo, com um só checkin-message e sem o campo.
    await cancel(app, e1.id);
    const res = await send(e1.id, other.code);
    expect(testIds(res.payload, 'checkin-message')).toEqual(['Ingresso inválido para este evento']);
    expect(hasTestId(res.payload, 'checkin-form')).toBe(false);
  });

  it('A02, A07, A10 e XC-F08-F02: evento cancelado tira o campo e responde "Evento cancelado"; a marca fica', async () => {
    const event = await newEvent(app);
    const used = await mustBuyConfirmed(app, event.id);
    const refunded = await mustBuyConfirmed(app, event.id);
    const pending = await mustBuy(event.id, '0003');
    expect(await door(event.id, used.code)).toEqual(['Entrada liberada']);
    const admitted = await mark(used.ticketId);
    await cancel(app, event.id);

    const page = await request('GET', manageUrl(event.id), a);
    expect(sectionIds(page.payload)).toContain('checkin');
    expect(hasTestId(page.payload, 'checkin-form')).toBe(false);
    expect(testIds(page.payload, 'checkin-message')).toEqual(['Evento cancelado']);

    // Envio direto (o campo não existe mais na tela): estornado, estornado com marca e cancelado.
    for (const ticket of [refunded, used, pending]) {
      const res = await send(event.id, ticket.code);
      expect(res.statusCode).toBe(200);
      expect(testIds(res.payload, 'checkin-message')).toEqual(['Evento cancelado']);
      expect(hasTestId(res.payload, 'checkin-form')).toBe(false);
    }
    expect(await mark(refunded.ticketId)).toEqual(untouched('refunded'));
    expect(await mark(pending.ticketId)).toEqual(untouched('cancelled'));
    expect(await mark(used.ticketId)).toEqual({ ...admitted, status: 'refunded' });
    expect((await getTicket(used.ticketId))?.checkedIn).toBe(true);
  });

  it('código vazio é 422 com form-error, sem checkin-message de resultado; em cancelado, o aviso fica no lugar do campo', async () => {
    const event = await newEvent(app);
    for (const code of ['', '   ']) {
      const res = await send(event.id, code);
      expect(res.statusCode).toBe(422);
      expect(testIds(res.payload, 'form-error')).toEqual(['Informe o código']);
      expect(testIds(res.payload, 'checkin-message')).toEqual([]);
      expect(hasTestId(res.payload, 'checkin-form')).toBe(true);
    }
    await cancel(app, event.id);
    const res = await send(event.id, '');
    expect(res.statusCode).toBe(422);
    expect(testIds(res.payload, 'checkin-message')).toEqual(['Evento cancelado']);
    expect(hasTestId(res.payload, 'checkin-form')).toBe(false);
  });
});

describe('XC-F08-F05 e R13: a guarda é a de F05', () => {
  it('a seção está na página do dono e no GET da própria rota; em rascunho também', async () => {
    const event = await newEvent(app, { publish: false });
    for (const url of [manageUrl(event.id), `${manageUrl(event.id)}/checkin`]) {
      const res = await request('GET', url, a);
      expect(res.statusCode).toBe(200);
      // Sem lista exata: F09 e F10 acrescentam seções à mesma página.
      expect(sectionIds(res.payload).filter((id) => id === 'checkin' || id === 'example')).toEqual(['checkin', 'example']);
      expect(hasTestId(res.payload, 'checkin-form')).toBe(true);
    }
    expect(await door(event.id, 'ZZZZZZZZ')).toEqual(['Ingresso inválido para este evento']);
  });

  it('A09: outro organizador, participante, visitante e Origin alheio não marcam nada', async () => {
    const event = await newEvent(app);
    const ticket = await mustBuyConfirmed(app, event.id);
    const unknown = shape(await request('POST', '/rota-que-nao-existe', b));
    for (const who of [b, participant]) {
      for (const id of [event.id, 'evt_zzzzzzzzzz']) {
        expect(shape(await send(id, ticket.code, who))).toEqual(unknown);
      }
      const page = await request('GET', manageUrl(event.id), who);
      expect(page.statusCode).toBe(404);
      expect(page.payload).not.toContain('checkin');
    }
    const visitor = await request('POST', `${manageUrl(event.id)}/checkin`, undefined, { code: ticket.code });
    expect(visitor.statusCode).toBe(303);
    expect(visitor.headers.location).toBe(`/login?next=${encodeURIComponent(manageUrl(event.id))}`);
    for (const headers of [{}, { origin: 'http://evil.example' }] as Record<string, string>[]) {
      const res = await request('POST', `${manageUrl(event.id)}/checkin`, a, { code: ticket.code }, headers);
      expect(res.statusCode).toBe(403);
    }
    // A operação confere o dono mesmo sem a guarda da tela.
    for (const actor of [b.id, participant.id, '']) {
      expect(await checkIn(actor, event.id, ticket.code)).toEqual({ ok: false, error: 'not_found' });
    }
    expect(await mark(ticket.ticketId)).toEqual(untouched('confirmed'));
    expect(await door(event.id, ticket.code)).toEqual(['Entrada liberada']);
  });
});

/** Espera a condição observável: `waiters` sessões deste banco paradas em trava. */
async function waitForLockWaiters(db: Queryable, waiters: number, operations: Promise<unknown>[]) {
  let settled = 0;
  for (const op of operations) void op.then(() => settled++, () => settled++);
  const start = performance.now();
  for (;;) {
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*) AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if (Number(rows[0]?.n) >= waiters) break;
    if (settled > 0) throw new Error('um envio terminou sem esperar a trava');
    if (performance.now() - start > 4_000) throw new Error(`não vi ${waiters} sessão(ões) paradas em trava`);
    await sleep(10); // intervalo de sondagem: a ordem vem da condição acima
  }
}

describe('corridas por barreira', () => {
  it.each([2, 8])('A08: %i envios simultâneos do mesmo código, um só libera', async (n) => {
    const event = await newEvent(app);
    const ticket = await mustBuyConfirmed(app, event.id);
    // Com a linha retida, todos passam pelas leituras e param na marcação.
    const hold = await holdTransaction(app.db, (tx) =>
      tx.query('SELECT id FROM tickets WHERE id = $1 FOR UPDATE', [ticket.ticketId]),
    );
    let sends: Array<Promise<string[]>> = [];
    try {
      sends = Array.from({ length: n }, () => door(event.id, ticket.code));
      await waitForLockWaiters(app.db, n, sends);
    } finally {
      await hold.rollback();
    }
    const answers = (await Promise.all(sends)).map((m) => m.join('|')).sort();
    expect(answers).toEqual(['Entrada liberada', ...Array<string>(n - 1).fill('Ingresso já utilizado')].sort());
    expect(await mark(ticket.ticketId)).toMatchObject({ status: 'confirmed', checkedIn: true });
  });

  /** `cancelEvent` real, retido sem commit: as leituras ainda mostram evento publicado e ingresso confirmado. */
  const holdCancel = (eventId: string) =>
    holdTransaction(app.db, async (tx) => {
      const result = await cancelEvent(app.organizerId, eventId, tx);
      if (!result.ok) throw new Error(result.error);
    });

  it('A07: o cancelamento comita depois das leituras e antes da marcação: "Evento cancelado" e nenhuma marca', async () => {
    const event = await newEvent(app);
    const ticket = await mustBuyConfirmed(app, event.id);
    const hold = await holdCancel(event.id);
    let answer: Promise<string[]> | undefined;
    try {
      // A marcação para na linha do ingresso, que o cancelamento alterou e não comitou.
      answer = door(event.id, ticket.code);
      await waitForLockWaiters(app.db, 1, [answer]);
    } finally {
      await hold.commit();
    }
    expect(await answer).toEqual(['Evento cancelado']);
    expect(await mark(ticket.ticketId)).toEqual(untouched('refunded'));
  });

  it('ingresso já utilizado: antes do commit do cancelamento responde "já utilizado" sem esperar; depois, "Evento cancelado"', async () => {
    const event = await newEvent(app);
    const ticket = await mustBuyConfirmed(app, event.id);
    expect(await door(event.id, ticket.code)).toEqual(['Entrada liberada']);
    const admitted = await mark(ticket.ticketId);
    const hold = await holdCancel(event.id);
    try {
      // Já marcado, o UPDATE não casa nem espera: a resposta é anterior ao cancelamento.
      expect(await door(event.id, ticket.code)).toEqual(['Ingresso já utilizado']);
    } finally {
      await hold.commit();
    }
    expect(await door(event.id, ticket.code)).toEqual(['Evento cancelado']);
    expect(await mark(ticket.ticketId)).toEqual({ ...admitted, status: 'refunded' });
  });
});
