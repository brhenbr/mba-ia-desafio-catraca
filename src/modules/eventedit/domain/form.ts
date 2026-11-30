/**
 * Formulário de edição: só conversão de tipos, nenhuma regra (contratos §10 e §13). Quem decide
 * se a edição vale é `events.updateEvent` (R01, R03, R11 e R13).
 */
import { parseLocalDateTime, toApiIso } from '../../../core/time.ts';
import type { EventInput, EventView } from '../../events/api.ts';

/** Campos de contratos §13; `location` é o `venue` do domínio. */
export const FIELDS = ['name', 'location', 'startsAt', 'capacity', 'price'] as const;

export type FieldName = (typeof FIELDS)[number];
export type FormValues = Record<FieldName, string>;
export type SubmittedValues = Partial<FormValues>;

/**
 * Só os campos enviados: omitido mantém o valor; enviado vazio é validado por F02. Um valor que
 * não é texto (corpo que não veio de formulário) conta como vazio, nunca como omitido. Qualquer
 * outro campo é ignorado. Bytes nulos saem: o banco não os aceita em texto.
 */
export function readEditForm(body: unknown): SubmittedValues {
  const submitted: SubmittedValues = {};
  if (typeof body !== 'object' || body === null) return submitted;
  for (const field of FIELDS) {
    if (!Object.hasOwn(body, field)) continue;
    const value = (body as Record<string, unknown>)[field];
    submitted[field] = typeof value === 'string' ? value.replaceAll('\u0000', '') : '';
  }
  return submitted;
}

/**
 * Texto que não é número inteiro vira `NaN` e data mal formada vira data inválida, para F02
 * devolver o erro na precedência dele.
 */
export function toPatch(submitted: SubmittedValues, utcOffset: string): Partial<EventInput> {
  const { name, location, startsAt, capacity, price } = submitted;
  const patch: Partial<EventInput> = {};
  if (name !== undefined) patch.name = name;
  if (location !== undefined) patch.venue = location;
  if (startsAt !== undefined) {
    patch.startsAt = parseLocalDateTime(startsAt, utcOffset) ?? new Date(Number.NaN);
  }
  if (capacity !== undefined) {
    const digits = capacity.trim();
    patch.capacity = /^\d+$/.test(digits) ? Number(digits) : Number.NaN;
  }
  if (price !== undefined) patch.price = price;
  return patch;
}

/** "100,00", sem separador de milhar: o formato que o próprio formulário aceita de volta. */
export function priceInput(cents: number): string {
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
}

/** Valores atuais no formato dos campos (contratos §13). */
export function currentValues(event: EventView, utcOffset: string): FormValues {
  return {
    name: event.name,
    location: event.venue,
    startsAt: toApiIso(event.startsAt, utcOffset).slice(0, 16),
    capacity: String(event.capacity),
    price: priceInput(event.priceCents),
  };
}
