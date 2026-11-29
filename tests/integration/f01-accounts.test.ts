import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { login, logout, register, resolveSession } from '../../src/modules/accounts/api.ts';
import { readDemoCredentials } from '../../src/core/config.ts';
import { createDb } from '../../src/core/db.ts';
import type { Db } from '../../src/core/types.ts';
import {
  buildAccountsApp,
  cookieOf,
  internalHeaders,
  uniqueEmail,
  type AccountsApp,
} from '../support/accounts-app.ts';
import { databaseUrl } from '../support/app-env.ts';
import { burst } from '../support/burst.ts';
import { countRows, scalar } from '../support/counts.ts';
import { rounds } from '../support/gate-level.ts';

let ctx: AccountsApp;
let db: Db;
beforeAll(async () => {
  ctx = await buildAccountsApp();
  db = createDb(databaseUrl(), { max: 5 });
});
afterAll(async () => {
  await db.close();
  await ctx.close();
});

const app = () => ctx.built.app;
const ORIGIN = { origin: 'http://localhost:80', host: 'localhost:80' };

async function signup(email: string, password = 'senha-boa-123', name = 'Pessoa Teste', extra: object = {}) {
  return app().inject({
    method: 'POST',
    url: '/internal/accounts/register',
    headers: internalHeaders(),
    payload: { name, email, password, ...extra },
  });
}

async function loginHttp(email: string, password: string) {
  return app().inject({
    method: 'POST',
    url: '/internal/accounts/login',
    headers: internalHeaders(),
    payload: { email, password },
  });
}

async function sessionOf(cookie: string | undefined) {
  const res = await app().inject({
    method: 'GET',
    url: '/internal/accounts/session',
    headers: internalHeaders(cookie ? { cookie } : {}),
  });
  return res.json() as { role: string; id?: string };
}

const usersWithEmail = (email: string) =>
  countRows(db, 'users', 'email_normalized = lower(btrim($1))', [email]);

describe('F01-A01: cadastro cria participante e abre a sessão', () => {
  it('201, papel participante, cookie sid e sessão válida', async () => {
    const email = uniqueEmail('a01');
    const res = await signup(email);
    expect(res.statusCode).toBe(201);
    const body = res.json() as { userId: string; role: string };
    expect(body.role).toBe('participant');
    expect(body.userId).toMatch(/^usr_[a-z0-9]{10}$/);
    expect(await scalar(db, 'SELECT role FROM users WHERE id = $1', [body.userId])).toBe('participant');

    expect(await sessionOf(cookieOf(res.headers['set-cookie']))).toEqual({ role: 'participant', id: body.userId });
  });

  it('o cookie é HttpOnly, SameSite=Lax e Path=/', async () => {
    const res = await signup(uniqueEmail('a01c'));
    const set = String(res.headers['set-cookie']);
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/SameSite=Lax/);
    expect(set).toMatch(/Path=\//);
  });
});

