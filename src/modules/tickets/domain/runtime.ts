import type { PurchaseDeps } from './purchase.ts';

let active: PurchaseDeps | undefined;

/** Liga a API do módulo ao pool e ao gerador de códigos do app; chamado por `register`. */
export function configureTickets(deps: PurchaseDeps): void {
  active = deps;
}

export function ticketsRuntime(): PurchaseDeps {
  if (!active) throw new Error('módulo tickets não registrado (declare dependsOn e suba o app)');
  return active;
}
