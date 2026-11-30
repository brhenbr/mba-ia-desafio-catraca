// Pool da aplicação (ADR 0002): teto de conexões e conexões mantidas depois de ociosas.
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { createDb, HTTP_POOL_SIZE } from '../../src/core/db.ts';
import type { Db } from '../../src/core/types.ts';
import { databaseUrl } from '../support/app-env.ts';

/** Processos do Postgres usados por 30 consultas simultâneas. */
async function backends(db: Db): Promise<number[]> {
  const results = await Promise.all(
    Array.from({ length: 30 }, () =>
      db.query<{ pid: number }>('SELECT pg_backend_pid() AS pid FROM pg_sleep(0.05)'),
    ),
  );
  return [...new Set(results.map((r) => r.rows[0]!.pid))].sort((a, b) => a - b);
}

describe('pool da aplicação', () => {
  it('com keepIdle, usa no máximo o teto e reaproveita as mesmas conexões depois de 10,5 s ocioso', async () => {
    const db = createDb(databaseUrl(), { max: HTTP_POOL_SIZE, keepIdle: true });
    try {
      const first = await backends(db);
      expect(first).toHaveLength(HTTP_POOL_SIZE);
      await sleep(10_500); // além do prazo de ociosidade padrão do `pg`
      expect(await backends(db)).toEqual(first);
    } finally {
      await db.close();
    }
  });
});
