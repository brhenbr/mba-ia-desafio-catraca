import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import type { Config } from './config.ts';

export type Result<T, E extends string> = { ok: true; value: T } | { ok: false; error: E };

export interface Queryable {
  query<R = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: R[]; rowCount: number }>;
}

/** Transação aberta por `db.tx(fn)`. */
export type Tx = Queryable;

export interface Db extends Queryable {
  tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export type Actor =
  | { role: 'visitor' }
  | { role: 'participant' | 'organizer'; id: string };

export interface Clock {
  now(): Date;
}

export interface CodeGenerator {
  next(): string;
}

/** Seção da página de gestão; preenchida por F05 (contratos §0). */
export type ManageApi = unknown;

export interface ModuleContext {
  app: FastifyInstance;
  /** Pool HTTP (`HTTP_POOL_SIZE` conexões, em `db.ts`). */
  db: Db;
  /** Pool próprio de 2 conexões, só para laços de fundo. */
  bgDb: Db;
  config: Config;
  clock: Clock;
  codes: CodeGenerator;
  logger: FastifyBaseLogger;
  background: {
    every(name: string, ms: number, fn: (db: Db) => Promise<void>): void;
  };
  manage?: ManageApi;
  /** Só existe quando a suíte passa `overrides` ao `buildApp` (contratos §12). */
  overrides?: Readonly<ModuleOverrides>;
}

/**
 * Pontos de injeção da suíte repassados aos módulos (contratos §12, mutação de protocolo).
 * `core` não importa módulos: por isso o retorno de `lockEvent` é `unknown`.
 */
export interface ModuleOverrides {
  lockEvent?: (tx: Tx, eventId: string) => Promise<unknown>;
  /** Adicionais: rodam depois dos tratadores registrados, na mesma transação. */
  cancellationHandlers?: Array<{ onEventCancelled(tx: Tx, eventId: string): Promise<void> }>;
}

export interface Module {
  name: string;
  dependsOn: string[];
  register(ctx: ModuleContext): void | Promise<void>;
}

/** Módulo descoberto em disco: definição e pasta. */
export interface LoadedModule {
  module: Module;
  dir: string;
}
