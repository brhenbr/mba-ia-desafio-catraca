// F04 com atrasos fixados (100 a 300 ms, ADR 0007): autorização, resultado, concorrência e reinício.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp, type BuiltApp } from '../../src/core/app.ts';
import { createDb } from '../../src/core/db.ts';
import type { Db } from '../../src/core/types.ts';
import { authorize, resultsFor } from '../../src/modules/gateway/api.ts';
import { appEnv, databaseUrl } from '../support/app-env.ts';
import { burst, fulfilled, rejected } from '../support/burst.ts';
import { countRows } from '../support/counts.ts';
import { checkNotDeliveredEarly } from '../support/f04-due.ts';
import { cardEnding, gatewayHttp, sleep, storedDelayMs, TEST_TOKEN, waitForOutcome, wallTimeOf } from '../support/f04-gateway.ts';

const DELAYS: Record<string, number> = { '0001': 100, '0002': 150, '0003': 300, '0004': 250 };
const DEFAULT_DELAY = 200;

const testEnv = (delays: Record<string, number> = { ...DELAYS, DEFAULT: DEFAULT_DELAY }) =>
  appEnv({
    CATRACA_PROFILE: 'test',
    ...Object.fromEntries(Object.entries(delays).map(([k, v]) => [`GATEWAY_DELAY_MS_${k}`, String(v)])),
  });

