import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/core/app.ts';
import { createDb } from '../../src/core/db.ts';
import { discoverModules } from '../../src/core/loader.ts';
import { runMigrations } from '../../src/core/migrate.ts';
import { runSeeds } from '../../src/core/seed.ts';
import type { Db } from '../../src/core/types.ts';
import { appEnv, databaseUrl } from '../support/app-env.ts';
import { burst, rejected } from '../support/burst.ts';
import { countRows, scalar } from '../support/counts.ts';
import { rounds } from '../support/gate-level.ts';
import { makeModulesDir, randomSuffix, writeExampleModule } from '../support/fixture-modules.ts';

let db: Db;
beforeAll(() => {
  db = createDb(databaseUrl(), { max: 5 });
});
afterAll(() => db.close());

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()?.();
});

function fixture(extraModules: string[] = []) {
  const { dir, cleanup } = makeModulesDir();
  cleanups.push(cleanup);
  const name = `ex_${randomSuffix()}`;
  const example = writeExampleModule(dir, name);
  const others = extraModules.map((n) => writeExampleModule(dir, `${name}_${n}`, { dependsOn: [name] }));
  return { dir, example, others };
}

describe('F00-A05: migrações e seed idempotentes e seguras sob concorrência', () => {
  it('aplica a migração e a seed do módulo de exemplo; rodar de novo não duplica', async () => {
    const { dir, example } = fixture();
    const modules = await discoverModules(dir);

    const first = await runMigrations(databaseUrl(), modules);
    expect(first.applied).toHaveLength(1);
    await runSeeds(db, modules);
    expect(await countRows(db, example.table)).toBe(1);

    const second = await runMigrations(databaseUrl(), modules);
    expect(second.applied).toHaveLength(0);
    expect(second.skipped).toBe(1);
    await runSeeds(db, modules);
    expect(await countRows(db, example.table)).toBe(1);

    const rows = await scalar<number>(db, `SELECT count(*) FROM schema_migrations WHERE module = $1`, [example.name]);
    expect(Number(rows)).toBe(1);
  });

  it('não apaga nem sobrescreve linha que não é da seed', async () => {
    const { dir, example } = fixture();
    const modules = await discoverModules(dir);
    await runMigrations(databaseUrl(), modules);
    await runSeeds(db, modules);

    await db.query(`INSERT INTO ${example.table} (id, label) VALUES ('alheio', 'criado pela interface')`);
    await db.query(`UPDATE ${example.table} SET label = 'editado depois' WHERE id = 'seed-1'`);

    await runSeeds(db, modules);
    await runSeeds(db, modules);

    const alien = await db.query<{ label: string }>(`SELECT label FROM ${example.table} WHERE id = 'alheio'`);
    expect(alien.rows[0]?.label).toBe('criado pela interface');
    const seeded = await db.query<{ label: string }>(`SELECT label FROM ${example.table} WHERE id = 'seed-1'`);
    expect(seeded.rows[0]?.label).toBe('editado depois');
    expect(await countRows(db, example.table)).toBe(2);
  });

  it('várias subidas ao mesmo tempo (buildApp completo) convergem para o mesmo estado', async () => {
    for (let round = 0; round < rounds({ fast: 3, full: 20 }); round++) {
      const { dir, example } = fixture();
      const results = await burst(rounds({ fast: 3, full: 8 }), async () => {
        const built = await buildApp({ env: appEnv(), modulesDir: dir, logger: false });
        await built.close();
      });
      expect(rejected(results), `rodada ${round}`).toEqual([]);
      expect(await countRows(db, example.table), `rodada ${round}`).toBe(1);
      expect(
        Number(await scalar(db, 'SELECT count(*) FROM schema_migrations WHERE module = $1', [example.name])),
      ).toBe(1);
    }
  });

  it('seeds simultâneas pelo executor, direto (sem migrar de novo)', async () => {
    const { dir, example } = fixture();
    const modules = await discoverModules(dir);
    await runMigrations(databaseUrl(), modules);
    const results = await burst(5, () => runSeeds(db, modules));
    expect(rejected(results)).toEqual([]);
    expect(await countRows(db, example.table)).toBe(1);
  });

  it('seed que falha desfaz tudo na mesma transação', async () => {
    const { dir, example } = fixture();
    // Segundo módulo, depende do primeiro, com seed que falha depois de o primeiro semear.
    const bad = writeExampleModule(dir, `${example.name}_bad`, { dependsOn: [example.name] });
    writeFileSync(
      join(dir, bad.name, 'seed.ts'),
      'export async function seed() { throw new Error("falha proposital"); }\n',
    );
    const modules = await discoverModules(dir);
    await runMigrations(databaseUrl(), modules);
    await expect(runSeeds(db, modules)).rejects.toThrow(/falha proposital/);
    expect(await countRows(db, example.table)).toBe(0);
  });
});