describe('F01-A02: cadastro inválido ou repetido é rejeitado', () => {
  it('e-mail repetido, sem diferenciar caixa nem espaços nas pontas: 409 e uma conta só', async () => {
    const email = uniqueEmail('a02');
    expect((await signup(email)).statusCode).toBe(201);
    for (const variant of [email.toUpperCase(), `  ${email}`, `${email}  `, ` ${email.toUpperCase()} `]) {
      const res = await signup(variant);
      expect(res.statusCode, variant).toBe(409);
      expect(res.json()).toEqual({ error: 'email_taken' });
    }
    expect(await usersWithEmail(email)).toBe(1);
  });

  it('campos vazios e e-mail mal formado: 422, sem conta nova e sem sessão', async () => {
    const before = await countRows(db, 'users');
    const cases: Array<[object, string]> = [
      [{ name: '', email: uniqueEmail(), password: 'senha-boa-123' }, 'invalid_name'],
      [{ name: '   ', email: uniqueEmail(), password: 'senha-boa-123' }, 'invalid_name'],
      [{ name: 'Ana', email: '', password: 'senha-boa-123' }, 'invalid_email'],
      [{ name: 'Ana', email: 'sem-arroba', password: 'senha-boa-123' }, 'invalid_email'],
      [{ name: 'Ana', email: 'a@b', password: 'senha-boa-123' }, 'invalid_email'],
      [{ name: 'Ana', email: uniqueEmail(), password: '' }, 'invalid_password'],
      [{ name: 'Ana', email: uniqueEmail(), password: 'curta' }, 'invalid_password'],
      // precedência: nome, e-mail, senha
      [{ name: '', email: '', password: '' }, 'invalid_name'],
      [{ name: 'Ana', email: '', password: '' }, 'invalid_email'],
      [{}, 'invalid_name'],
    ];
    for (const [payload, error] of cases) {
      const res = await app().inject({
        method: 'POST',
        url: '/internal/accounts/register',
        headers: internalHeaders(),
        payload,
      });
      expect(res.statusCode, JSON.stringify(payload)).toBe(422);
      expect(res.json()).toEqual({ error });
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    expect(await countRows(db, 'users')).toBe(before);
  });

  it('cadastros simultâneos do mesmo e-mail (caixa e espaços variados) resultam em uma conta só, sem 500 (C8)', async () => {
    for (let round = 0; round < rounds({ fast: 3, full: 10 }); round++) {
      const base = uniqueEmail('c8');
      const variants = [base, base.toUpperCase(), ` ${base}`, `${base} `, base.replace(/^./, (c) => c.toUpperCase())];
      const results = await burst(20, (i) => signup(variants[i % variants.length] as string));
      const statuses = results.map((r) => (r.status === 'fulfilled' ? r.value.statusCode : 0)).sort();
      expect(statuses.filter((s) => s === 201), `rodada ${round}`).toHaveLength(1);
      expect(statuses.filter((s) => s === 409), `rodada ${round}`).toHaveLength(19);
      expect(await usersWithEmail(base), `rodada ${round}`).toBe(1);
    }
  });

  it('a mesma corrida pela operação register() de api.ts', async () => {
    const base = uniqueEmail('c8api');
    const results = await burst(15, (i) =>
      register({ name: 'Ana', email: i % 2 ? base.toUpperCase() : ` ${base}`, password: 'senha-boa-123' }),
    );
    const oks = results.filter((r) => r.status === 'fulfilled' && r.value.ok);
    expect(oks).toHaveLength(1);
    expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
    expect(await usersWithEmail(base)).toBe(1);
  });
});

describe('F01-A03: a senha não fica em texto puro', () => {
  it('a coluna começa com o prefixo do algoritmo e não contém a senha', async () => {
    const email = uniqueEmail('a03');
    const password = 'minha-senha-secreta-9';
    await signup(email, password);
    const hash = await scalar<string>(db, 'SELECT password_hash FROM users WHERE email_normalized = $1', [
      email.toLowerCase(),
    ]);
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(hash).not.toContain(password);
  });

  it('duas contas com a mesma senha têm hashes diferentes (sal por conta)', async () => {
    const [a, b] = [uniqueEmail('sal'), uniqueEmail('sal')];
    await signup(a, 'mesma-senha-123');
    await signup(b, 'mesma-senha-123');
    const hashes = await db.query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE email_normalized = ANY($1)',
      [[a.toLowerCase(), b.toLowerCase()]],
    );
    expect(new Set(hashes.rows.map((r) => r.password_hash)).size).toBe(2);
  });
});

