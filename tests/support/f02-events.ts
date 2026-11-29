import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { buildApp, type BuiltApp } from '../../src/core/app.ts';
import type { Env } from '../../src/core/config.ts';
import type { EventInput } from '../../src/modules/events/api.ts';
import { appEnv } from './app-env.ts';
import { FakeClock } from './fakes.ts';
import { makeModulesDir, randomSuffix } from './fixture-modules.ts';

export const EVENTS_DIR = join(import.meta.dirname, '..', '..', 'src', 'modules', 'events');
export const TEST_TOKEN = 'catraca-test-token';

export interface EventsApp extends BuiltApp {
  fakeClock: FakeClock;
}

/**
 * Sobe a aplicação só com o módulo `events` (pasta de módulos temporária com um link para o real),
 * para que os testes de F02 continuem valendo quando outras features entrarem em `src/modules/`.
 * Com `test: true` usa o perfil de teste (rotas `/internal`).
 */
export async function buildEventsApp(
  opts: { test?: boolean; clock?: FakeClock; env?: Env } = {},
): Promise<EventsApp> {
  const { dir, cleanup } = makeModulesDir();
  symlinkSync(EVENTS_DIR, join(dir, 'events'), 'dir');
  const fakeClock = opts.clock ?? new FakeClock();
  const env = appEnv({
    ...(opts.test ? { CATRACA_PROFILE: 'test', CATRACA_GATE_LEVEL: process.env.CATRACA_GATE_LEVEL } : {}),
    ...opts.env,
  });
  const built = await buildApp({ env, modulesDir: dir, logger: false, overrides: { clock: fakeClock } });
  return {
    ...built,
    fakeClock,
    async close() {
      await built.close();
      cleanup();
    },
  };
}

/** Identificador de organizador único por teste (F02 não conhece contas). */
export function newActor(): string {
  return `org_${randomSuffix()}${randomSuffix()}`;
}

/** Entrada válida em relação ao `FakeClock` padrão (2026-12-01T12:00Z). */
export function validInput(over: Partial<EventInput> = {}): EventInput {
  return {
    name: 'Show no bar',
    venue: 'Bar do Zé',
    startsAt: new Date('2027-03-01T23:00:00.000Z'),
    capacity: 5,
    price: '100,00',
    ...over,
  };
}
