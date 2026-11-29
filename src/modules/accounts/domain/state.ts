import type { Clock, Db } from '../../../core/types.ts';

/** Dependências do módulo, entregues por `register(ctx)`; `api.ts` as usa sem receber `ctx`. */
export interface AccountsDeps {
  db: Db;
  clock: Clock;
}

let current: AccountsDeps | undefined;

export function setDeps(deps: AccountsDeps): void {
  current = deps;
}

export function getDeps(): AccountsDeps {
  if (!current) throw new Error('módulo accounts não registrado (register(ctx) ainda não rodou)');
  return current;
}
