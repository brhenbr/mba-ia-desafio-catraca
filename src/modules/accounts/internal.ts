import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../core/types.ts';
import { clearedSessionCookie, login, logout, register, sessionCookie, SESSION_COOKIE } from './api.ts';
import { readCookie } from './domain/cookies.ts';

const text = z.string().catch('');
// Campos extras (inclusive `role`) são descartados pelo zod: papel enviado é ignorado (F01-A05).
const registerBody = z.object({ name: text, email: text, password: text });
const loginBody = z.object({ email: text, password: text });

/**
 * `/internal/accounts` (perfil de teste, `X-Test-Token`; F01 não tem telas, que são de F06).
 * Exerce as mesmas operações de `api.ts` que as telas usarão e devolve o cookie `sid` como
 * o navegador o receberia.
 */
export function registerInternal(app: FastifyInstance, db: Db): void {
  app.post('/internal/accounts/register', async (req, reply) => {
    const body = registerBody.parse(typeof req.body === 'object' && req.body !== null ? req.body : {});
    const created = await register(body);
    if (!created.ok) {
      return reply.code(created.error === 'email_taken' ? 409 : 422).send({ error: created.error });
    }
    // Cadastro bem-sucedido abre a sessão (F01-A01).
    const opened = await login({ email: body.email, password: body.password });
    if (!opened.ok) throw new Error('login após cadastro falhou');
    return reply
      .code(201)
      .header('set-cookie', sessionCookie(opened.value.sessionToken))
      .send({ userId: created.value.userId, role: 'participant' });
  });

  app.post('/internal/accounts/login', async (req, reply) => {
    const body = loginBody.parse(typeof req.body === 'object' && req.body !== null ? req.body : {});
    const result = await login(body);
    if (!result.ok) return reply.code(401).send({ error: result.error });
    return reply
      .code(200)
      .header('set-cookie', sessionCookie(result.value.sessionToken))
      .send({ userId: result.value.userId, role: result.value.role });
  });

  // O logout não lê corpo: escopo próprio que aceita (e descarta) qualquer content-type,
  // inclusive `application/json` sem corpo, que o parser padrão recusaria com 400 e deixaria a
  // sessão aberta.
  app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser('*', { parseAs: 'string' }, (_req, _body, done) => done(null));
    scope.post('/internal/accounts/logout', async (req, reply) => {
      await logout(readCookie(req.headers.cookie, SESSION_COOKIE) ?? '');
      return reply.code(204).header('set-cookie', clearedSessionCookie()).send();
    });
  });

  // Papel e identificador da requisição (F01-A06): o que `req.actor` carrega.
  app.get('/internal/accounts/session', async (req) => req.actor);

  // Oráculo das contas da seed (XC-F01-F00): contagem por papel.
  app.get('/internal/accounts/counts', async () => {
    const res = await db.query<{ role: string; n: number }>(
      'SELECT role, count(*) AS n FROM users GROUP BY role',
    );
    const counts = { organizers: 0, participants: 0 };
    for (const row of res.rows) {
      if (row.role === 'organizer') counts.organizers = Number(row.n);
      if (row.role === 'participant') counts.participants = Number(row.n);
    }
    return counts;
  });
}
