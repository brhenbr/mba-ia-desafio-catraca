import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import type { LoadedModule } from './types.ts';

const MIGRATION_FILE = /^(\d{14})_[a-z0-9_]+\.sql$/;
const LOCK_KEY = 'catraca:migrate';

export interface MigrationFile {
  module: string;
  version: string;
  file: string;
  path: string;
  sql: string;
  checksum: string;
}

export function listMigrations(loaded: LoadedModule): MigrationFile[] {
  const dir = join(loaded.dir, 'migrations');
  if (!existsSync(dir)) return [];
  const files: MigrationFile[] = [];
  const versions = new Set<string>();
  for (const file of readdirSync(dir).filter((f) => f !== '.gitkeep').sort()) {
    const m = MIGRATION_FILE.exec(file);
    if (!m) {
      throw new Error(`${join(dir, file)}: nome fora do padrão AAAAMMDDHHMMSS_descricao.sql`);
    }
    const version = m[1] as string;
    if (versions.has(version)) {
      throw new Error(`${loaded.module.name}: versão ${version} repetida em ${file}`);
    }
    versions.add(version);
    const sql = readFileSync(join(dir, file), 'utf8');
    files.push({
      module: loaded.module.name,
      version,
      file,
      path: join(dir, file),
      sql,
      checksum: createHash('sha256').update(sql).digest('hex'),
    });
  }
  return files;
}

export interface MigrateResult {
  applied: string[];
  skipped: number;
}

/**
 * Aplica as migrações pendentes em ordem topológica de módulos e, dentro do módulo, por versão.
 * Conjunto, não marca-d'água: o critério é "ainda não registrada". Cada arquivo roda em uma
 * transação junto com o registro em `schema_migrations`. Arquivo já aplicado com checksum
 * diferente derruba a subida (migração aplicada é imutável).
 */
export async function runMigrations(
  databaseUrl: string,
  modules: LoadedModule[],
): Promise<MigrateResult> {
  const client = new pg.Client({
    connectionString: databaseUrl,
    options: '-c timezone=UTC -c lock_timeout=60000 -c statement_timeout=120000',
  });
  await client.connect();
  const result: MigrateResult = { applied: [], skipped: 0 };
  try {
    await client.query('SELECT pg_advisory_lock(hashtext($1))', [LOCK_KEY]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      module      text        NOT NULL,
      version     text        NOT NULL CHECK (version ~ '^[0-9]{14}$'),
      checksum    text        NOT NULL,
      applied_at  timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (module, version)
    )`);
    const { rows } = await client.query<{ module: string; version: string; checksum: string }>(
      'SELECT module, version, checksum FROM schema_migrations',
    );
    const done = new Map(rows.map((r) => [`${r.module}/${r.version}`, r.checksum]));

    for (const loaded of modules) {
      for (const mig of listMigrations(loaded)) {
        const key = `${mig.module}/${mig.version}`;
        const known = done.get(key);
        if (known !== undefined) {
          if (known !== mig.checksum) {
            throw new Error(
              `migração alterada depois de aplicada: ${mig.path} ` +
                '(crie uma nova migração; em branch não integrada, use ./catraca reset)',
            );
          }
          result.skipped++;
          continue;
        }
        try {
          await client.query('BEGIN');
          await client.query(mig.sql);
          await client.query(
            'INSERT INTO schema_migrations (module, version, checksum) VALUES ($1, $2, $3)',
            [mig.module, mig.version, mig.checksum],
          );
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK').catch(() => {});
          throw new Error(`falha ao aplicar ${mig.path}: ${(err as Error).message}`);
        }
        result.applied.push(key);
      }
    }
    return result;
  } finally {
    await client.query('SELECT pg_advisory_unlock_all()').catch(() => {});
    await client.end();
  }
}
