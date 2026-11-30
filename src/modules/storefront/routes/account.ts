// Telas de cadastro, login e logout sobre as operações de F01.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  clearedSessionCookie,
  login,
  logout,
  register,
  sessionCookie,
  SESSION_COOKIE,
} from '../../accounts/api.ts';
import { safeNext } from '../domain/next.ts';
import { readCookie } from '../domain/cookie.ts';
import { LOGIN_ERROR, readFields, SIGNUP_ERRORS } from '../forms.ts';
import { sendPage, unlessBusy } from '../respond.ts';
import { loginPage, signupPage } from '../views/pages.ts';

const queryNext = (req: FastifyRequest) => safeNext((req.query as { next?: unknown }).next);

/** Entrar com outra sessão aberta encerra a anterior no servidor. */
async function endCurrentSession(req: FastifyRequest): Promise<void> {
  const token = readCookie(req.headers.cookie, SESSION_COOKIE);
  if (token) await logout(token);
}

async function startSession(
  req: FastifyRequest,
  reply: FastifyReply,
  token: string,
  destination: string,
): Promise<FastifyReply> {
  await endCurrentSession(req);
  return reply.header('set-cookie', sessionCookie(token)).redirect(destination, 303);
}

export function accountRoutes(scope: FastifyInstance): void {
  scope.get('/signup', async (req, reply) =>
    sendPage(reply, signupPage(req.actor, { next: queryNext(req) })),
  );

  scope.post('/signup', (req, reply) =>
    unlessBusy(req, reply, async () => {
      // Só estes campos são lidos: um papel enviado é ignorado (R13, F01-A05).
      const { name, email, password, next } = readFields(req.body, ['name', 'email', 'password', 'next']);
      const target = safeNext(next);
      const created = await register({ name, email, password });
      if (!created.ok) {
        const form = { name, email, next: target, error: SIGNUP_ERRORS[created.error] };
        return sendPage(reply, signupPage(req.actor, form), 422);
      }
      const opened = await login({ email, password });
      if (!opened.ok) throw new Error('login logo após o cadastro falhou');
      return startSession(req, reply, opened.value.sessionToken, target ?? '/');
    }),
  );

  scope.get('/login', async (req, reply) =>
    sendPage(reply, loginPage(req.actor, { next: queryNext(req) })),
  );

  scope.post('/login', (req, reply) =>
    unlessBusy(req, reply, async () => {
      const { email, password, next } = readFields(req.body, ['email', 'password', 'next']);
      const target = safeNext(next);
      const opened = await login({ email, password });
      if (!opened.ok) {
        return sendPage(reply, loginPage(req.actor, { email, next: target, error: LOGIN_ERROR }), 422);
      }
      const home = opened.value.role === 'organizer' ? '/manage' : '/';
      return startSession(req, reply, opened.value.sessionToken, target ?? home);
    }),
  );

  // O logout não lê corpo: escopo próprio que aceita e descarta qualquer content-type.
  scope.register(async (bodyless) => {
    bodyless.removeAllContentTypeParsers();
    bodyless.addContentTypeParser('*', { parseAs: 'string' }, (_req, _body, done) => done(null));
    bodyless.post('/logout', (req, reply) =>
      unlessBusy(req, reply, async () => {
        await endCurrentSession(req);
        return reply.header('set-cookie', clearedSessionCookie()).redirect('/', 303);
      }),
    );
  });
}
