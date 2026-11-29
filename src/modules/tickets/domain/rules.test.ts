import { describe, expect, it, vi } from 'vitest';
import { buyerColumns, isCardNumber, isDbText, seatsOf, withOneRetry } from './rules.ts';
import type { PurchaseInput } from './types.ts';

const pgError = (code: string) => Object.assign(new Error(`erro ${code}`), { code });

describe('F03-A11 validação única do cartão', () => {
  it('aceita exatamente 16 dígitos', () => {
    expect(isCardNumber('4000000000000001')).toBe(true);
  });

  it.each([
    '400000000000001',
    '40000000000000011',
    '400000000000000a',
    '4000 0000 0000 0001',
    '4000000000000001\n',
    ' 4000000000000001',
    '４０００００００００００００００',
    '',
    4000000000000001,
    undefined,
    null,
    ['4000000000000001'],
  ])('rejeita %j', (value) => {
    expect(isCardNumber(value)).toBe(false);
  });
});

describe('F03 canal e comprador', () => {
  const base = { eventId: 'evt_x', cardNumber: '4000000000000001' };

  it('vitrine grava a conta; parceiro grava só o e-mail', () => {
    expect(buyerColumns({ ...base, channel: 'storefront', participantId: 'usr_1' })).toEqual({
      participantId: 'usr_1',
      buyerEmail: null,
    });
    expect(buyerColumns({ ...base, channel: 'partner', buyerEmail: 'a@x.com' })).toEqual({
      participantId: null,
      buyerEmail: 'a@x.com',
    });
  });

  it.each([
    { channel: 'storefront' },
    { channel: 'storefront', participantId: '' },
    { channel: 'storefront', participantId: 'usr_1', buyerEmail: 'a@x.com' },
    { channel: 'partner' },
    { channel: 'partner', participantId: 'usr_1' },
    { channel: 'partner', buyerEmail: 'a@x.com', participantId: 'usr_1' },
    { channel: 'partner', buyerEmail: `${'a'.repeat(250)}@x.com` },
    { channel: 'partner', buyerEmail: 'a\u0000@x.com' },
    { channel: 'box_office', buyerEmail: 'a@x.com' },
  ])('combinação inválida %j é erro de programação, sem ecoar o valor', (buyer) => {
    expect(() => buyerColumns({ ...base, ...buyer } as unknown as PurchaseInput)).toThrow(
      'purchase: combinação inválida de canal e comprador',
    );
  });

  it('byte NUL não é texto de banco', () => {
    expect(isDbText('evt_\u0000')).toBe(false);
    expect(isDbText('evt_a')).toBe(true);
  });
});

describe('R05 fórmula de vagas', () => {
  it.each([
    [5, 'published', 0, 5],
    [5, 'published', 5, 0],
    [5, 'draft', 2, 3],
    [2, 'published', 3, 0],
    [5, 'cancelled', 0, 0],
  ] as const)('lotação %i, %s, %i ocupadas: %i disponíveis', (capacity, state, occupied, available) => {
    expect(seatsOf(capacity, state, occupied)).toBe(available);
  });
});

describe('ADR 0013 nova tentativa da compra', () => {
  it.each(['57014', '55P03'])('%s é repetido uma vez e o segundo resultado vale', async (code) => {
    const operation = vi.fn().mockRejectedValueOnce(pgError(code)).mockResolvedValue('ok');
    await expect(withOneRetry(operation)).resolves.toBe('ok');
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('a segunda falha propaga, sem terceira tentativa', async () => {
    const operation = vi.fn().mockRejectedValue(pgError('55P03'));
    await expect(withOneRetry(operation)).rejects.toMatchObject({ code: '55P03' });
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it.each(['40P01', '40001', '08006', '23505', undefined])('%s não é repetido', async (code) => {
    const operation = vi.fn().mockRejectedValue(pgError(code as string));
    await expect(withOneRetry(operation)).rejects.toBeInstanceOf(Error);
    expect(operation).toHaveBeenCalledTimes(1);
  });
});
