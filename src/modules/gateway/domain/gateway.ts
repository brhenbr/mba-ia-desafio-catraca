import { publicId } from '../../../core/codes.ts';
import type { Queryable, Result, Tx } from '../../../core/types.ts';
import { outcomeFor, pickDelayMs, type Outcome } from './delays.ts';

export interface GatewayDeps {
  /** `config.gatewayDelaysMs`: vazio fora do perfil de teste. */
  delaysMs: Readonly<Record<string, number>>;
  /** Pool usado por `resultsFor` quando o chamador não passa transação. */
  db?: Queryable;
}

export interface AuthorizationInfo {
  outcome: Outcome;
  dueAt: Date;
  createdAt: Date;
}

export interface Gateway {
  authorize(tx: Tx, cardNumber: string): Promise<Result<{ authorizationId: string }, 'invalid_card'>>;
  resultsFor(authorizationIds: string[], tx?: Tx): Promise<Map<string, Outcome>>;
  /** Carimbos para a superfície de teste; não faz parte da API entre módulos. */
  find(authorizationId: string): Promise<AuthorizationInfo | undefined>;
}

const CARD_NUMBER = /^[0-9]{16}$/;

export function createGateway(deps: GatewayDeps): Gateway {
  const pool = (): Queryable => {
    if (!deps.db) throw new Error('gateway sem banco: passe a transação ou registre o módulo');
    return deps.db;
  };

  return {
    async authorize(tx, cardNumber) {
      // Rede de segurança: a validação de negócio do cartão é de quem chama.
      if (typeof cardNumber !== 'string' || !CARD_NUMBER.test(cardNumber)) {
        return { ok: false, error: 'invalid_card' };
      }
      // Daqui em diante só o final sai deste escopo; o número não vai a banco, log ou retorno.
      const last4 = cardNumber.slice(-4);
      const authorizationId = publicId('gwa');
      // clock_timestamp() e não now(): now() é o início da transação do chamador, que pode ter
      // esperado uma trava, o que encurtaria o atraso (ADR 0004).
      await tx.query(
        `INSERT INTO gateway_authorizations (id, outcome, last4, due_at)
         VALUES ($1, $2, $3, clock_timestamp() + $4::int * interval '1 millisecond')`,
        [authorizationId, outcomeFor(last4), last4, pickDelayMs(last4, deps.delaysMs)],
      );
      return { ok: true, value: { authorizationId } };
    },

    async resultsFor(authorizationIds, tx) {
      if (authorizationIds.length === 0) return new Map();
      const { rows } = await (tx ?? pool()).query<{ id: string; outcome: Outcome }>(
        `SELECT id, outcome FROM gateway_authorizations
          WHERE id = ANY($1::text[]) AND due_at <= clock_timestamp()`,
        [authorizationIds],
      );
      return new Map(rows.map((r) => [r.id, r.outcome]));
    },

    async find(authorizationId) {
      const { rows } = await pool().query<{ outcome: Outcome; due_at: Date; created_at: Date }>(
        'SELECT outcome, due_at, created_at FROM gateway_authorizations WHERE id = $1',
        [authorizationId],
      );
      const row = rows[0];
      return row && { outcome: row.outcome, dueAt: row.due_at, createdAt: row.created_at };
    },
  };
}
