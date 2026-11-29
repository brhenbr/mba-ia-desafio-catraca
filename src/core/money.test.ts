import { describe, expect, it } from 'vitest';
import { formatReais, parseReais } from './money.ts';

describe('parseReais', () => {
  it.each([
    ['350', 35000],
    ['350,00', 35000],
    ['350.5', 35050],
    ['0,01', 1],
    ['19,99', 1999],
    [' 12,30 ', 1230],
  ])('aceita %s', (text, cents) => {
    expect(parseReais(text)).toEqual({ ok: true, value: cents });
  });

  it.each(['', '0', '0,00', '-5', '10,999', 'abc', '1e3', '1,', ',5', '10 00', '9999999999'])(
    'rejeita %s',
    (text) => {
      expect(parseReais(text)).toEqual({ ok: false, error: 'invalid_price' });
    },
  );

  it('não perde centavo com ponto flutuante (19,90 e 0,29)', () => {
    expect(parseReais('19,90')).toEqual({ ok: true, value: 1990 });
    expect(parseReais('0,29')).toEqual({ ok: true, value: 29 });
  });
});

describe('formatReais', () => {
  it('formata em pt-BR a partir de centavos', () => {
    expect(formatReais(35000)).toBe('R$ 350,00');
    expect(formatReais(5)).toBe('R$ 0,05');
    expect(formatReais(123456)).toBe('R$ 1.234,56');
  });
});
