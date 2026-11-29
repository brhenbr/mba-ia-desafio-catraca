import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const TMP_ROOT = join(import.meta.dirname, '..', '.tmp');

export function randomSuffix(): string {
  return randomBytes(4).toString('hex');
}

export interface ExampleModule {
  name: string;
  table: string;
  route: string;
}

/**
 * Escreve um módulo de exemplo (rota, migração e seed próprios) em `<modulesDir>/<name>/`.
 * Serve de fixture para os testes do executor de migrações e de seed e do merge paralelo (F00-A05, A10).
 * Os módulos de exemplo vivem só em `tests/`, nunca em `src/modules/`.
 */
export function writeExampleModule(
  modulesDir: string,
  name: string,
  opts: { dependsOn?: string[]; migrationVersion?: string } = {},
): ExampleModule {
  const table = `${name}_items`;
  const route = `/example/${name}`;
  const dir = join(modulesDir, name);
  mkdirSync(join(dir, 'migrations'), { recursive: true });
  writeFileSync(
    join(dir, 'index.ts'),
    `export default {
  name: '${name}',
  dependsOn: ${JSON.stringify(opts.dependsOn ?? [])},
  register(ctx) {
    ctx.app.get('${route}', async () => ({ module: '${name}' }));
  },
};
`,
  );
  writeFileSync(
    join(dir, 'migrations', `${opts.migrationVersion ?? '20261128120000'}_create_${table}.sql`),
    `CREATE TABLE ${table} (id text PRIMARY KEY, label text NOT NULL);\n`,
  );
  writeFileSync(
    join(dir, 'seed.ts'),
    `export async function seed(db) {
  await db.query(
    "INSERT INTO ${table} (id, label) VALUES ('seed-1', 'Seed') ON CONFLICT (id) DO NOTHING",
  );
}
`,
  );
  return { name, table, route };
}

export function makeModulesDir(): { dir: string; cleanup(): void } {
  const dir = join(TMP_ROOT, `modules-${randomSuffix()}`);
  mkdirSync(dir, { recursive: true });
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
