/**
 * Utilitários de F03. Cada arquivo de teste usa um **banco próprio**: o laço de resolução de um app
 * resolve todos os pendentes do banco, e no banco compartilhado resolveria os de outro arquivo.
 * De quebra, as auditorias A1 a A9 valem para o banco inteiro.
 */
import pg from 'pg';
import { expect } from 'vitest';
import { buildApp, type AppOverrides, type BuiltApp } from '../../src/core/app.ts';
import type { Env } from '../../src/core/config.ts';
import { createDb } from '../../src/core/db.ts';
import type { Db, Queryable, Tx } from '../../src/core/types.ts';
import { cancelEvent, createEvent, publishEvent, type EventView } from '../../src/modules/events/api.ts';
import { authorize } from '../../src/modules/gateway/api.ts';
import { purchase, type PurchaseReceipt, type TicketStatus } from '../../src/modules/tickets/api.ts';
import { appEnv, databaseUrl } from './app-env.ts';
import { retrySpuriousTimeout } from './f03-clock.ts';
import { randomSuffix } from './fixture-modules.ts';

export const TEST_TOKEN = 'catraca-test-token';
export const HELD_DELAY_MS = 60_000;

/** Cartão de 16 dígitos com o final pedido. */
export const card = (last4: string): string => `400000000000${last4}`;
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface TicketsDatabase {
  url: string;
  drop(): Promise<void>;
}

