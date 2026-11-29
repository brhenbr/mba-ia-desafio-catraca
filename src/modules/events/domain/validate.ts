import { parseReais } from '../../../core/money.ts';
import type { Result } from '../../../core/types.ts';
import type { EventValidationError } from './types.ts';

export const MAX_TEXT = 200;
export const MAX_CAPACITY = 100_000;

/** Campos a validar (R01). Valores `unknown`: a borda pode mandar qualquer tipo. */
export interface EventFields {
  name: unknown;
  venue: unknown;
  startsAt: unknown;
  capacity: unknown;
  /** Preço novo em texto (reais) ou os centavos já guardados (edição que não mexe no preço). */
  price: { text: unknown } | { cents: number };
}

export interface ValidEventFields {
  name: string;
  venue: string;
  startsAt: Date;
  capacity: number;
  priceCents: number;
}

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text.length >= 1 && text.length <= MAX_TEXT ? text : null;
}

/**
 * Regras de R01 sobre o estado final, na ordem: nome, local, data, lotação, preço.
 * A data precisa ser estritamente posterior a `now` (F02-A03).
 */
export function validateEventFields(
  fields: EventFields,
  now: Date,
): Result<ValidEventFields, EventValidationError> {
  const name = cleanText(fields.name);
  if (name === null) return { ok: false, error: 'invalid_name' };
  const venue = cleanText(fields.venue);
  if (venue === null) return { ok: false, error: 'invalid_venue' };

  const startsAt = fields.startsAt;
  if (
    !(startsAt instanceof Date) ||
    Number.isNaN(startsAt.getTime()) ||
    startsAt.getTime() <= now.getTime()
  ) {
    return { ok: false, error: 'invalid_start' };
  }

  const capacity = fields.capacity;
  if (
    typeof capacity !== 'number' ||
    !Number.isInteger(capacity) ||
    capacity < 1 ||
    capacity > MAX_CAPACITY
  ) {
    return { ok: false, error: 'invalid_capacity' };
  }

  let priceCents: number;
  if ('cents' in fields.price) {
    priceCents = fields.price.cents;
  } else {
    if (typeof fields.price.text !== 'string') return { ok: false, error: 'invalid_price' };
    const parsed = parseReais(fields.price.text);
    if (!parsed.ok) return { ok: false, error: 'invalid_price' };
    priceCents = parsed.value;
  }
  return { ok: true, value: { name, venue, startsAt, capacity, priceCents } };
}
