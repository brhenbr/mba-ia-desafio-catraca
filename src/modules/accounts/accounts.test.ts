import { describe, expect, it } from 'vitest';
import {
  clearedSessionCookie,
  isSameOrigin,
  readCookie,
  sessionCookie,
} from './domain/cookies.ts';
import { hashPassword, verifyPassword } from './domain/password.ts';
import { validateEmail, validateName, validatePassword } from './domain/validation.ts';

describe('F01 validação de entrada (F01-A02)', () => {
  it('nome: apara, recusa vazio e longo demais', () => {
    expect(validateName('  Ana Souza ')).toBe('Ana Souza');
    expect(validateName('')).toBeNull();
    expect(validateName('   ')).toBeNull();
    expect(validateName('x'.repeat(121))).toBeNull();
    expect(validateName('x'.repeat(120))).toBe('x'.repeat(120));
    expect(validateName(undefined)).toBeNull();
    expect(validateName(42)).toBeNull();
  });

  it('e-mail: apara as pontas e recusa mal formado', () => {
    expect(validateEmail('  Ana@Example.com ')).toBe('Ana@Example.com');
    for (const bad of ['', '   ', 'sem-arroba', 'a@', '@b.com', 'a@b', 'a b@c.com', 'a@@b.com', 'a@b..com', 'a@.com', 'a@b.']) {
      expect(validateEmail(bad), bad).toBeNull();
    }
    expect(validateEmail(`${'a'.repeat(250)}@b.com`)).toBeNull();
    expect(validateEmail(null)).toBeNull();
  });

  it('senha: de 8 a 128 caracteres, sem aparar', () => {
    expect(validatePassword('1234567')).toBeNull();
    expect(validatePassword('12345678')).toBe('12345678');
    expect(validatePassword('  espaços  ')).toBe('  espaços  ');
    expect(validatePassword('x'.repeat(129))).toBeNull();
    expect(validatePassword('')).toBeNull();
    expect(validatePassword(undefined)).toBeNull();
  });
});

describe('F01 senha (F01-A03)', () => {
  it('hash com prefixo do algoritmo, sal por conta e sem o texto puro', async () => {
    const a = await hashPassword('segredo-123');
    const b = await hashPassword('segredo-123');
    expect(a.startsWith('scrypt$')).toBe(true);
    expect(a).not.toContain('segredo-123');
    expect(a).not.toBe(b);
  });

  it('confere a senha certa e recusa a errada e hash malformado', async () => {
    const hash = await hashPassword('segredo-123');
    expect(await verifyPassword('segredo-123', hash)).toBe(true);
    expect(await verifyPassword('segredo-124', hash)).toBe(false);
    expect(await verifyPassword('segredo-123', '')).toBe(false);
    expect(await verifyPassword('segredo-123', 'scrypt$x$y')).toBe(false);
    expect(await verifyPassword('segredo-123', 'bcrypt$16384$8$1$aaaa$bbbb')).toBe(false);
  });
});

describe('F01 cookie e Origin (ADR 0006)', () => {
  it('lê o cookie sid entre outros', () => {
    expect(readCookie('a=1; sid=tok; b=2', 'sid')).toBe('tok');
    expect(readCookie('xsid=1', 'sid')).toBeUndefined();
    expect(readCookie('sid=', 'sid')).toBeUndefined();
    expect(readCookie(undefined, 'sid')).toBeUndefined();
  });

  it('cookie da sessão é HttpOnly, SameSite=Lax e Path=/', () => {
    const set = sessionCookie('tok');
    expect(set).toMatch(/^sid=tok;/);
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/SameSite=Lax/);
    expect(set).toMatch(/Path=\//);
    expect(set).toMatch(/Max-Age=604800/);
    expect(clearedSessionCookie()).toMatch(/^sid=; Max-Age=0/);
  });

  it('Origin (ou Referer) deve ter o host do produto', () => {
    const host = 'localhost:18080';
    expect(isSameOrigin({ host, origin: 'http://localhost:18080' })).toBe(true);
    expect(isSameOrigin({ host, referer: 'http://localhost:18080/signup' })).toBe(true);
    expect(isSameOrigin({ host, origin: 'http://evil.test' })).toBe(false);
    expect(isSameOrigin({ host, origin: 'null' })).toBe(false);
    expect(isSameOrigin({ host })).toBe(false);
    expect(isSameOrigin({ origin: 'http://localhost:18080' })).toBe(false);
    // Origin presente e alheio não é salvo por um Referer legítimo.
    expect(isSameOrigin({ host, origin: 'http://evil.test', referer: 'http://localhost:18080/' })).toBe(false);
  });
});
