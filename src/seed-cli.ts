// Roda migrações e seed uma vez e sai. Usado pelos gates para provar idempotência e
// concorrência com processos reais: `docker compose run --rm app node src/seed-cli.ts`.
import { loadConfig } from './core/config.ts';
import { createDb } from './core/db.ts';
import { discoverModules } from './core/loader.ts';
import { runMigrations } from './core/migrate.ts';
import { runSeeds } from './core/seed.ts';

const config = loadConfig();
const db = createDb(config.databaseUrl, { max: 2 });
try {
  const modules = await discoverModules();
  const migrated = await runMigrations(config.databaseUrl, modules);
  const seeded = await runSeeds(db, modules);
  console.log(
    `seed ok: ${migrated.applied.length} migrações aplicadas, ${migrated.skipped} já existentes, ` +
      `${seeded.length} seeds executadas`,
  );
} finally {
  await db.close();
}
