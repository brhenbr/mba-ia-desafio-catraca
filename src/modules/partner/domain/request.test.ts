import { describe, expect, it } from 'vitest';
import { parsePurchaseBody } from './request.ts';

const valid = { buyerEmail: 'ana@example.com', cardNumber: '4000000000000001' };

describe('corpo da compra de parceiro (F07-A06)', () => {
  it('aceita o corpo do contrato e descarta campos a mais', () => {
    expect(parsePurchaseBody(valid)).toEqual(valid);
    expect(
      parsePurchaseBody({ ...valid, channel: 'storefront', participantId: 'usr_x', paidCents: 1 }),
    ).toEqual(valid);
  });

  it('só confere presença e tipo do cartão: os 16 dígitos são regra de F03', () => {
    for (const cardNumber of ['', '123', 'abcd']) {
      expect(parsePurchaseBody({ ...valid, cardNumber })).toEqual({ ...valid, cardNumber });
    }
  });

  it.each([
    ['ausente', undefined],
    ['nulo', null],
    ['texto', 'x'],
    ['número', 1],
    ['lista', [valid]],
    ['sem e-mail', { cardNumber: valid.cardNumber }],
    ['sem cartão', { buyerEmail: valid.buyerEmail }],
    ['cartão numérico', { ...valid, cardNumber: 4000000000000001 }],
    ['cartão nulo', { ...valid, cardNumber: null }],
    ['e-mail numérico', { ...valid, buyerEmail: 7 }],
  ])('recusa corpo %s', (_label, body) => {
    expect(parsePurchaseBody(body)).toBeNull();
  });

  it.each([
    '',
    'ana',
    'ana@',
    '@example.com',
    'ana@example',
    'ana@@example.com',
    'ana@.com',
    'ana@example.',
    'ana @example.com',
    ' ana@example.com',
    'ana@example.com ',
    'ana@example.com\n',
    'an\u0000a@example.com',
    'an\u0007a@example.com',
    `${'a'.repeat(243)}@example.com`,
  ])('recusa o e-mail %j', (buyerEmail) => {
    expect(parsePurchaseBody({ ...valid, buyerEmail })).toBeNull();
  });

  it('aceita o e-mail no limite de 254 caracteres', () => {
    const buyerEmail = `${'a'.repeat(242)}@example.com`;
    expect(buyerEmail).toHaveLength(254);
    expect(parsePurchaseBody({ ...valid, buyerEmail })?.buyerEmail).toBe(buyerEmail);
  });
});