export async function createTicketsDatabase(): Promise<TicketsDatabase> {
  const adminUrl = process.env.ADMIN_DATABASE_URL;
  if (!adminUrl) throw new Error('ADMIN_DATABASE_URL não definida (rode ./catraca gates)');
  const name = `catraca_test_f03_${randomSuffix()}`;
  const admin = async (sql: string) => {
    const client = new pg.Client({ connectionString: adminUrl });
    await client.connect();
    try {
      await client.query(sql);
    } finally {
      await client.end();
    }
  };
  await admin(`CREATE DATABASE ${name}`);
  const url = new URL(databaseUrl());
  url.pathname = `/${name}`;
  return { url: url.toString(), drop: () => admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`) };
}

export interface TicketsAppOptions {
  /** `default`: modo padrão, atrasos reais e sem `/internal`. */
  profile?: 'test' | 'default';
  /** Atrasos do gateway em ms; sem nada, 60 s para todos (o ingresso fica pendente). */
  delays?: Record<string, number> | 'real';
  overrides?: AppOverrides;
}

/** Uma aplicação por vez: os módulos guardam a instância ativa. */
export interface TicketsApp {
  built: BuiltApp;
  /** Pool do teste, independente do da aplicação (oráculo e travas retidas). */
  db: Db;
  url: string;
  organizerId: string;
  participantId: string;
  /** Desliga a aplicação; o banco continua. */
  stop(): Promise<void>;
  /** Fecha (se ainda estiver no ar) e sobe de novo no mesmo banco. */
  restart(): Promise<void>;
  close(): Promise<void>;
}

export async function buildTicketsApp(opts: TicketsAppOptions = {}): Promise<TicketsApp> {
  const database = await createTicketsDatabase();
  const profile = opts.profile ?? 'test';
  const delays = opts.delays ?? { DEFAULT: HELD_DELAY_MS };
  const env: Env = { ...appEnv({ CATRACA_PROFILE: profile }), DATABASE_URL: database.url };
  if (delays !== 'real') {
    for (const [final, ms] of Object.entries(delays)) env[`GATEWAY_DELAY_MS_${final}`] = String(ms);
  }
  const start = () => buildApp({ env, logger: false, overrides: opts.overrides });
  let db: Db | undefined;
  try {
    const built = await start();
    db = createDb(database.url, { max: 10 });
    const userId = async (role: string) => {
      const { rows } = await (db as Db).query<{ id: string }>(
        'SELECT id FROM users WHERE role = $1 ORDER BY email LIMIT 1',
        [role],
      );
      return (rows[0] as { id: string }).id;
    };
    let running = true;
    const app: TicketsApp = {
      built,
      db,
      url: database.url,
      organizerId: await userId('organizer'),
      participantId: await userId('participant'),
      async stop() {
        if (!running) return;
        running = false;
        await app.built.close();
      },
      async restart() {
        await app.stop();
        app.built = await start();
        running = true;
      },
      async close() {
        await app.stop();
        await app.db.close();
        await database.drop();
      },
    };
    return app;
  } catch (err) {
    await db?.close().catch(() => {});
    await database.drop().catch(() => {});
    throw err;
  }
}

/** Evento novo, publicado por padrão, com data a mais de um ano. */
export async function newEvent(
  app: TicketsApp,
  opts: { capacity?: number; price?: string; publish?: boolean } = {},
): Promise<EventView> {
  const created = await createEvent(app.organizerId, {
    name: `Show ${randomSuffix()}`,
    venue: 'Bar do Zé',
    startsAt: new Date(Date.now() + 400 * 24 * 3600 * 1000),
    capacity: opts.capacity ?? 5,
    price: opts.price ?? '100,00',
  });
  if (!created.ok) throw new Error(created.error);
  if (opts.publish === false) return created.value;
  const published = await publishEvent(app.organizerId, created.value.id);
  if (!published.ok) throw new Error(published.error);
  return published.value;
}

export async function cancel(app: TicketsApp, eventId: string, tx?: Tx): Promise<void> {
  const run = () => cancelEvent(app.organizerId, eventId, tx);
  const result = await (tx ? run() : retrySpuriousTimeout(run));
  if (!result.ok) throw new Error(result.error);
}

export const buyAsPartner = (eventId: string, last4 = '0001') =>
  purchase({
    channel: 'partner',
    buyerEmail: `p-${randomSuffix()}@example.com`,
    eventId,
    cardNumber: card(last4),
  });

/** Compra que tem de ser aceita. */
export async function mustBuy(eventId: string, last4 = '0001'): Promise<PurchaseReceipt> {
  const result = await buyAsPartner(eventId, last4);
  if (!result.ok) throw new Error(`compra recusada: ${result.error}`);
  return result.value;
}

/** Vence a autorização do ingresso: o laço o resolve na volta seguinte (ADR 0013 item 5). */
export async function forceDue(db: Queryable, ...ticketIds: string[]): Promise<void> {
  await db.query(
    `UPDATE gateway_authorizations SET due_at = '-infinity'
      WHERE id IN (SELECT authorization_id FROM tickets WHERE id = ANY($1::text[]))`,
    [ticketIds],
  );
}

/* Oráculo independente: SQL direto, nunca as operações de F03. */

export async function statusOf(db: Queryable, ticketId: string): Promise<TicketStatus> {
  const { rows } = await db.query<{ status: TicketStatus }>('SELECT status FROM tickets WHERE id = $1', [
    ticketId,
  ]);
  if (!rows[0]) throw new Error(`ingresso ${ticketId} não existe`);
  return rows[0].status;
}

export async function directCounts(db: Queryable, eventId: string): Promise<Record<string, number>> {
  const { rows } = await db.query<{ status: string; n: number }>(
    'SELECT status, count(*) AS n FROM tickets WHERE event_id = $1 GROUP BY status',
    [eventId],
  );
  return Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]));
}

export async function directOccupied(db: Queryable, eventId: string): Promise<number> {
  const counts = await directCounts(db, eventId);
  return (counts.pending ?? 0) + (counts.confirmed ?? 0);
}

export async function waitForStatus(
  db: Queryable,
  ticketId: string,
  wanted: TicketStatus,
  timeoutMs = 10_000,
): Promise<number> {
  const start = performance.now();
  for (;;) {
    const status = await statusOf(db, ticketId);
    if (status === wanted) return performance.now() - start;
    if (performance.now() - start > timeoutMs) {
      throw new Error(`ingresso ${ticketId}: "${status}" após ${timeoutMs} ms, esperado "${wanted}"`);
    }
    await sleep(20);
  }
}

/** Cria um ingresso e o leva a `confirmed` pelo próprio laço. */
export async function mustBuyConfirmed(app: TicketsApp, eventId: string): Promise<PurchaseReceipt> {
  const receipt = await mustBuy(eventId, '0001');
  await forceDue(app.db, receipt.ticketId);
  await waitForStatus(app.db, receipt.ticketId, 'confirmed');
  return receipt;
}

/** Compra "no meio do caminho", montada à mão na transação do teste (trava já tomada pelo chamador). */
export async function rawReserve(tx: Tx, event: EventView): Promise<string> {
  const authorization = await authorize(tx, card('0001'));
  if (!authorization.ok) throw new Error(authorization.error);
  const id = `tkt_${randomSuffix()}00`;
  await tx.query(
    `INSERT INTO tickets (id, event_id, code, channel, buyer_email, authorization_id, paid_cents)
     VALUES ($1, $2, $3, 'partner', 'retida@example.com', $4, $5)`,
    [id, event.id, randomSuffix().toUpperCase(), authorization.value.authorizationId, event.priceCents],
  );
  return id;
}

/** Transação retida aberta pelo teste: faz `work` e só termina em `commit()` ou `rollback()`. */
export async function holdTransaction<T>(db: Db, work: (tx: Tx) => Promise<T>) {
  let finish!: (commit: boolean) => void;
  const decision = new Promise<boolean>((resolve) => (finish = resolve));
  let ready!: (value: T) => void;
  let broken!: (err: unknown) => void;
  const started = new Promise<T>((resolve, reject) => {
    ready = resolve;
    broken = reject;
  });
  const rollbackSignal = new Error('rollback pedido pelo teste');
  const done = db
    .tx(async (tx) => {
      ready(await work(tx));
      if (!(await decision)) throw rollbackSignal;
    })
    .catch((err) => {
      broken(err);
      if (err !== rollbackSignal) throw err;
    });
  const value = await started;
  return {
    value,
    async commit() {
      finish(true);
      await done;
    },
    async rollback() {
      finish(false);
      await done;
    },
  };
}

/**
 * Prova de bloqueio: espera o banco mostrar `waiters` sessões paradas em trava, aguarda mais 300 ms
 * e confere que nenhuma das operações terminou.
 */
export async function expectBlocked(db: Queryable, operations: Promise<unknown>[], waiters = 1) {
  let settled = 0;
  for (const op of operations) void op.then(() => settled++, () => settled++);
  const start = performance.now();
  for (;;) {
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*) AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if (Number(rows[0]?.n) >= waiters) break;
    if (settled > 0) throw new Error('a operação terminou sem esperar a trava');
    if (performance.now() - start > 4_000) throw new Error(`não vi ${waiters} sessão(ões) bloqueada(s)`);
    await sleep(10);
  }
  await sleep(300);
  expect(settled).toBe(0);
}

/**
 * Auditorias A1 a A9 (mesmas consultas de docs/arquitetura/dados/audit.sql), em uma instrução cada.
 * Devolve só as que têm violação.
 */
export async function auditViolations(db: Queryable): Promise<Record<string, number>> {
  const queries: Record<string, string> = {
    A1: `SELECT e.id FROM events e JOIN tickets t ON t.event_id = e.id
          WHERE t.status IN ('pending','confirmed') GROUP BY e.id, e.capacity HAVING count(*) > e.capacity`,
    A2: `SELECT t.id FROM tickets t JOIN events e ON e.id = t.event_id
          WHERE e.state = 'cancelled' AND t.status IN ('pending','confirmed')`,
    A3: `SELECT t.id FROM tickets t JOIN events e ON e.id = t.event_id WHERE e.state = 'draft'`,
    A4: `SELECT a.id FROM gateway_authorizations a LEFT JOIN tickets t ON t.authorization_id = a.id
          WHERE t.id IS NULL`,
    A5: `SELECT t.id FROM tickets t JOIN events e ON e.id = t.event_id
          WHERE t.status IN ('cancelled','refunded') AND e.state <> 'cancelled'`,
    A6: `SELECT id FROM tickets WHERE (status = 'pending') <> (status_changed_at IS NULL)`,
    A7: `SELECT code FROM tickets GROUP BY code HAVING count(*) > 1
         UNION ALL SELECT email_normalized FROM users GROUP BY email_normalized HAVING count(*) > 1
         UNION ALL SELECT id FROM tickets WHERE code !~ '^[A-Z0-9]{8}$' OR id !~ '^tkt_[a-z0-9]{10}$'
         UNION ALL SELECT id FROM events WHERE id !~ '^evt_[a-z0-9]{10}$'`,
    A9: `SELECT e.id FROM events e LEFT JOIN users u ON u.id = e.owner_id AND u.role = 'organizer'
          WHERE u.id IS NULL`,
  };
  const violations: Record<string, number> = {};
  for (const [name, sql] of Object.entries(queries)) {
    const { rows } = await db.query<{ n: number }>(`SELECT count(*) AS n FROM (${sql}) v`);
    const n = Number(rows[0]?.n);
    if (n > 0) violations[name] = n;
  }
  const digits = await rowsWithText(db, '[0-9]{16}');
  if (digits.length > 0) violations.A8 = digits.length;
  return violations;
}

/** Colunas de texto do esquema em que `pattern` (regex do Postgres) aparece (A8 e F03-A22). */
export async function rowsWithText(db: Queryable, pattern: string): Promise<string[]> {
  const { rows: columns } = await db.query<{ table_name: string; column_name: string }>(
    `SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND data_type IN ('text','character varying','character')
        AND (table_name, column_name) NOT IN (('schema_migrations','checksum'), ('users','password_hash'))`,
  );
  const found: string[] = [];
  for (const { table_name, column_name } of columns) {
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*) AS n FROM "${table_name}" WHERE "${column_name}" ~ $1`,
      [pattern],
    );
    if (Number(rows[0]?.n) > 0) found.push(`${table_name}.${column_name}`);
  }
  return found;
}

