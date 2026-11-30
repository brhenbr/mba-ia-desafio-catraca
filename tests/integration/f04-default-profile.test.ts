// F04-A06 e XC-F04-F00: no modo padrão a configuração de teste é ignorada (sem esperar o atraso real).
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp, type BuiltApp } from '../../src/core/app.ts';
import { createDb } from '../../src/core/db.ts';
import type { Db } from '../../src/core/types.ts';
import { authorize } from '../../src/modules/gateway/api.ts';
import { rounds } from '../support/gate-level.ts';
import { appEnv, databaseUrl } from '../support/app-env.ts';
import { countRows } from '../support/counts.ts';
import { checkNotDeliveredEarly } from '../support/f04-due.ts';
import { cardEnding, storedDelayMs, TEST_TOKEN } from '../support/f04-gateway.ts';

const run = promisify(execFile);
const ROOT = join(import.meta.dirname, '..', '..');

const TEST_DELAYS = {
  GATEWAY_DELAY_MS_0001: '100',
  GATEWAY_DELAY_MS_0002: '100',
  GATEWAY_DELAY_MS_0003: '100',
  GATEWAY_DELAY_MS_0004: '100',
  GATEWAY_DELAY_MS_DEFAULT: '100',
};

const RANGES: [string, string, number, number][] = [
  ['0001', 'approved', 2_000, 4_000],
  ['0002', 'declined', 2_000, 4_000],
  ['0003', 'approved', 32_000, 38_000],
  ['0004', 'declined', 32_000, 38_000],
  ['0005', 'declined', 2_000, 4_000],
];

describe('F04-A06 modo padrão com variáveis de teste no ambiente', () => {
  let built: BuiltApp;
  let db: Db;
  beforeAll(async () => {
    built = await buildApp({ env: appEnv(TEST_DELAYS), logger: false });
    db = createDb(databaseUrl(), { max: 2 });
  });
  afterAll(async () => {
    await built.close();
    await db.close();
  });

  it.each(RANGES)('final %s: %s com atraso sorteado na faixa real', async (last4, outcome, min, max) => {
    const wanted = rounds({ fast: 5, full: 20 });
    let proven = 0;
    for (let attempt = 0; proven < wanted; attempt++) {
      if (attempt >= wanted * 3) throw new Error(`só ${proven} de ${wanted} rodadas conclusivas em ${attempt}`);
      const created = await db.tx((tx) => authorize(tx, cardEnding(last4)));
      if (!created.ok) throw new Error(created.error);
      const id = created.value.authorizationId;
      // Se a variável de 100 ms valesse, o resultado já estaria quase disponível: esta é a primeira
      // consulta, o mais perto possível da autorização.
      const early = await checkNotDeliveredEarly(db, id);
      const delay = await storedDelayMs(db, id);
      expect(delay).toBeGreaterThanOrEqual(min);
      expect(delay).toBeLessThanOrEqual(max + 5);
      const row = await db.query<{ outcome: string }>('SELECT outcome FROM gateway_authorizations WHERE id = $1', [id]);
      expect(row.rows[0]?.outcome).toBe(outcome);
      if (!early.conclusive) continue;
      expect(early.delivered).toBe(0);
      proven++;
    }
  });

  it('as rotas /internal/gateway não existem, mesmo com o token', async () => {
    const unknown = await built.app.inject('/rota-que-nao-existe');
    for (const [method, url] of [
      ['POST', '/internal/gateway/authorize'],
      ['GET', '/internal/gateway/results?ids=a'],
      ['GET', '/internal/gateway/authorizations/gwa_0000000000'],
    ] as const) {
      const res = await built.app.inject({ method, url, headers: { 'x-test-token': TEST_TOKEN } });
      expect(res.statusCode, url).toBe(404);
      expect(res.body, url).toBe(unknown.body);
    }
  });

  describe('sonda de linha de comando (contrato V09 e V11)', () => {
    async function probe(last4: string, env: Record<string, string>) {
      const { stdout } = await run(process.execPath, ['src/modules/gateway/probe.ts', last4], {
        cwd: ROOT,
        env: { PATH: process.env.PATH ?? '', DATABASE_URL: databaseUrl(), ...env },
      });
      const match = /^profile=(\w+) outcome=(\w+) delayMs=(\d+)$/m.exec(stdout);
      if (!match) throw new Error(`saída inesperada: ${stdout}`);
      return { profile: match[1], outcome: match[2], delayMs: Number(match[3]) };
    }

    // Final usado só por este teste: os outros arquivos inserem no mesmo banco em paralelo.
    const ownRows = () => countRows(db, 'gateway_authorizations', "last4 = '7777'");

    it('no padrão ignora a variável, no teste a aplica, e não deixa linha', async () => {
      const slow = await probe('0003', { CATRACA_PROFILE: 'default', ...TEST_DELAYS });
      expect(slow).toMatchObject({ profile: 'default', outcome: 'approved' });
      expect(slow.delayMs).toBeGreaterThanOrEqual(32_000);
      expect(slow.delayMs).toBeLessThanOrEqual(38_000);

      const standard = await probe('7777', { CATRACA_PROFILE: 'default', ...TEST_DELAYS });
      expect(standard).toMatchObject({ profile: 'default', outcome: 'declined' });
      expect(standard.delayMs).toBeGreaterThanOrEqual(2_000);
      expect(standard.delayMs).toBeLessThanOrEqual(4_000);

      const testing = await probe('7777', { CATRACA_PROFILE: 'test', ...TEST_DELAYS });
      expect(testing).toEqual({ profile: 'test', outcome: 'declined', delayMs: 100 });
      expect(await ownRows()).toBe(0);
    });
  });
});
