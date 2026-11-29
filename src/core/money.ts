import type { Result } from './types.ts';

const PRICE_RE = /^\d+([.,]\d{1,2})?$/;
const MAX_CENTS = 100_000_000;

/** Lê preço em reais como texto e devolve centavos inteiros, sem ponto flutuante (ADR 0009). */
export function parseReais(text: string): Result<number, 'invalid_price'> {
  const trimmed = text.trim();
  if (!PRICE_RE.test(trimmed)) return { ok: false, error: 'invalid_price' };
  const [whole = '0', fraction = ''] = trimmed.split(/[.,]/);
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_CENTS) {
    return { ok: false, error: 'invalid_price' };
  }
  return { ok: true, value: cents };
}

/** "R$ 350,00" a partir de centavos, só para apresentação. */
export function formatReais(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
    .format(cents / 100)
    .replace(/ /g, ' ');
}
