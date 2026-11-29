import type { Queryable } from '../../src/core/types.ts';

/** Contagem direta por SQL, independente das operações de domínio (oráculo dos testes). */
export async function scalar<T = number>(
  db: Queryable,
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  const { rows } = await db.query<Record<string, T>>(sql, params);
  const first = rows[0];
  if (!first) throw new Error(`consulta sem linha: ${sql}`);
  return Object.values(first)[0] as T;
}

export async function countRows(
  db: Queryable,
  table: string,
  where = 'true',
  params: unknown[] = [],
): Promise<number> {
  if (!/^[a-z_][a-z0-9_]*$/.test(table)) throw new Error(`tabela inválida: ${table}`);
  return Number(await scalar(db, `SELECT count(*) FROM ${table} WHERE ${where}`, params));
}
