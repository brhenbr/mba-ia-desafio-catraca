import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createDb } from '../../src/core/db.ts';
import { discoverModules } from '../../src/core/loader.ts';
import { runMigrations } from '../../src/core/migrate.ts';
import type { Db } from '../../src/core/types.ts';
import { databaseUrl } from '../support/app-env.ts';
import { scalar } from '../support/counts.ts';
import { makeModulesDir, randomSuffix, writeExampleModule } from '../support/fixture-modules.ts';

let db: Db;
beforeAll(() => {
  db = createDb(databaseUrl(), { max: 2 });
});
afterAll(() => db.close());

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()?.();
});

async function applied() {
  const made = makeModulesDir();
  cleanups.push(made.cleanup);
  const example = writeExampleModule(made.dir, `ck_${randomSuffix()}`);
  await runMigrations(databaseUrl(), await discoverModules(made.dir));
  const file = join(made.dir, example.name, 'migrations', `20261128120000_create_${example.table}.sql`);
  return { dir: made.dir, example, file };
}

describe('checksum de migração (V16, modelo físico §7)', () => {
  it('checksum: o valor registrado é o sha256 do conteúdo do arquivo aplicado', async () => {
    const { example, file } = await applied();
    const expected = createHash('sha256').update(readFileSync(file, 'utf8')).digest('hex');
    const stored = await scalar<string>(
      db,
      'SELECT checksum FROM schema_migrations WHERE module = $1 AND version = $2',
      [example.name, '20261128120000'],
    );
    expect(stored).toBe(expected);
  });

  it('checksum: migração intacta pode ser reaplicada sem erro (subida repetida)', async () => {
    const { dir } = await applied();
    const res = await runMigrations(databaseUrl(), await discoverModules(dir));
    expect(res.applied).toEqual([]);
  });

  it('checksum: migração integrada editada (acréscimo) é recusada e o erro cita o arquivo', async () => {
    const { dir, file } = await applied();
    appendFileSync(file, '-- edição indevida\n');
    await expect(runMigrations(databaseUrl(), await discoverModules(dir))).rejects.toThrow(file);
  });

  it('checksum: migração integrada editada por troca de conteúdo é recusada', async () => {
    const { dir, example, file } = await applied();
    writeFileSync(file, `CREATE TABLE ${example.table} (id text PRIMARY KEY, label text, extra text);\n`);
    await expect(runMigrations(databaseUrl(), await discoverModules(dir))).rejects.toThrow(
      /alterada depois de aplicada/,
    );
  });

  it('checksum: a correção é uma nova migração, que o executor aplica normalmente', async () => {
    const { dir, example } = await applied();
    writeFileSync(
      join(dir, example.name, 'migrations', '20270303000000_corrige.sql'),
      `ALTER TABLE ${example.table} ADD COLUMN corrigido text;\n`,
    );
    const res = await runMigrations(databaseUrl(), await discoverModules(dir));
    expect(res.applied).toEqual([`${example.name}/20270303000000`]);
  });
});
