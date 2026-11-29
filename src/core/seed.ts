import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Db, LoadedModule, Tx } from './types.ts';

const LOCK_KEY = 'catraca:seed';

export type SeedFn = (db: Tx) => Promise<void>;

/**
 * Executor de seed (ADR 0007): descobre `seed.ts` por módulo, na ordem topológica, e chama
 * `seed(db)` dentro de uma única transação sob `pg_advisory_xact_lock`. Qualquer falha desfaz
 * tudo e a aplicação não abre a porta. Cada `seed` deve usar `ON CONFLICT ... DO NOTHING` e
 * nunca apagar nem sobrescrever linha alheia.
 */
export async function runSeeds(db: Db, modules: LoadedModule[]): Promise<string[]> {
  const ran: string[] = [];
  await db.tx(async (tx) => {
    // A fila na trava é limitada só por lock_timeout (60 s). O statement_timeout da sessão
    // (10 s) também contaria a espera e cortaria a fila antes (57014); e, como os dois prazos
    // usam o relógio de parede, um salto desse relógio (visto no WSL2: +28 s) vence 10 s na hora.
    await tx.query("SET LOCAL lock_timeout = '60s'");
    await tx.query('SET LOCAL statement_timeout = 0');
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [LOCK_KEY]);
    // As instruções das seeds voltam ao limite da sessão.
    await tx.query('SET LOCAL statement_timeout TO DEFAULT');
    for (const { module, dir } of modules) {
      const file = join(dir, 'seed.ts');
      if (!existsSync(file)) continue;
      const imported = (await import(pathToFileURL(file).href)) as { seed?: SeedFn };
      if (typeof imported.seed !== 'function') {
        throw new Error(`${file} deve exportar a função seed(db)`);
      }
      await imported.seed(tx);
      ran.push(module.name);
    }
  });
  return ran;
}