describe('F01-A04: login e logout', () => {
  it('credencial correta abre a sessão e logout a fecha', async () => {
    const email = uniqueEmail('a04');
    await signup(email, 'senha-boa-123');

    const res = await loginHttp(` ${email.toUpperCase()} `, 'senha-boa-123');
    expect(res.statusCode).toBe(200);
    const cookie = cookieOf(res.headers['set-cookie']);
    expect((await sessionOf(cookie)).role).toBe('participant');

    const out = await app().inject({
      method: 'POST',
      url: '/internal/accounts/logout',
      headers: internalHeaders({ cookie }),
    });
    expect(out.statusCode).toBe(204);
    expect(String(out.headers['set-cookie'])).toMatch(/Max-Age=0/);
    // O token antigo deixou de valer no servidor, não só no navegador.
    expect(await sessionOf(cookie)).toEqual({ role: 'visitor' });
  });

  it('logout encerra a sessão com ou sem content-type, com corpo vazio ou não (V05)', async () => {
    const email = uniqueEmail('a04out');
    await signup(email, 'senha-boa-123');
    const variants: Array<[string, Record<string, string>, string | undefined]> = [
      ['sem content-type e sem corpo', {}, undefined],
      ['application/json sem corpo', { 'content-type': 'application/json' }, undefined],
      ['application/json com {}', { 'content-type': 'application/json' }, '{}'],
      ['formulário vazio', { 'content-type': 'application/x-www-form-urlencoded' }, ''],
    ];
    for (const [label, headers, payload] of variants) {
      const cookie = cookieOf((await loginHttp(email, 'senha-boa-123')).headers['set-cookie']);
      const out = await app().inject({
        method: 'POST',
        url: '/internal/accounts/logout',
        headers: internalHeaders({ cookie, ...headers }),
        payload,
      });
      expect(out.statusCode, label).toBe(204);
      expect(String(out.headers['set-cookie']), label).toMatch(/Max-Age=0/);
      expect(await sessionOf(cookie), label).toEqual({ role: 'visitor' });
    }
    // O parser permissivo vale só para o logout: as demais rotas continuam recusando JSON vazio.
    const other = await app().inject({
      method: 'POST',
      url: '/internal/accounts/login',
      headers: internalHeaders({ 'content-type': 'application/json' }),
    });
    expect(other.statusCode).toBe(400);
  });

  it('senha errada e e-mail desconhecido respondem exatamente o mesmo', async () => {
    const email = uniqueEmail('a04b');
    await signup(email, 'senha-boa-123');
    const wrongPassword = await loginHttp(email, 'senha-errada-999');
    const unknownEmail = await loginHttp(uniqueEmail('naoexiste'), 'senha-boa-123');
    const empty = await loginHttp('', '');
    for (const res of [wrongPassword, unknownEmail, empty]) {
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual({ error: 'invalid_credentials' });
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    expect(wrongPassword.body).toBe(unknownEmail.body);
    expect(wrongPassword.headers['content-type']).toBe(unknownEmail.headers['content-type']);
  });

  it('o token vai ao banco só como hash SHA-256 e a sessão expira em 7 dias', async () => {
    const email = uniqueEmail('a04c');
    await signup(email);
    const opened = await login({ email, password: 'senha-boa-123' });
    if (!opened.ok) throw new Error('login falhou');
    const token = opened.value.sessionToken;
    const row = await db.query<{ token_hash: Buffer; created_at: Date; expires_at: Date }>(
      'SELECT token_hash, created_at, expires_at FROM sessions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
      [opened.value.userId],
    );
    expect(row.rows[0]?.token_hash.equals(createHash('sha256').update(token).digest())).toBe(true);
    const ttl = (row.rows[0]!.expires_at.getTime() - row.rows[0]!.created_at.getTime()) / 1000;
    expect(ttl).toBe(7 * 24 * 3600);
    await logout(token);
    expect(await resolveSession(token)).toEqual({ role: 'visitor' });
    // logout repetido e com token vazio não falham.
    await logout(token);
    await logout('');
  });
});

describe('F01-A05: papel de organizador não é criado pela interface (R13)', () => {
  it('papel enviado no cadastro é ignorado', async () => {
    for (const extra of [{ role: 'organizer' }, { role: 'ORGANIZER' }, { roles: ['organizer'], isOrganizer: true }]) {
      const email = uniqueEmail('a05');
      const res = await signup(email, 'senha-boa-123', 'Pessoa', extra);
      expect(res.statusCode).toBe(201);
      expect((res.json() as { role: string }).role).toBe('participant');
      expect(await scalar(db, 'SELECT role FROM users WHERE email_normalized = $1', [email.toLowerCase()])).toBe('participant');
      expect((await sessionOf(cookieOf(res.headers['set-cookie']))).role).toBe('participant');
    }
  });

  it('register() não tem parâmetro de papel: o que vier a mais não chega ao banco', async () => {
    const email = uniqueEmail('a05api');
    const res = await register({ name: 'Ana', email, password: 'senha-boa-123', role: 'organizer' } as never);
    expect(res.ok).toBe(true);
    expect(await scalar(db, 'SELECT role FROM users WHERE email_normalized = $1', [email.toLowerCase()])).toBe('participant');
  });

  it('nenhuma rota do app cadastra organizador', () => {
    const routes = app().printRoutes({ commonPrefix: false });
    expect(routes).not.toMatch(/organizer/i);
    expect(routes).not.toMatch(/organizador/i);
  });

  it('as contas de organizador existem só por seed: o participante cadastrado nunca vira organizador', async () => {
    const email = uniqueEmail('a05seed');
    await signup(email);
    expect(await countRows(db, 'users', "email_normalized = $1 AND role = 'organizer'", [email.toLowerCase()])).toBe(0);
  });
});

describe('F01-A06: a sessão informa papel e identificador', () => {
  it('visitante, participante e organizador; token inválido ou adulterado é visitante', async () => {
    expect(await sessionOf(undefined)).toEqual({ role: 'visitor' });
    expect(await sessionOf('sid=token-que-nao-existe')).toEqual({ role: 'visitor' });
    expect(await sessionOf('sid=')).toEqual({ role: 'visitor' });
    expect(await sessionOf(`sid=${'x'.repeat(5000)}`)).toEqual({ role: 'visitor' });

    const part = await signup(uniqueEmail('a06'));
    const partCookie = cookieOf(part.headers['set-cookie']);
    expect(await sessionOf(partCookie)).toEqual({
      role: 'participant',
      id: (part.json() as { userId: string }).userId,
    });
    expect(await sessionOf(`${partCookie}x`)).toEqual({ role: 'visitor' });

    const org = readDemoCredentials().organizers[0]!;
    const res = await loginHttp(org.email, org.password);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ role: 'organizer' });
    expect(await sessionOf(cookieOf(res.headers['set-cookie']))).toEqual({
      role: 'organizer',
      id: (res.json() as { userId: string }).userId,
    });
  });

  it('resolveSession() da api concorda com a requisição', async () => {
    const email = uniqueEmail('a06api');
    await register({ name: 'Ana', email, password: 'senha-boa-123' });
    const opened = await login({ email, password: 'senha-boa-123' });
    if (!opened.ok) throw new Error('login falhou');
    expect(await resolveSession(opened.value.sessionToken)).toEqual({ role: 'participant', id: opened.value.userId });
    expect(await resolveSession(undefined)).toEqual({ role: 'visitor' });
    expect(await resolveSession('')).toEqual({ role: 'visitor' });
  });

  it('o plugin preenche req.actor em rotas de outros módulos registradas depois', async () => {
    const part = await signup(uniqueEmail('probe'));
    const cookie = cookieOf(part.headers['set-cookie']);
    const anon = await app().inject({ method: 'GET', url: '/probe' });
    expect(anon.json()).toEqual({ role: 'visitor' });
    const named = await app().inject({ method: 'GET', url: '/probe', headers: { cookie } });
    expect(named.json()).toMatchObject({ role: 'participant' });
    const post = await app().inject({
      method: 'POST',
      url: '/probe',
      headers: { cookie, ...ORIGIN },
    });
    expect(post.json()).toMatchObject({ role: 'participant' });
  });

  it('sessão expirada (7 dias, pelo relógio injetável) volta a visitante', async () => {
    const part = await signup(uniqueEmail('exp'));
    const cookie = cookieOf(part.headers['set-cookie']);
    expect((await sessionOf(cookie)).role).toBe('participant');
    const clock = (advanceMs: number) =>
      app().inject({
        method: 'POST',
        url: '/internal/clock',
        headers: internalHeaders(),
        payload: { advanceMs },
      });
    try {
      await clock(7 * 24 * 3600 * 1000 - 60_000);
      expect((await sessionOf(cookie)).role).toBe('participant');
      await clock(120_000);
      expect(await sessionOf(cookie)).toEqual({ role: 'visitor' });
    } finally {
      await app().inject({ method: 'POST', url: '/internal/clock', headers: internalHeaders(), payload: {} });
    }
  });
});