describe('F04 gateway com atraso fixado no perfil de teste', () => {
  let built: BuiltApp;
  let db: Db;
  let http: ReturnType<typeof gatewayHttp>;

  beforeAll(async () => {
    built = await buildApp({ env: testEnv(), logger: false });
    db = createDb(databaseUrl(), { max: 40 });
    http = gatewayHttp(built);
  });
  afterAll(async () => {
    await built.close();
    await db.close();
  });

  it.each([
    ['0001', 'approved', 100],
    ['0002', 'declined', 150],
    ['0003', 'approved', 300],
    ['0004', 'declined', 250],
    ['0000', 'declined', DEFAULT_DELAY],
    ['0005', 'declined', DEFAULT_DELAY],
    ['9999', 'declined', DEFAULT_DELAY],
  ])('F04-A06: final %s dá %s no atraso definido (%i ms)', async (last4, expected, delay) => {
    const id = await http.authorize(cardEnding(last4));
    expect(id).toMatch(/^gwa_[a-z0-9]{10}$/);
    const info = await http.info(id);
    expect(info.outcome).toBe(expected);
    expect(Math.abs((await storedDelayMs(db, id)) - delay)).toBeLessThan(10);

    const measured = await waitForOutcome(async () => (await http.results([id]))[id], { pollMs: 10 });
    expect(measured.outcome).toBe(expected);
    // Só aparece depois do due_at gravado.
    expect(await wallTimeOf(performance.now())).toBeGreaterThanOrEqual(Date.parse(info.dueAt) - 5);
    // Folga larga para correções do relógio da máquina; o valor exato já foi conferido no banco.
    expect(measured.elapsedMs).toBeLessThan(delay + 4_000);
  });

  it('resultsFor omite pendente e desconhecido, devolve os prontos em lote e repete a mesma resposta', async () => {
    const quick = await http.authorize(cardEnding('0001'));
    const pending = await db.tx(async (tx) => {
      const created = await authorize(tx, cardEnding('0003'));
      if (!created.ok) throw new Error(created.error);
      return created.value.authorizationId;
    });
    await db.query("UPDATE gateway_authorizations SET due_at = clock_timestamp() + interval '1 hour' WHERE id = $1", [
      pending,
    ]);
    await sleep(150);
    const ids = [quick, pending, 'gwa_zzzzzzzzzz'];
    expect([...(await resultsFor(ids))]).toEqual([[quick, 'approved']]);
    expect([...(await resultsFor(ids))]).toEqual([[quick, 'approved']]);
    expect(await http.results(ids)).toEqual({ [quick]: 'approved' });
    expect((await resultsFor([])).size).toBe(0);
  });

  it('authorize grava na transação do chamador: rollback não deixa linha', async () => {
    let id = '';
    await expect(
      db.tx(async (tx) => {
        const created = await authorize(tx, cardEnding('0001'));
        if (!created.ok) throw new Error(created.error);
        id = created.value.authorizationId;
        // Visível dentro da própria transação, invisível fora dela antes do commit.
        expect(await countRows(tx, 'gateway_authorizations', 'id = $1', [id])).toBe(1);
        expect(await countRows(db, 'gateway_authorizations', 'id = $1', [id])).toBe(0);
        throw new Error('desfaz');
      }),
    ).rejects.toThrow('desfaz');
    expect(await countRows(db, 'gateway_authorizations', 'id = $1', [id])).toBe(0);
  });

  it('ADR 0004: due_at e resultsFor usam clock_timestamp, não o início da transação', async () => {
    // Final 0003: 300 ms. A consulta "ainda não" só vale se terminar antes do due_at; se a máquina
    // parar e o prazo vencer no meio, repete em outra transação.
    const delay = DELAYS['0003'] as number;
    for (let attempt = 1; ; attempt++) {
      const early = await db.tx(async (tx) => {
        await tx.query('SELECT pg_sleep(0.6)'); // como uma compra esperando a trava do evento
        const created = await authorize(tx, cardEnding('0003'));
        if (!created.ok) throw new Error(created.error);
        const id = created.value.authorizationId;
        const check = await checkNotDeliveredEarly(tx, id, tx);
        const { rows } = await tx.query<{ ms: string }>(
          'SELECT extract(epoch FROM due_at - now()) * 1000 AS ms FROM gateway_authorizations WHERE id = $1',
          [id],
        );
        expect(Number(rows[0]?.ms)).toBeGreaterThanOrEqual(600 + delay - 10);
        await tx.query('SELECT pg_sleep($1)', [(delay + 100) / 1000]);
        expect((await resultsFor([id], tx)).get(id)).toBe('approved'); // com now() nunca venceria
        return check;
      });
      if (early.conclusive) {
        expect(early.delivered).toBe(0);
        return;
      }
      if (attempt >= 10) throw new Error('nenhuma consulta terminou antes do due_at em 10 tentativas');
    }
  });

  it('F04-A07: 30 autorizações simultâneas não se serializam', async () => {
    const finals = ['0001', '0002', '0003', '0004', '0005'];
    const start = performance.now();
    const settled = await burst(30, async (i) => {
      const last4 = finals[i % finals.length] as string;
      const id = await http.authorize(cardEnding(last4));
      const measured = await waitForOutcome(async () => (await http.results([id]))[id], { pollMs: 20 });
      return { id, last4, ...measured };
    });
    const totalMs = performance.now() - start;
    expect(rejected(settled)).toEqual([]);
    const done = fulfilled(settled);
    expect(done).toHaveLength(30);
    for (const item of done) {
      expect(item.outcome).toBe(['0001', '0003'].includes(item.last4) ? 'approved' : 'declined');
      const expected = DELAYS[item.last4] ?? DEFAULT_DELAY;
      expect(Math.abs((await storedDelayMs(db, item.id)) - expected)).toBeLessThan(10);
    }
    expect(new Set(done.map((d) => d.id)).size).toBe(30);
    // Em fila, a soma dos atrasos passaria de 6 s.
    expect(totalMs).toBeLessThan(3_000);
  });

  it('rotas internas: cartão inválido é 422 sem eco nem linha; desconhecida é 404; sem token é 401', async () => {
    const headers = { 'x-test-token': TEST_TOKEN };
    for (const payload of [
      { cardNumber: '8881' },
      { cardNumber: '40000000000008881' },
      { cardNumber: '400000000000888a' },
      { cardNumber: 4000000000008881 },
      { cardNumber: cardEnding('8881'), extra: true },
      {},
    ]) {
      const res = await built.app.inject({ method: 'POST', url: '/internal/gateway/authorize', headers, payload });
      expect(res.statusCode, JSON.stringify(payload)).toBe(422);
      expect(res.json()).toEqual({ error: 'invalid_card' });
    }
    expect(await countRows(db, 'gateway_authorizations', "last4 IN ('8881', '0888')")).toBe(0);

    const unknown = await built.app.inject({ url: '/internal/gateway/authorizations/gwa_0000000000', headers });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toEqual({ error: 'not_found' });
    expect((await built.app.inject({ url: '/internal/gateway/results', headers })).statusCode).toBe(422);

    for (const url of ['/internal/gateway/results?ids=a', '/internal/gateway/authorizations/gwa_0000000000']) {
      expect((await built.app.inject(url)).statusCode, url).toBe(401);
    }
    const post = await built.app.inject({
      method: 'POST',
      url: '/internal/gateway/authorize',
      payload: { cardNumber: cardEnding('0001') },
    });
    expect(post.statusCode).toBe(401);
  });

  it('F04-A08: a tabela não tem onde guardar o número; nenhuma coluna contém o cartão', async () => {
    const card = '4999123456780001';
    const id = await http.authorize(card);
    const columns = await db.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'gateway_authorizations' ORDER BY 1",
    );
    expect(columns.rows.map((r) => r.column_name)).toEqual(['created_at', 'due_at', 'id', 'last4', 'outcome']);
    const rows = await db.query<{ line: string; last4: string }>(
      'SELECT a::text AS line, last4 FROM gateway_authorizations a',
    );
    for (const row of rows.rows) expect(row.line).not.toContain(card.slice(0, 12));
    const own = await db.query<{ last4: string }>('SELECT last4 FROM gateway_authorizations WHERE id = $1', [id]);
    expect(own.rows[0]?.last4).toBe('0001');
    expect(JSON.stringify(await http.info(id))).not.toContain(card.slice(0, 12));
  });
});

describe('F04-A08: autorização em andamento sobrevive ao reinício do app', () => {
  it('mesmo resultado e mesmo instante sorteado, sem novo sorteio', async () => {
    const first = await buildApp({ env: testEnv({ '0003': 1_500 }), logger: false });
    const id = await gatewayHttp(first).authorize(cardEnding('0003'));
    const before = await gatewayHttp(first).info(id);
    await first.close();

    // A nova instância tem outra configuração de atraso: nada pode ser recalculado.
    const second = await buildApp({ env: testEnv({ '0003': 60_000 }), logger: false });
    try {
      const http = gatewayHttp(second);
      expect(await http.info(id)).toEqual(before);
      if (Date.now() < Date.parse(before.dueAt) - 200) expect(await http.results([id])).toEqual({});
      const measured = await waitForOutcome(async () => (await http.results([id]))[id], {
        pollMs: 20,
        timeoutMs: 5_000,
      });
      expect(measured.outcome).toBe('approved');
      const lateMs = (await wallTimeOf(performance.now())) - Date.parse(before.dueAt);
      expect(lateMs).toBeGreaterThanOrEqual(-5);
      // Muito abaixo dos 60 s da nova configuração, com folga para correções do relógio.
      expect(lateMs).toBeLessThan(5_000);
    } finally {
      await second.close();
    }
  });
});
