import type { FastifyInstance } from 'fastify';
import type { RegisterError } from '../accounts/api.ts';
import type { PurchaseError } from '../tickets/api.ts';

const FORM_TYPE = 'application/x-www-form-urlencoded';

/** Corpo de formulário em objeto de textos. Vale o primeiro valor de um campo repetido. */
export function parseUrlEncoded(body: string): Record<string, string> {
  const params = new URLSearchParams(body);
  return Object.fromEntries([...new Set(params.keys())].map((key) => [key, params.get(key) ?? '']));
}

/** Leitor de formulário no escopo, sem afetar os demais módulos. */
export function installFormParser(scope: FastifyInstance): void {
  scope.removeContentTypeParser(FORM_TYPE);
  scope.addContentTypeParser(FORM_TYPE, { parseAs: 'string' }, (_req, body, done) => {
    done(null, parseUrlEncoded(body as string));
  });
}

/**
 * Os campos pedidos, sempre como texto (ausente ou de outro tipo vira ""), sem bytes nulos,
 * que o banco não aceita.
 */
export function readFields<K extends string>(body: unknown, names: readonly K[]): Record<K, string> {
  const source = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const entries = names.map((name) => {
    const value = Object.hasOwn(source, name) ? source[name] : '';
    return [name, typeof value === 'string' ? value.replaceAll('\u0000', '') : ''];
  });
  return Object.fromEntries(entries) as Record<K, string>;
}

/* Textos estáveis de `form-error` (contratos §15) que F06 apresenta. */

export const SIGNUP_ERRORS: Record<RegisterError, string> = {
  invalid_name: 'Informe o nome',
  invalid_email: 'E-mail inválido',
  invalid_password: 'A senha deve ter de 8 a 128 caracteres',
  email_taken: 'E-mail já cadastrado',
};

export const LOGIN_ERROR = 'E-mail ou senha incorretos';

export const PURCHASE_ERRORS: Record<PurchaseError, string> = {
  invalid_card: 'Cartão inválido: informe 16 dígitos',
  event_not_available: 'Evento indisponível',
  sold_out: 'Ingressos esgotados',
};

export const NONCE_USED_ERROR = 'Compra já enviada; veja Meus ingressos';
export const NONCE_UNKNOWN_ERROR = 'Recarregue a página';
