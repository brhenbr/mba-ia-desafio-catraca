import type { BuiltApp } from '../../src/core/app.ts';
import type { Queryable } from '../../src/core/types.ts';

export const TEST_TOKEN = 'catraca-test-token';

/** Cartão fictício de 16 dígitos terminado no final pedido. */
export const cardEnding = (last4: string): string => `400000000000${last4}`;

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Atraso gravado pelo gateway, em ms, lido direto do banco (relógio do banco). */
export async function storedDelayMs(db: Queryable, id: string): Promise<number> {
  const { rows } = await db.query<{ ms: string }>(
    'SELECT extract(epoch FROM due_at - created_at) * 1000 AS ms FROM gateway_authorizations WHERE id = $1',
    [id],
  );
  if (!rows[0]) throw new Error(`autorização ${id} não encontrada`);
  return Number(rows[0].ms);
}

export interface Measured {
  outcome: string;
  elapsedMs: number;
}

/**
 * Hora de parede do instante `at` (de `performance.now()`), no mesmo relógio do banco que define
 * `due_at` (ADR 0012:um único relógio; app, testes e Postgres compartilham o kernel). O monotônico
 * não serve: em VMs (WSL2) ele pode correr alguns por cento mais lento que o relógio de parede.
 * Duas amostras separadas por 250 ms, ficando com a maior, descartam o recuo transitório que a
 * sincronização de hora do hipervisor pode causar. Não adiciona latência ao instante medido.
 */
export async function wallTimeOf(at: number): Promise<number> {
  const first = Date.now() - performance.now();
  await sleep(250);
  return at + Math.max(first, Date.now() - performance.now());
}

/**
 * Tempo do instante em que o chamador tem o id (resposta recebida e, se houver, commit feito)
 * até o resultado aparecer, sondando a cada `pollMs`.
 */
export async function waitForOutcome(
  read: () => Promise<string | undefined>,
  opts: { pollMs?: number; timeoutMs?: number } = {},
): Promise<Measured> {
  const start = performance.now();
  const startWall = wallTimeOf(start);
  const { pollMs = 25, timeoutMs = 45_000 } = opts;
  for (;;) {
    const outcome = await read();
    const now = performance.now();
    if (outcome !== undefined) {
      const [from, to] = await Promise.all([startWall, wallTimeOf(now)]);
      return { outcome, elapsedMs: to - from };
    }
    if (now - start > timeoutMs) throw new Error(`sem resultado após ${timeoutMs} ms`);
    await sleep(pollMs);
  }
}

/** Chamadas à superfície `/internal/gateway` de um app em processo (perfil de teste). */
export function gatewayHttp(built: BuiltApp) {
  const headers = { 'x-test-token': TEST_TOKEN };
  return {
    async authorize(cardNumber: string): Promise<string> {
      const res = await built.app.inject({
        method: 'POST',
        url: '/internal/gateway/authorize',
        headers,
        payload: { cardNumber },
      });
      if (res.statusCode !== 200) throw new Error(`authorize: ${res.statusCode} ${res.body}`);
      return res.json().authorizationId as string;
    },
    async results(ids: string[]): Promise<Record<string, string>> {
      const res = await built.app.inject({ url: `/internal/gateway/results?ids=${ids.join(',')}`, headers });
      if (res.statusCode !== 200) throw new Error(`results: ${res.statusCode} ${res.body}`);
      return res.json().results as Record<string, string>;
    },
    async info(id: string): Promise<{ outcome: string; dueAt: string; createdAt: string }> {
      const res = await built.app.inject({ url: `/internal/gateway/authorizations/${id}`, headers });
      if (res.statusCode !== 200) throw new Error(`authorizations: ${res.statusCode} ${res.body}`);
      return res.json();
    },
  };
}