describe('ADR 0006: CSRF por Origin e superfície de teste', () => {
  it('POST fora de /internal e de /api/partner exige Origin (ou Referer) do próprio host', async () => {
    const post = (headers: Record<string, string>) =>
      app().inject({ method: 'POST', url: '/probe', headers });
    expect((await post({})).statusCode).toBe(403);
    expect((await post({ origin: 'http://evil.test', host: 'localhost:80' })).statusCode).toBe(403);
    expect((await post({ origin: 'null', host: 'localhost:80' })).statusCode).toBe(403);
    expect((await post({ ...ORIGIN })).statusCode).toBe(200);
    expect((await post({ referer: 'http://localhost:80/signup', host: 'localhost:80' })).statusCode).toBe(200);
    expect((await app().inject({ method: 'GET', url: '/probe' })).statusCode).toBe(200);
  });

  it('com cookie de sessão válido e sem Origin, o POST também é rejeitado', async () => {
    const part = await signup(uniqueEmail('csrf'));
    const cookie = cookieOf(part.headers['set-cookie']);
    const res = await app().inject({ method: 'POST', url: '/probe', headers: { cookie } });
    expect(res.statusCode).toBe(403);
  });

  it('rotas /internal exigem o token e não exigem Origin', async () => {
    const noToken = await app().inject({ method: 'GET', url: '/internal/accounts/session' });
    expect(noToken.statusCode).toBe(401);
    const noOrigin = await signup(uniqueEmail('semorigin'));
    expect(noOrigin.statusCode).toBe(201);
  });

  it('no perfil padrão /internal/accounts responde o mesmo 404 de rota desconhecida', async () => {
    const plain = await buildAccountsApp({ profile: 'default' });
    try {
      const inject = (method: 'GET' | 'POST', url: string, headers: Record<string, string> = {}) =>
        plain.built.app.inject({ method, url, headers, payload: method === 'POST' ? {} : undefined });
      const unknown = await inject('GET', '/rota-que-nao-existe');
      for (const [method, url] of [
        ['GET', '/internal/accounts/session'],
        ['GET', '/internal/accounts/counts'],
        ['POST', '/internal/accounts/register'],
        ['POST', '/internal/accounts/login'],
      ] as const) {
        const res = await inject(method, url, { 'x-test-token': 'catraca-test-token' });
        expect(res.statusCode, url).toBe(404);
        expect(res.body, url).toBe(unknown.body);
      }
    } finally {
      await plain.close();
    }
  });
});

describe('/internal/accounts/counts', () => {
  it('conta organizadores e participantes', async () => {
    const res = await app().inject({ method: 'GET', url: '/internal/accounts/counts', headers: internalHeaders() });
    const body = res.json() as { organizers: number; participants: number };
    expect(body.organizers).toBe(2);
    expect(body.participants).toBeGreaterThanOrEqual(1);
  });
});
