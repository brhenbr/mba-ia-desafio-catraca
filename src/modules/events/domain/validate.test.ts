import { describe, expect, it } from 'vitest';
import { validateEventFields, type EventFields } from './validate.ts';

const NOW = new Date('2026-12-01T12:00:00.000Z');
const FUTURE = new Date('2027-01-10T23:00:00.000Z');

const base = (over: Partial<EventFields> = {}): EventFields => ({
  name: 'Show no bar',
  venue: 'Bar do Zé',
  startsAt: FUTURE,
  capacity: 50,
  price: { text: '100,00' },
  ...over,
});

const err = (over: Partial<EventFields>) => {
  const r = validateEventFields(base(over), NOW);
  return r.ok ? 'ok' : r.error;
};

describe('F02-A01: entrada válida', () => {
  it('guarda o preço em centavos inteiros e apara o texto', () => {
    const r = validateEventFields(base({ name: '  Show  ', venue: ' Bar ', price: { text: '100.5' } }), NOW);
    expect(r).toEqual({
      ok: true,
      value: { name: 'Show', venue: 'Bar', startsAt: FUTURE, capacity: 50, priceCents: 10050 },
    });
  });

  it('aceita R$ 0,01 e os limites superiores do banco', () => {
    expect(validateEventFields(base({ price: { text: '0,01' } }), NOW)).toMatchObject({
      ok: true,
      value: { priceCents: 1 },
    });
    expect(err({ capacity: 100000, price: { text: '1000000.00' } })).toBe('ok');
    expect(err({ name: 'a'.repeat(200), venue: 'b'.repeat(200) })).toBe('ok');
  });
});

describe('F02-A02: entradas rejeitadas', () => {
  it.each([
    ['nome vazio', { name: '' }, 'invalid_name'],
    ['nome só de espaços', { name: '   ' }, 'invalid_name'],
    ['nome não texto', { name: 42 }, 'invalid_name'],
    ['nome com 201 caracteres', { name: 'a'.repeat(201) }, 'invalid_name'],
    ['local vazio', { venue: '' }, 'invalid_venue'],
    ['local ausente', { venue: undefined }, 'invalid_venue'],
    ['lotação 0', { capacity: 0 }, 'invalid_capacity'],
    ['lotação fracionária', { capacity: 2.5 }, 'invalid_capacity'],
    ['lotação negativa', { capacity: -1 }, 'invalid_capacity'],
    ['lotação como texto', { capacity: '5' }, 'invalid_capacity'],
    ['lotação acima do limite', { capacity: 100001 }, 'invalid_capacity'],
    ['lotação NaN', { capacity: Number.NaN }, 'invalid_capacity'],
    ['preço 0', { price: { text: '0' } }, 'invalid_price'],
    ['preço 0,00', { price: { text: '0,00' } }, 'invalid_price'],
    ['preço negativo', { price: { text: '-10' } }, 'invalid_price'],
    ['preço com 3 casas', { price: { text: '10.001' } }, 'invalid_price'],
    ['preço vazio', { price: { text: '' } }, 'invalid_price'],
    ['preço não texto', { price: { text: 10 } }, 'invalid_price'],
    ['preço acima do limite', { price: { text: '1000000,01' } }, 'invalid_price'],
  ] as [string, Partial<EventFields>, string][])('%s', (_label, over, error) => {
    expect(err(over)).toBe(error);
  });
});

describe('F02-A03: a data precisa ser futura', () => {
  it('rejeita ontem, o instante atual e data inválida; aceita 1 ms depois', () => {
    expect(err({ startsAt: new Date('2026-11-30T12:00:00.000Z') })).toBe('invalid_start');
    expect(err({ startsAt: new Date(NOW) })).toBe('invalid_start');
    expect(err({ startsAt: new Date(Number.NaN) })).toBe('invalid_start');
    expect(err({ startsAt: '2027-01-01' })).toBe('invalid_start');
    expect(err({ startsAt: undefined })).toBe('invalid_start');
    expect(err({ startsAt: new Date(NOW.getTime() + 1) })).toBe('ok');
  });
});

describe('precedência: nome, local, data, lotação, preço', () => {
  it('devolve o primeiro erro da ordem quando há vários', () => {
    const all = { name: '', venue: '', startsAt: new Date(0), capacity: 0, price: { text: '0' } };
    expect(err(all)).toBe('invalid_name');
    expect(err({ ...all, name: 'x' })).toBe('invalid_venue');
    expect(err({ ...all, name: 'x', venue: 'y' })).toBe('invalid_start');
    expect(err({ ...all, name: 'x', venue: 'y', startsAt: FUTURE })).toBe('invalid_capacity');
    expect(err({ ...all, name: 'x', venue: 'y', startsAt: FUTURE, capacity: 1 })).toBe(
      'invalid_price',
    );
  });

  it('com centavos já guardados não relê o preço', () => {
    const r = validateEventFields(base({ price: { cents: 15000 } }), NOW);
    expect(r).toMatchObject({ ok: true, value: { priceCents: 15000 } });
  });
});
