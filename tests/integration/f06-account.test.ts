/** Telas de cadastro, login e logout sobre F01, `next` e Origin. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readDemoCredentials } from '../../src/core/config.ts';
import { buildTicketsApp, card, newEvent, type TicketsApp } from '../support/f03-tickets.ts';
import { hasTestId, ORIGIN, testIds, type Person } from '../support/f05-manage.ts';
import {
  cookieFrom,
  formErrors,
  newAccount,
  openForm,
  PASSWORD,
  signInOrganizer,
  signUp,
  submit,
  ticketRows,
  visit,
} from '../support/f06-storefront.ts';

let app: TicketsApp;
beforeAll(async () => {
  app = await buildTicketsApp();
});
afterAll(async () => {
  await app.close();
});

const as = (cookie: string): Person => ({ id: '', cookie });
const users = async () => Number((await app.db.query<{ n: number }>('SELECT count(*) AS n FROM users')).rows[0]?.n);
const roleOf = async (email: string) =>
  (await app.db.query<{ role: string }>('SELECT role FROM users WHERE email = $1', [email])).rows[0]?.role;
const isLoggedIn = async (cookie: string) => (await visit(app, '/my-tickets', as(cookie))).statusCode === 200;

describe('Cadastro', () => {
  it('os formulários existem com os campos do contrato', async () => {
    const signup = (await visit(app, '/signup')).payload;
    for (const name of ['name', 'email', 'password']) expect(signup).toContain(`name="${name}"`);
    expect(signup).toContain('method="post" action="/signup"');
    const login = (await visit(app, '/login')).payload;
    for (const name of ['email', 'password']) expect(login).toContain(`name="${name}"`);
    expect(login).toContain('method="post" action="/login"');
    expect(signup + login).not.toContain('name="next"');
  });

  it('cria participante, abre a sessão e ignora o papel enviado (R13)', async () => {
    const account = newAccount();
    const res = await submit(app, '/signup', undefined, { ...account, role: 'organizer' });
    expect(res.statusCode).toBe(303);
    expect(res.headers.location).toBe('/');
    expect(res.headers['set-cookie']).toMatch(/^sid=[^;]+;.*HttpOnly; SameSite=Lax$/);
    expect(await roleOf(account.email)).toBe('participant');
    const mine = await visit(app, '/my-tickets', as(cookieFrom(res)));
    expect(mine.statusCode).toBe(200);
    expect(mine.payload).toContain('Você ainda não tem ingressos.');
    expect(mine.payload).toContain('action="/logout"');
  });

  it('422 com o texto da §15, nada criado, nome e e-mail de volta e senha nunca', async () => {
    const existing = await signUp(app);
    const cases: Array<[Record<string, string>, string]> = [
      [{ name: '   ' }, 'Informe o nome'],
      [{ email: 'sem-arroba' }, 'E-mail inválido'],
      [{ email: '' }, 'E-mail inválido'],
      [{ password: 'curta-7' }, 'A senha deve ter de 8 a 128 caracteres'],
      [{ password: 'x'.repeat(129) }, 'A senha deve ter de 8 a 128 caracteres'],
      [{ email: `  ${existing.email.toUpperCase()} ` }, 'E-mail já cadastrado'],
    ];
    const before = await users();
    for (const [over, message] of cases) {
      const account = newAccount({ name: 'Nome-Devolvido', ...over });
      const res = await submit(app, '/signup', undefined, account);
      expect(res.statusCode, message).toBe(422);
      expect(formErrors(res.payload)).toEqual([message]);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(res.payload).toContain(`name="name" autocomplete="name" value="${account.name}"`);
      expect(res.payload).toContain(`value="${account.email}"`);
      expect(res.payload).not.toContain(account.password);
    }
    const empty = await submit(app, '/signup');
    expect(empty.statusCode).toBe(422);
    expect(formErrors(empty.payload)).toEqual(['Informe o nome']);
    expect(await users()).toBe(before);
  });

  it('dois cadastros simultâneos do mesmo e-mail: uma conta e um 422', async () => {
    const account = newAccount();
    const both = await Promise.all([1, 2].map(() => submit(app, '/signup', undefined, account)));
    expect(both.map((r) => r.statusCode).sort()).toEqual([303, 422]);
  });

  it('bytes nulos e valores hostis não viram erro 500 nem HTML ativo', async () => {
    const res = await submit(app, '/signup', undefined, {
      name: '"><script>x</script>\u0000',
      email: 'a\u0000b',
      password: 'p',
    });
    expect(res.statusCode).toBe(422);
    expect(res.payload).not.toContain('<script>');
    expect((await submit(app, '/login', undefined, { email: 'a\u0000@x.com', password: PASSWORD })).statusCode).toBe(422);
  });
});

describe('Login e logout', () => {
  it('participante vai para a vitrine e organizador para a gestão', async () => {
    const { participant, organizers } = readDemoCredentials();
    for (const [who, home] of [[participant, '/'], [organizers[0], '/manage'], [organizers[1], '/manage']] as const) {
      const res = await submit(app, '/login', undefined, { email: who?.email ?? '', password: who?.password ?? '' });
      expect(res.statusCode).toBe(303);
      expect(res.headers.location).toBe(home);
      expect((await visit(app, home, as(cookieFrom(res)))).statusCode).toBe(200);
    }
  });

  it('senha errada e e-mail desconhecido dão a mesma mensagem, sem sessão', async () => {
    const person = await signUp(app);
    for (const fields of [
      { email: person.email, password: 'senha-errada-1' },
      { email: 'ninguem@example.com', password: PASSWORD },
      { email: '', password: '' },
    ]) {
      const res = await submit(app, '/login', undefined, fields);
      expect(res.statusCode).toBe(422);
      expect(formErrors(res.payload)).toEqual(['E-mail ou senha incorretos']);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(res.payload).not.toContain(fields.password || 'impossivel');
    }
  });

  it('o logout encerra a sessão no servidor e apaga o cookie, com ou sem corpo', async () => {
    const variants: Array<Record<string, string>> = [
      { origin: ORIGIN },
      { origin: ORIGIN, 'content-type': 'application/json' },
    ];
    for (const headers of variants) {
      const person = await signUp(app);
      expect(await isLoggedIn(person.cookie)).toBe(true);
      const res = await submit(app, '/logout', person, {}, headers);
      expect(res.statusCode).toBe(303);
      expect(res.headers.location).toBe('/');
      expect(res.headers['set-cookie']).toContain('sid=; Max-Age=0');
      expect(await isLoggedIn(person.cookie)).toBe(false);
    }
    expect((await submit(app, '/logout')).statusCode).toBe(303);
  });

  it('entrar com sessão aberta encerra a anterior', async () => {
    const first = await signUp(app);
    const second = await signUp(app);
    const res = await submit(app, '/login', first, { email: second.email, password: PASSWORD });
    expect(res.statusCode).toBe(303);
    expect(await isLoggedIn(first.cookie)).toBe(false);
    expect(await isLoggedIn(cookieFrom(res))).toBe(true);
  });

  it('o redirecionamento de F05 ao login funciona e volta para a gestão', async () => {
    const denied = await visit(app, '/manage');
    expect(denied.headers.location).toBe('/login?next=%2Fmanage');
    const form = await visit(app, String(denied.headers.location));
    expect(form.payload).toContain('name="next" value="/manage"');
    const [a] = readDemoCredentials().organizers;
    const res = await submit(app, '/login', undefined, {
      email: a?.email ?? '',
      password: a?.password ?? '',
      next: '/manage',
    });
    expect(res.headers.location).toBe('/manage');
    expect((await visit(app, '/manage', as(cookieFrom(res)))).statusCode).toBe(200);
  });

  it('organizador não tem Meus ingressos', async () => {
    const res = await visit(app, '/my-tickets', await signInOrganizer(app));
    expect(res.statusCode).toBe(403);
    expect(testIds(res.payload, 'organizer-notice')).toHaveLength(1);
    expect(hasTestId(res.payload, 'ticket')).toBe(false);
  });
});

describe('next sem redirecionamento aberto', () => {
  const hostile = [
    '//evil.example',
    '///evil.example/x',
    'https://evil.example',
    'http:evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    '/\t/evil.example',
    '/\r\n//evil.example',
    'javascript:alert(1)',
    'evil.example',
  ];

  it('next local é seguido no cadastro e no login e é preservado entre as duas telas', async () => {
    const next = '/events/evt_abc1234567';
    const account = newAccount();
    const signedUp = await submit(app, '/signup', undefined, { ...account, next });
    expect(signedUp.headers.location).toBe(next);
    const loggedIn = await submit(app, '/login', undefined, { email: account.email, password: PASSWORD, next });
    expect(loggedIn.headers.location).toBe(next);
    const query = `?next=${encodeURIComponent(next)}`;
    const login = (await visit(app, `/login${query}`)).payload;
    expect(login).toContain(`name="next" value="${next}"`);
    expect(login).toContain(`href="/signup${query}"`);
    const signup = (await visit(app, `/signup${query}`)).payload;
    expect(signup).toContain(`name="next" value="${next}"`);
    expect(signup).toContain(`href="/login${query}"`);
    // No 422 o next não se perde.
    const failed = await submit(app, '/login', undefined, { email: account.email, password: 'errada-123', next });
    expect(failed.payload).toContain(`name="next" value="${next}"`);
  });

  it('next de fora do site é ignorado em todos os caminhos', async () => {
    const account = newAccount();
    expect((await submit(app, '/signup', undefined, account)).statusCode).toBe(303);
    // A matriz inteira está na unidade (`safeNext`); aqui, o login com todos e o cadastro com dois
    // (cada conta custa um scrypt, e o gate roda os arquivos em paralelo).
    for (const [i, next] of hostile.entries()) {
      const login = await submit(app, '/login', undefined, { email: account.email, password: PASSWORD, next });
      expect(login.headers.location, JSON.stringify(next)).toBe('/');
      if (i === 0 || next.includes('javascript:')) {
        const signup = await submit(app, '/signup', undefined, { ...newAccount(), next });
        expect(signup.headers.location, JSON.stringify(next)).toBe('/');
      }
      for (const page of ['/login', '/signup']) {
        const shown = (await visit(app, `${page}?next=${encodeURIComponent(next)}`)).payload;
        expect(shown, JSON.stringify(next)).not.toContain('name="next"');
        expect(shown).not.toContain('evil.example');
      }
    }
    // Parâmetro repetido chega como lista: ignorado.
    const repeated = await visit(app, '/login?next=%2Fa&next=%2F%2Fevil.example');
    expect(repeated.statusCode).toBe(200);
    expect(repeated.payload).not.toContain('name="next"');
  });
});

describe('Origin (ADR 0006) nos POST de F06', () => {
  it('sem Origin ou com Origin alheio: 403 e nada acontece', async () => {
    const event = await newEvent(app);
    const person = await signUp(app);
    const nonce = await openForm(app, person, event.id);
    const before = await users();
    for (const headers of [{} as Record<string, string>, { origin: 'http://evil.example' }]) {
      const attempts = [
        submit(app, '/signup', undefined, newAccount(), headers),
        submit(app, '/login', undefined, { email: person.email, password: PASSWORD }, headers),
        submit(app, '/logout', person, {}, headers),
        submit(app, `/events/${event.id}/purchase`, person, { cardNumber: card('0001'), nonce }, headers),
      ];
      for (const res of await Promise.all(attempts)) {
        expect(res.statusCode).toBe(403);
        expect(res.headers['set-cookie']).toBeUndefined();
      }
    }
    expect(await users()).toBe(before);
    expect(await ticketRows(app.db, event.id)).toBe(0);
    expect(await isLoggedIn(person.cookie)).toBe(true);
  });
});
