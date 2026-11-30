import { describe, expect, it } from 'vitest';
import { readCookie } from './domain/cookie.ts';
import { safeNext } from './domain/next.ts';
import { createNonceStore, NONCE_TTL_MS } from './domain/nonces.ts';
import {
  LOGIN_ERROR,
  NONCE_UNKNOWN_ERROR,
  NONCE_USED_ERROR,
  parseUrlEncoded,
  PURCHASE_ERRORS,
  readFields,
  SIGNUP_ERRORS,
} from './forms.ts';
import { formatStart, myTicketsPage, STATUS_LABELS } from './views/pages.ts';

describe('F06: next só aceita caminho local', () => {
  it.each(['/', '/events/evt_abc', '/my-tickets', '/events/x?y=1#z', '/%2F%2Fevil.example'])(
    'aceita %s',
    (path) => expect(safeNext(path)).toBe(path),
  );

  it.each([
    '//evil.example',
    '///evil.example',
    'https://evil.example',
    'evil.example',
    'javascript:alert(1)',
    '/\\evil.example',
    '\\\\evil.example',
    '/a\\b',
    '/\t/evil.example',
    '/\n/evil.example',
    '/a\r\nSet-Cookie: x=1',
    ' /events',
    '/com espaço',
    '/ação',
    `/${'a'.repeat(512)}`,
    '',
    undefined,
    ['/a', '/b'],
  ])('recusa %j', (value) => expect(safeNext(value)).toBeUndefined());
});

describe('F06-A09: armazém de nonces', () => {
  const scope = { participantId: 'usr_1', eventId: 'evt_1' };
  const clocked = (max?: number) => {
    let t = 1_000;
    return { store: createNonceStore({ now: () => t, max }), advance: (ms: number) => (t += ms) };
  };

  it('vale uma única vez e lembra que foi usado', () => {
    const { store } = clocked();
    const nonce = store.issue(scope);
    expect(store.consume(nonce, scope)).toBe('ok');
    expect(store.consume(nonce, scope)).toBe('used');
    expect(store.consume(nonce, scope)).toBe('used');
  });

  it('cada formulário tem um nonce diferente e todos valem', () => {
    const { store } = clocked();
    const first = store.issue(scope);
    const second = store.issue(scope);
    expect(first).not.toBe(second);
    expect(first).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(store.consume(second, scope)).toBe('ok');
    expect(store.consume(first, scope)).toBe('ok');
  });

  it('de outro participante, de outro evento, inventado ou vazio é desconhecido e não gasta o original', () => {
    const { store } = clocked();
    const nonce = store.issue(scope);
    expect(store.consume(nonce, { ...scope, participantId: 'usr_2' })).toBe('unknown');
    expect(store.consume(nonce, { ...scope, eventId: 'evt_2' })).toBe('unknown');
    expect(store.consume('inventado', scope)).toBe('unknown');
    expect(store.consume('', scope)).toBe('unknown');
    expect(store.consume(nonce, scope)).toBe('ok');
    expect(store.consume(nonce, { ...scope, participantId: 'usr_2' })).toBe('unknown');
  });

  it('expira em 10 minutos, pendente ou usado, e a memória é liberada', () => {
    const { store, advance } = clocked();
    const kept = store.issue(scope);
    const spent = store.issue(scope);
    const old = store.issue(scope);
    expect(store.consume(spent, scope)).toBe('ok');
    advance(NONCE_TTL_MS - 1);
    expect(store.consume(kept, scope)).toBe('ok');
    advance(1);
    expect(store.consume(old, scope)).toBe('unknown');
    expect(store.consume(spent, scope)).toBe('unknown');
    advance(NONCE_TTL_MS);
    store.consume('x', scope);
    expect(store.size()).toEqual({ pending: 0, used: 0 });
  });

  it('no teto descarta o mais antigo, sem passar do limite', () => {
    const { store } = clocked(2);
    const [a, b, c] = [store.issue(scope), store.issue(scope), store.issue(scope)] as const;
    expect(store.size().pending).toBe(2);
    expect(store.consume(a, scope)).toBe('unknown');
    expect(store.consume(b, scope)).toBe('ok');
    expect(store.consume(c, scope)).toBe('ok');
  });

  it('uma aplicação nova não conhece os nonces da anterior (reinício)', () => {
    const nonce = createNonceStore().issue(scope);
    expect(createNonceStore().consume(nonce, scope)).toBe('unknown');
  });
});

describe('F06: formulários', () => {
  it('vale o primeiro valor de um campo repetido e o espaço vem de +', () => {
    expect(parseUrlEncoded('a=1&a=2&b=x+y&c=%C3%A9')).toEqual({ a: '1', b: 'x y', c: 'é' });
  });

  it('campos ausentes ou de outro tipo viram "", bytes nulos saem e extras são ignorados', () => {
    const body = { name: 'a\u0000b', email: 7, role: 'organizer' };
    expect(readFields(body, ['name', 'email', 'password'])).toEqual({ name: 'ab', email: '', password: '' });
    expect(readFields(undefined, ['name'])).toEqual({ name: '' });
    expect(readFields('texto', ['length'])).toEqual({ length: '' });
    expect(readFields({}, ['constructor'])).toEqual({ constructor: '' });
  });

  it('textos de form-error são os de contratos §15', () => {
    expect(SIGNUP_ERRORS).toEqual({
      invalid_name: 'Informe o nome',
      invalid_email: 'E-mail inválido',
      invalid_password: 'A senha deve ter de 8 a 128 caracteres',
      email_taken: 'E-mail já cadastrado',
    });
    expect(LOGIN_ERROR).toBe('E-mail ou senha incorretos');
    expect(PURCHASE_ERRORS).toEqual({
      invalid_card: 'Cartão inválido: informe 16 dígitos',
      event_not_available: 'Evento indisponível',
      sold_out: 'Ingressos esgotados',
    });
    expect(NONCE_USED_ERROR).toBe('Compra já enviada; veja Meus ingressos');
    expect(NONCE_UNKNOWN_ERROR).toBe('Recarregue a página');
  });

  it('lê o cookie pedido entre vários', () => {
    expect(readCookie('a=1; sid=abc; b=2', 'sid')).toBe('abc');
    expect(readCookie('xsid=abc', 'sid')).toBeUndefined();
    expect(readCookie('sid=', 'sid')).toBeUndefined();
    expect(readCookie(undefined, 'sid')).toBeUndefined();
  });
});

describe('F06: apresentação', () => {
  it('rótulos de status em português (contratos §6)', () => {
    expect(STATUS_LABELS).toEqual({
      pending: 'pendente',
      confirmed: 'confirmado',
      declined: 'recusado',
      cancelled: 'cancelado',
      refunded: 'estornado',
    });
  });

  it('data no deslocamento do produto', () => {
    expect(formatStart(new Date('2027-01-01T02:30:00Z'), '-03:00')).toBe('31/12/2026 23:30');
  });

  it('o nome do evento sai escapado em Meus ingressos', () => {
    const page = myTicketsPage({ role: 'participant', id: 'usr_1' }, [
      {
        eventName: '<script>alert("x")</script>',
        ticket: {
          id: 'tkt_1',
          code: 'ABCD1234',
          eventId: 'evt_1',
          status: 'pending',
          checkedIn: false,
          paidCents: 100,
          channel: 'storefront',
          participantId: 'usr_1',
          createdAt: new Date(),
        },
      },
    ]);
    expect(page).not.toContain('<script>');
    expect(page).toContain('&lt;script&gt;');
  });
});
