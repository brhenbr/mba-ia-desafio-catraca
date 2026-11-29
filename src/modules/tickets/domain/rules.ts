// Regras puras de F03: sem banco.
import type { EventState } from '../../events/api.ts';
import type { PurchaseInput } from './types.ts';

const CARD_NUMBER = /^[0-9]{16}$/;

export function isCardNumber(value: unknown): value is string {
  return typeof value === 'string' && CARD_NUMBER.test(value);
}

/** Texto que o Postgres aceita como parâmetro (byte NUL seria erro de banco). */
export function isDbText(value: unknown): value is string {
  return typeof value === 'string' && !value.includes('\u0000');
}

export interface BuyerColumns {
  participantId: string | null;
  buyerEmail: string | null;
}

const filled = (value: unknown, max: number): value is string =>
  isDbText(value) && value.length > 0 && value.length <= max;

/**
 * Canal e comprador (união discriminada). Combinação inválida é erro de programação: lança.
 * A mensagem nunca traz o valor recebido (o e-mail não vai para log).
 */
export function buyerColumns(input: PurchaseInput): BuyerColumns {
  const raw = input as { channel?: unknown; participantId?: unknown; buyerEmail?: unknown };
  if (raw.channel === 'storefront' && filled(raw.participantId, 64) && raw.buyerEmail === undefined) {
    return { participantId: raw.participantId, buyerEmail: null };
  }
  if (raw.channel === 'partner' && filled(raw.buyerEmail, 254) && raw.participantId === undefined) {
    return { participantId: null, buyerEmail: raw.buyerEmail };
  }
  throw new Error('purchase: combinação inválida de canal e comprador');
}

/** Única fórmula de vagas disponíveis (R05). */
export function seatsOf(capacity: number, state: EventState, occupied: number): number {
  return state === 'cancelled' ? 0 : Math.max(0, capacity - occupied);
}

/** SQLSTATE em que o servidor confirmou o aborto: `statement_timeout` e `lock_timeout`. */
const RETRYABLE = new Set(['57014', '55P03']);

/** ADR 0013 item 2: repete a operação inteira **uma** vez; nenhum outro erro é repetido. */
export async function withOneRetry<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (err) {
    if (!RETRYABLE.has((err as { code?: string } | null)?.code ?? '')) throw err;
    return operation();
  }
}
