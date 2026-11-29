// F04 em tempo real, só no gate completo (ADR 0007): faixas de 2 a 4 s e 32 a 38 s, 30 simultâneas.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp, type BuiltApp } from '../../src/core/app.ts';
import { createDb } from '../../src/core/db.ts';
import type { Db } from '../../src/core/types.ts';
import { authorize, resultsFor } from '../../src/modules/gateway/api.ts';
import { appEnv, databaseUrl } from '../support/app-env.ts';
import { burst, fulfilled, rejected } from '../support/burst.ts';
import { gateLevel } from '../support/gate-level.ts';
import { cardEnding, gatewayHttp, waitForOutcome, type Measured } from '../support/f04-gateway.ts';

/** O limite superior admite a sondagem e o agendamento sob rajada; o inferior é estrito. */
const UPPER_TOLERANCE_MS = 250;

const FAST_FINALS = ['0001', '0002', '0000', '0005', '9999'];
const SLOW_FINALS = ['0003', '0004'];

function expectInRange(last4: string, measured: Measured) {
  const slow = SLOW_FINALS.includes(last4);
  const label = `final ${last4}: ${Math.round(measured.elapsedMs)} ms`;
  expect(measured.outcome, label).toBe(last4 === '0001' || last4 === '0003' ? 'approved' : 'declined');
  expect(measured.elapsedMs, label).toBeGreaterThanOrEqual(slow ? 32_000 : 2_000);
  expect(measured.elapsedMs, label).toBeLessThanOrEqual((slow ? 38_000 : 4_000) + UPPER_TOLERANCE_MS);
}

describe.runIf(gateLevel() === 'full')('F04 tempo real: perfil de teste sem atraso fixado', () => {
  let built: BuiltApp;
  beforeAll(async () => {
    built = await buildApp({ env: appEnv({ CATRACA_PROFILE: 'test' }), logger: false });
  });
  afterAll(() => built.close());

  async function measureBurst(finals: string[]) {
    const http = gatewayHttp(built);
    const start = performance.now();
    const settled = await burst(finals.length, async (i) => {
      const last4 = finals[i] as string;
      const id = await http.authorize(cardEnding(last4));
      return { last4, measured: await waitForOutcome(async () => (await http.results([id]))[id]) };
    });
    expect(rejected(settled)).toEqual([]);
    const done = fulfilled(settled);
    expect(done).toHaveLength(finals.length);
    for (const { last4, measured } of done) expectInRange(last4, measured);
    const values = done.map((d) => Math.round(d.measured.elapsedMs));
    console.log(
      `F04 tempo real: ${finals.length} autorizações, ${Math.min(...values)} a ${Math.max(...values)} ms, ` +
        `total ${Math.round(performance.now() - start)} ms`,
    );
    return performance.now() - start;
  }

  const cycle = (finals: string[], n: number) => Array.from({ length: n }, (_, i) => finals[i % finals.length] as string);

  it('F04-A01, A02 e A05: 20 autorizações rápidas entre 2,0 e 4,0 s', async () => {
    await measureBurst(cycle(FAST_FINALS, 20));
  });

  it('F04-A03 e A04: 10 autorizações lentas entre 32 e 38 s', { timeout: 60_000 }, async () => {
    await measureBurst(cycle(SLOW_FINALS, 10));
  });

  it('F04-A07: 30 simultâneas de todos os finais, cada uma na sua faixa', { timeout: 60_000 }, async () => {
    const total = await measureBurst(cycle([...FAST_FINALS, ...SLOW_FINALS], 30));
    expect(total).toBeLessThanOrEqual(38_000 + 1_000);
  });
});

describe.runIf(gateLevel() === 'full')('XC-F04-F00 tempo real: modo padrão sem configuração', () => {
  let built: BuiltApp;
  let db: Db;
  beforeAll(async () => {
    built = await buildApp({ env: appEnv(), logger: false });
    db = createDb(databaseUrl(), { max: 2 });
  });
  afterAll(async () => {
    await built.close();
    await db.close();
  });

  it('0001 responde aprovado entre 2,0 e 4,0 s', async () => {
    const created = await db.tx((tx) => authorize(tx, cardEnding('0001')));
    if (!created.ok) throw new Error(created.error);
    const id = created.value.authorizationId;
    const measured = await waitForOutcome(async () => (await resultsFor([id])).get(id));
    expectInRange('0001', measured);
    console.log(`XC-F04-F00 modo padrão: 0001 em ${Math.round(measured.elapsedMs)} ms`);
  });
});