describe('migrações: checksum, ordem e conjunto', () => {
  it('recusa subir se a migração aplicada foi alterada e aponta o arquivo', async () => {
    const { dir, example } = fixture();
    const modules = await discoverModules(dir);
    await runMigrations(databaseUrl(), modules);

    const file = join(dir, example.name, 'migrations', `20261128120000_create_${example.table}.sql`);
    appendFileSync(file, '-- alterada depois de aplicada\n');
    const err = await runMigrations(databaseUrl(), await discoverModules(dir)).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain('alterada depois de aplicada');
    expect((err as Error).message).toContain(file);

    await expect(buildApp({ env: appEnv(), modulesDir: dir, logger: false })).rejects.toThrow(/alterada/);
  });

  it('aplica migração mais antiga que outra já aplicada (conjunto, não marca-d\'água)', async () => {
    const { dir, example } = fixture();
    const migDir = join(dir, example.name, 'migrations');
    writeFileSync(join(migDir, '20270101000000_depois.sql'), `ALTER TABLE ${example.table} ADD COLUMN extra_a text;\n`);
    await runMigrations(databaseUrl(), await discoverModules(dir));

    // Branch integrada tarde: versão menor que a última aplicada, mas ainda não registrada.
    writeFileSync(join(migDir, '20261201000000_antes.sql'), `ALTER TABLE ${example.table} ADD COLUMN extra_b text;\n`);
    const res = await runMigrations(databaseUrl(), await discoverModules(dir));
    expect(res.applied).toEqual([`${example.name}/20261201000000`]);
    const cols = await db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = $1`,
      [example.table],
    );
    expect(cols.rows.map((r) => r.column_name)).toEqual(expect.arrayContaining(['extra_a', 'extra_b']));
  });

  it('migração com erro desfaz o arquivo inteiro e não registra versão', async () => {
    const { dir, example } = fixture();
    const migDir = join(dir, example.name, 'migrations');
    writeFileSync(
      join(migDir, '20270202000000_quebrada.sql'),
      `CREATE TABLE ${example.table}_meio (id text);\nSELECT * FROM tabela_que_nao_existe;\n`,
    );
    await expect(runMigrations(databaseUrl(), await discoverModules(dir))).rejects.toThrow(/20270202000000_quebrada/);
    const reg = await scalar(db, `SELECT count(*) FROM schema_migrations WHERE module = $1 AND version = '20270202000000'`, [example.name]);
    expect(Number(reg)).toBe(0);
    const meio = await scalar(db, `SELECT to_regclass('${example.table}_meio') IS NULL`);
    expect(meio).toBe(true);
  });

  it('aplica por módulo na ordem de dependsOn', async () => {
    const { dir, example, others } = fixture(['filho']);
    const modules = await discoverModules(dir);
    expect(modules.map((m) => m.module.name)).toEqual([example.name, others[0]?.name]);
    const res = await runMigrations(databaseUrl(), modules);
    expect(res.applied).toEqual([`${example.name}/20261128120000`, `${others[0]?.name}/20261128120000`]);
  });

  it('conexões abrem com UTC e timeouts do modelo físico', async () => {
    const tz = await scalar<string>(db, `SELECT current_setting('TimeZone')`);
    const lock = await scalar<string>(db, `SELECT current_setting('lock_timeout')`);
    const stmt = await scalar<string>(db, `SELECT current_setting('statement_timeout')`);
    expect([tz, lock, stmt]).toEqual(['UTC', '5s', '10s']);
  });
});