/**
 * Gatilho **só do banco de teste** que registra cada mudança de status: prova que cada ingresso
 * muda no máximo o número de vezes esperado, com quantos laços estiverem rodando.
 */
export async function recordStatusChanges(db: Queryable) {
  await db.query(`CREATE TABLE test_status_changes (seq serial, ticket_id text, old_status text, new_status text);
    CREATE FUNCTION test_record_status() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN INSERT INTO test_status_changes (ticket_id, old_status, new_status)
          VALUES (OLD.id, OLD.status, NEW.status); RETURN NEW; END $$;
    CREATE TRIGGER test_record_status AFTER UPDATE OF status ON tickets
      FOR EACH ROW EXECUTE FUNCTION test_record_status()`);
  return async (ticketIds: string[]) => {
    const { rows } = await db.query<{ ticket_id: string; old_status: string; new_status: string }>(
      'SELECT * FROM test_status_changes WHERE ticket_id = ANY($1::text[]) ORDER BY seq',
      [ticketIds],
    );
    return rows.map((r) => `${r.ticket_id}:${r.old_status}>${r.new_status}`);
  };
}

export async function databaseDeadlocks(db: Queryable): Promise<number> {
  const { rows } = await db.query<{ deadlocks: number }>(
    'SELECT deadlocks FROM pg_stat_database WHERE datname = current_database()',
  );
  return Number(rows[0]?.deadlocks);
}
