import Fastify, { type FastifyInstance } from 'fastify';
import { BackgroundRunner } from './background.ts';
import { OffsetClock, systemClock } from './clock.ts';
import { randomCodeGenerator } from './codes.ts';
import { loadConfig, type Config, type Env } from './config.ts';
import { createDb, HTTP_POOL_SIZE } from './db.ts';
import { errorHandler } from './errors.ts';
import { partnerKeyGuard, testTokenGuard } from './guards.ts';
import { html } from './html.ts';
import { registerCoreInternal } from './internal.ts';
import { layout } from './layout.ts';
import { discoverModules, DEFAULT_MODULES_DIR } from './loader.ts';
import { loggerOptions } from './logger.ts';
import { runMigrations } from './migrate.ts';
import { notFoundPage } from './not-found.ts';
import { runSeeds } from './seed.ts';
import type { Clock, CodeGenerator, LoadedModule, ModuleContext, ModuleOverrides } from './types.ts';

/** Pontos de injeção só para a suíte (contratos §12). `main.ts` nunca os passa. */
export interface AppOverrides extends ModuleOverrides {
  clock?: Clock;
  codes?: CodeGenerator;
}

export interface BuildAppOptions {
  overrides?: AppOverrides;
  config?: Partial<Config>;
  /** Variáveis de ambiente lidas por `loadConfig` (padrão: process.env). */
  env?: Env;
  /** Pasta de módulos (padrão: src/modules). Usada pela suíte com módulos de exemplo. */
  modulesDir?: string;
  /** Aplicar migrações e seed antes de registrar os módulos (padrão: true). */
  migrate?: boolean;
  /** Registrar logs do Fastify (padrão: nível de config; testes passam `logLevel: 'silent'`). */
  logger?: boolean;
}

export interface BuiltApp {
  app: FastifyInstance;
  config: Config;
  modules: LoadedModule[];
  /** Clock deslocável do perfil de teste; no padrão é o relógio do sistema. */
  clock: Clock;
  close(): Promise<void>;
}

export async function buildApp(opts: BuildAppOptions = {}): Promise<BuiltApp> {
  const config = loadConfig(opts.env ?? process.env, opts.config);
  const overrides = opts.overrides ?? {};
  const db = createDb(config.databaseUrl, { max: HTTP_POOL_SIZE, keepIdle: true });
  const bgDb = createDb(config.databaseUrl, { max: 2 });
  let app: FastifyInstance | undefined;

  try {
    const modules = await discoverModules(opts.modulesDir ?? DEFAULT_MODULES_DIR);

    if (opts.migrate !== false) {
      await runMigrations(config.databaseUrl, modules);
      await runSeeds(db, modules);
    }

    const testProfile = config.profile === 'test';
    const offsetClock = new OffsetClock(overrides.clock ?? systemClock);
    const clock: Clock = testProfile ? offsetClock : (overrides.clock ?? systemClock);

    app = Fastify({
      logger: opts.logger === false ? false : loggerOptions(config.logLevel),
    });
    const instance = app;

    instance.setNotFoundHandler(async (_req, reply) => {
      return reply.code(404).type('text/html; charset=utf-8').send(notFoundPage);
    });
    // Antes de qualquer rota: os escopos dos módulos herdam este tratador.
    instance.setErrorHandler(errorHandler(testProfile));

    if (testProfile && config.testToken) {
      instance.addHook('onRequest', testTokenGuard(config.testToken));
    }
    instance.addHook('onRequest', partnerKeyGuard(config.partnerApiKey));

    instance.get('/healthz', async () => ({ status: 'ok' }));

    if (testProfile) registerCoreInternal(instance, { clock: offsetClock, db });

    const background = new BackgroundRunner(bgDb, (name, err) =>
      instance.log.error({ err, task: name }, 'falha no laço de fundo'),
    );
    instance.addHook('onReady', async () => background.start());
    instance.addHook('onClose', async () => background.stop());

    const ctx: ModuleContext = {
      app: instance,
      db,
      bgDb,
      config,
      clock,
      codes: overrides.codes ?? randomCodeGenerator,
      logger: instance.log,
      background: { every: (name, ms, fn) => background.every(name, ms, fn) },
    };
    const { lockEvent, cancellationHandlers } = overrides;
    if (lockEvent || cancellationHandlers) ctx.overrides = { lockEvent, cancellationHandlers };
    for (const { module } of modules) {
      await module.register(ctx);
    }
    // Aplica os plugins enfileirados pelos módulos para saber quais rotas existem.
    await instance.after();

    // Abertura de `/` somente se nenhum módulo (F06) tomou a rota.
    if (!instance.hasRoute({ method: 'GET', url: '/' })) {
      instance.get('/', async (_req, reply) =>
        reply
          .type('text/html; charset=utf-8')
          .send(
            layout({
              title: 'Catraca',
              body: html`<h1>Catraca</h1><p>Venda de ingressos para eventos pequenos.</p>`,
            }),
          ),
      );
    }

    await instance.ready();

    return {
      app: instance,
      config,
      modules,
      clock,
      async close() {
        await instance.close();
        await db.close();
        await bgDb.close();
      },
    };
  } catch (err) {
    await app?.close().catch(() => {});
    await db.close().catch(() => {});
    await bgDb.close().catch(() => {});
    throw err;
  }
}
