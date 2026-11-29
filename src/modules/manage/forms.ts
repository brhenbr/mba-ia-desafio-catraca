import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parseLocalDateTime } from '../../core/time.ts';
import type { EventInput, EventValidationError } from '../events/api.ts';

const FORM_TYPE = 'application/x-www-form-urlencoded';

/**
 * Corpo de formulário em objeto de textos. Vale o primeiro valor de um campo repetido.
 * Bytes nulos são removidos: o banco não os aceita em texto.
 */
export function parseUrlEncoded(body: string): Record<string, string> {
  const fields = new Map<string, string>();
  for (const [key, value] of new URLSearchParams(body)) {
    if (!fields.has(key)) fields.set(key, value.replaceAll('\u0000', ''));
  }
  return Object.fromEntries(fields);
}

/** Leitor de formulário no escopo (e nos filhos), sem afetar os demais módulos. */
export function installFormParser(scope: FastifyInstance): void {
  scope.removeContentTypeParser(FORM_TYPE);
  scope.addContentTypeParser(FORM_TYPE, { parseAs: 'string' }, (_req, body, done) => {
    done(null, parseUrlEncoded(body as string));
  });
}

const text = z.string().catch('');
const eventForm = z.object({
  name: text,
  location: text,
  startsAt: text,
  capacity: text,
  price: text,
});

export type EventFormValues = z.infer<typeof eventForm>;

export const EMPTY_EVENT_FORM: EventFormValues = {
  name: '',
  location: '',
  startsAt: '',
  capacity: '',
  price: '',
};

export function readEventForm(body: unknown): EventFormValues {
  return eventForm.parse(typeof body === 'object' && body !== null ? body : {});
}

/**
 * Só converte tipos; as regras são de F02. Texto que não é número inteiro vira `NaN` e data mal
 * formada vira data inválida, para F02 devolver o erro na precedência dele.
 */
export function toEventInput(values: EventFormValues, utcOffset: string): EventInput {
  const capacity = values.capacity.trim();
  return {
    name: values.name,
    venue: values.location,
    startsAt: parseLocalDateTime(values.startsAt, utcOffset) ?? new Date(Number.NaN),
    capacity: /^\d+$/.test(capacity) ? Number(capacity) : Number.NaN,
    price: values.price,
  };
}

/** Textos estáveis de `form-error` (contratos §15) para os erros que F05 apresenta. */
export const FORM_ERRORS: Record<EventValidationError | 'invalid_state', string> = {
  invalid_name: 'Informe o nome',
  invalid_venue: 'Informe o local',
  invalid_start: 'A data deve ser futura',
  invalid_capacity: 'Lotação deve ser um inteiro de 1 ou mais',
  invalid_price: 'Preço inválido (até 2 casas, maior que zero)',
  invalid_state: 'Ação não permitida neste estado',
};
