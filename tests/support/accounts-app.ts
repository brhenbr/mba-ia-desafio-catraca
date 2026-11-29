import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildApp, type BuiltApp } from '../../src/core/app.ts';
import type { Env } from '../../src/core/config.ts';
import { appEnv } from './app-env.ts';
import { makeModulesDir, randomSuffix } from './fixture-modules.ts';

export const TEST_TOKEN = 'catraca-test-token';
export const ACCOUNTS_DIR = join(import.meta.dirname, '..', '..', 'src', 'modules', 'accounts');

export interface AccountsApp {
  built: BuiltApp;
  close(): Promise<void>;
}

/**
 * Sobe o app real com o módulo `accounts` (por link simbólico, sem copiar) e um módulo `probe`
 * que depende dele e registra rotas depois do plugin de sessão: prova que `req.actor` e a
 * checagem de Origin valem para rotas de outros módulos (F05, F06...).
 */
export async function buildAccountsApp(
  opts: { profile?: 'test' | 'default'; env?: Env } = {},
): Promise<AccountsApp> {
  const { dir, cleanup } = makeModulesDir();
  symlinkSync(ACCOUNTS_DIR, join(dir, 'accounts'), 'dir');
  const probeDir = join(dir, 'probe');
  mkdirSync(probeDir, { recursive: true });
  writeFileSync(
    join(probeDir, 'index.ts'),
    `export default {
  name: 'probe',
  dependsOn: ['accounts'],
  register(ctx) {
    ctx.app.get('/probe', async (req) => req.actor);
    ctx.app.post('/probe', async (req) => req.actor);
  },
};
`,
  );
  const built = await buildApp({
    env: appEnv({ CATRACA_PROFILE: opts.profile ?? 'test', ...opts.env }),
    modulesDir: dir,
    logger: false,
  });
  return {
    built,
    async close() {
      await built.close();
      cleanup();
    },
  };
}

export function unique(label: string): string {
  return `${label}-${randomSuffix()}`;
}

export function uniqueEmail(label = 'p'): string {
  return `${unique(label)}@example.com`;
}

export const internalHeaders = (extra: Record<string, string> = {}) => ({
  'x-test-token': TEST_TOKEN,
  ...extra,
});

/** Primeiro valor `sid=...` de um Set-Cookie (para reenviar como `Cookie`). */
export function cookieOf(setCookie: string | string[] | undefined): string {
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  if (!raw) throw new Error('resposta sem Set-Cookie');
  return (raw.split(';')[0] as string).trim();
}
