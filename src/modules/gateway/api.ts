// Única superfície do gateway importável por outros módulos (contratos §3).
import type { Result, Tx } from '../../core/types.ts';
import type { Outcome } from './domain/delays.ts';
import { currentGateway } from './domain/runtime.ts';

export type { Outcome };

/** Registra a autorização na transação do chamador; o resultado só aparece depois do atraso. */
export function authorize(
  tx: Tx,
  cardNumber: string,
): Promise<Result<{ authorizationId: string }, 'invalid_card'>> {
  return currentGateway().authorize(tx, cardNumber);
}

/** Só as autorizações cujo atraso já passou; id pendente ou desconhecido não entra no mapa. */
export function resultsFor(authorizationIds: string[], tx?: Tx): Promise<Map<string, Outcome>> {
  return currentGateway().resultsFor(authorizationIds, tx);
}
