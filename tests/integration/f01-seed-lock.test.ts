import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { createDb } from '../../src/core/db.ts';
import { discoverModules } from '../../src/core/loader.ts';
import { runMigrations } from '../../src/core/migrate.ts';
import { runSeeds } from '../../src/core/seed.ts';
import { databaseUrl } from '../support/app-env.ts';
import { scalar } from '../support/counts.ts';
import { makeModulesDir, randomSuffix, writeExampleModule } from '../support/fixture-modules.ts';

describe('executor de seed: a fila na trava não é cortada pelo statement_timeout (V16)', () => {
  it('espera mais que o statement_timeout da sessão sem 57014, e as seeds voltam a ter limite', async () => {
    const { dir, cleanup } = makeModulesDir();
    const example = writeExampleModule(dir, `lock_${randomSuffix()}`);
    // A seed grava o statement_timeout com que de fato roda.
    writeFileSync(
      join(dir, example.name, 'seed.ts'),
      `export async function seed(db) {
  await db.query(
    "INSERT INTO ${example.table} (id, label) VALUES ('seed-1', current_setting('statement_timeout')) ON CONFLICT (id) DO NOTHING",
  );
}
`,
    );
    // Uma só conexão: o SET de sessão abaixo vale para a transação do executor.
    const db = createDb(databaseUrl(), { max: 1 });
    const holder = new pg.Client({ connectionString: databaseUrl() });
    try {
      const modules = await discoverModules(dir);
      await runMigrations(databaseUrl(), modules);
      await db.query("SET statement_timeout = '500ms'");

      await holder.connect();
      await holder.query('BEGIN');
      await holder.query("SELECT pg_advisory_xact_lock(hashtext('catraca:seed'))");
      // Aqui a espera é o objeto do teste: a trava fica retida por 3 vezes o limite de instrução.
      const release = new Promise<void>((resolve, reject) => {
        setTimeout(() => holder.query('COMMIT').then(() => resolve(), reject), 1500);
      });

      await Promise.all([runSeeds(db, modules), release]);

      // Dentro da seed o limite é o das opções de conexão (10 s), não zero.
      expect(await scalar<string>(db, `SELECT label FROM ${example.table}`)).toBe('10s');
    } finally {
      await holder.end().catch(() => {});
      await db.close();
      cleanup();
    }
  });
});
