import type { Db } from '../../../core/types.ts';

let active: { db: Db } | undefined;

/** Liga a API do módulo ao pool do app; chamado por `register`. */
export function configureDashboard(deps: { db: Db }): void {
  active = deps;
}

export function dashboardRuntime(): { db: Db } {
  if (!active) throw new Error('módulo dashboard não registrado (declare dependsOn e suba o app)');
  return active;
}
