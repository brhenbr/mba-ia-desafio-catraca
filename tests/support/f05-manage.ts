import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildApp, type BuiltApp } from '../../src/core/app.ts';
import type { Env } from '../../src/core/config.ts';
import { readDemoCredentials } from '../../src/core/config.ts';
import { login, register, sessionCookie } from '../../src/modules/accounts/api.ts';
import type { Clock } from '../../src/core/types.ts';
import { createDb } from '../../src/core/db.ts';
import { appEnv, databaseUrl } from './app-env.ts';
import { makeModulesDir, randomSuffix } from './fixture-modules.ts';

const MODULES = join(import.meta.dirname, '..', '..', 'src', 'modules');
const SOURCE_URL = (path: string) => new URL(`../../src/${path}`, import.meta.url).href;

export const HOST = 'localhost:80';
export const ORIGIN = `http://${HOST}`;

export interface ManageApp extends BuiltApp {
  close(): Promise<void>;
}

/**
 * Módulo novo, criado em tempo de teste, que entra na página de gestão só pela `ManageApi`
 * (F05-A08): nenhum arquivo existente é editado. `register` é o corpo da função `register(ctx)`;
 * `getManageApi` e `html` ficam no escopo.
 */
export interface SectionModule {
  name: string;
  register: string;
}

/** Sobe `accounts`, `events`, `manage` (por link) e módulos extras; não depende de outras features. */
export async function buildManageApp(
  opts: { extra?: SectionModule[]; clock?: Clock; env?: Env; profile?: 'test' | 'default' } = {},
): Promise<ManageApp> {
  const { dir, cleanup } = makeModulesDir();
  try {
    for (const name of ['accounts', 'events', 'manage']) {
      symlinkSync(join(MODULES, name), join(dir, name), 'dir');
    }
    for (const extra of opts.extra ?? []) {
      mkdirSync(join(dir, extra.name), { recursive: true });
      writeFileSync(
        join(dir, extra.name, 'index.ts'),
        `import { getManageApi } from ${JSON.stringify(SOURCE_URL('modules/manage/api.ts'))};
import { html } from ${JSON.stringify(SOURCE_URL('core/html.ts'))};
export default {
  name: ${JSON.stringify(extra.name)},
  dependsOn: ['manage'],
  register(ctx) {
${extra.register}
  },
};
`,
      );
    }
    const built = await buildApp({
      env: appEnv({ CATRACA_PROFILE: opts.profile ?? 'test', ...opts.env }),
      modulesDir: dir,
      logger: false,
      overrides: opts.clock ? { clock: opts.clock } : undefined,
    });
    return {
      ...built,
      async close() {
        await built.close();
        cleanup();
      },
    };
  } catch (err) {
    cleanup();
    throw err;
  }
}

export interface Person {
  id: string;
  cookie: string;
}

async function openSession(email: string, password: string): Promise<Person> {
  const result = await login({ email, password });
  if (!result.ok) throw new Error(`login falhou para ${email}`);
  return {
    id: result.value.userId,
    cookie: sessionCookie(result.value.sessionToken).split(';')[0] as string,
  };
}

/** Contas da seed: organizadores A e B e o participante. */
export async function seedPeople(): Promise<{ a: Person; b: Person; participant: Person }> {
  const { organizers, participant } = readDemoCredentials();
  const [first, second] = organizers as [(typeof organizers)[number], (typeof organizers)[number]];
  return {
    a: await openSession(first.email, first.password),
    b: await openSession(second.email, second.password),
    participant: await openSession(participant.email, participant.password),
  };
}

async function newAccount(promote: boolean): Promise<Person> {
  const email = `f05-${randomSuffix()}@example.com`;
  const password = 'senha-boa-123';
  const created = await register({ name: 'Pessoa F05', email, password });
  if (!created.ok) throw new Error('cadastro falhou');
  if (promote) {
    // Só de teste (o produto não cria organizador, R13): evita que arquivos que rodam em
    // paralelo dividam a lista de eventos da conta da seed.
    const db = createDb(databaseUrl(), { max: 1 });
    try {
      await db.query("UPDATE users SET role = 'organizer' WHERE id = $1", [created.value.userId]);
    } finally {
      await db.close();
    }
  }
  return openSession(email, password);
}

export const newParticipant = (): Promise<Person> => newAccount(false);

/** Organizador novo, sem eventos. */
export const newOrganizer = (): Promise<Person> => newAccount(true);

export function get(app: ManageApp, url: string, who?: Person) {
  return app.app.inject({
    method: 'GET',
    url,
    headers: { host: HOST, ...(who ? { cookie: who.cookie } : {}) },
  });
}

/** POST de formulário como o navegador: urlencoded, com cookie e `Origin` do produto. */
export function post(
  app: ManageApp,
  url: string,
  who?: Person,
  fields: Record<string, string> = {},
  headers: Record<string, string> = { origin: ORIGIN },
) {
  return app.app.inject({
    method: 'POST',
    url,
    headers: {
      host: HOST,
      'content-type': 'application/x-www-form-urlencoded',
      ...(who ? { cookie: who.cookie } : {}),
      ...headers,
    },
    payload: new URLSearchParams(fields).toString(),
  });
}

/** `AAAA-MM-DDTHH:MM` (-03:00) daqui a `days` dias. */
export function localDate(days: number): string {
  return new Date(Date.now() + days * 86_400_000 - 3 * 3_600_000).toISOString().slice(0, 16);
}

export function eventFields(over: Record<string, string> = {}): Record<string, string> {
  return {
    name: `Show ${randomSuffix()}`,
    location: 'Bar do Zé',
    startsAt: localDate(30),
    capacity: '5',
    price: '100,00',
    ...over,
  };
}

/** Cria pela tela e devolve o id do `Location`. */
export async function createByForm(
  app: ManageApp,
  who: Person,
  over: Record<string, string> = {},
): Promise<{ id: string; name: string }> {
  const fields = eventFields(over);
  const res = await post(app, '/manage/events/new', who, fields);
  const match = /^\/manage\/events\/(evt_[a-z0-9]{10})$/.exec(String(res.headers.location));
  if (res.statusCode !== 303 || !match) {
    throw new Error(`criação falhou: ${res.statusCode} ${res.headers.location}`);
  }
  return { id: match[1] as string, name: fields.name as string };
}

/** Texto de cada elemento com `data-testid="<id>"`, como o `tid` do roteiro do avaliador. */
export function testIds(page: string, testId: string): string[] {
  const re = new RegExp(`data-testid="${testId}"[^>]*>([\\s\\S]*?)</`, 'g');
  return [...page.matchAll(re)].map((m) => (m[1] as string).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
}

export const hasTestId = (page: string, testId: string) => page.includes(`data-testid="${testId}"`);

export const sectionIds = (page: string) =>
  [...page.matchAll(/data-testid="section" data-section-id="([^"]+)"/g)].map((m) => m[1] as string);

/** Status, corpo e cabeçalhos sem os que mudam a cada resposta (`date`). */
export function shape(res: { statusCode: number; payload: string; headers: Record<string, unknown> }) {
  const { date: _date, ...headers } = res.headers;
  return { status: res.statusCode, headers, body: res.payload };
}
