import pg from 'pg';
import type { Db, Queryable, Tx } from './types.ts';

// DATE/timestamptz continuam como Date; bigint (count) volta como número seguro.
pg.types.setTypeParser(20, (v) => Number(v));

/** Parâmetros de sessão de toda conexão da aplicação (modelo físico §1). */
const SESSION_OPTIONS = '-c timezone=UTC -c lock_timeout=5000 -c statement_timeout=10000';

/**
 * Conexões do pool HTTP (ADR 0002). Poucas de propósito: cada conexão nova custa um processo do
 * Postgres e a carga do catálogo, pagos no meio da rajada, e as compras de um evento andam uma
 * por vez na trava dele. Com 20 a rajada abria 19 conexões enquanto a trava estava tomada.
 */
export const HTTP_POOL_SIZE = 8;

/** `keepIdle`: não fecha conexão ociosa (o padrão do `pg` fecha em 10 s). */
export function createDb(databaseUrl: string, opts: { max: number; keepIdle?: boolean }): Db {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: opts.max,
    idleTimeoutMillis: opts.keepIdle ? 0 : 10_000,
    options: SESSION_OPTIONS,
  });
  // Erro em conexão ociosa não deve derrubar o processo.
  pool.on('error', () => {});

  const query: Queryable['query'] = async (sql, params) => {
    const res = await pool.query(sql, params as unknown[]);
    return { rows: res.rows, rowCount: res.rowCount ?? 0 };
  };

  return {
    query,
    async tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
        const txApi: Tx = {
          async query(sql, params) {
            const res = await client.query(sql, params as unknown[]);
            return { rows: res.rows, rowCount: res.rowCount ?? 0 } as never;
          },
        };
        const out = await fn(txApi);
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}
