import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { html } from '../../core/html.ts';
import { layout } from '../../core/layout.ts';
import type { Actor } from '../../core/types.ts';
import { resolveSessionToken } from './domain/accounts.ts';
import { isSameOrigin, readCookie, SESSION_COOKIE } from './domain/cookies.ts';

declare module 'fastify' {
  interface FastifyRequest {
    /** Preenchido pelo plugin de sessão de F01 em toda requisição (ADR 0006). */
    actor: Actor;
  }
}

const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const VISITOR: Actor = { role: 'visitor' };

function pathOf(req: FastifyRequest): string {
  const url = req.raw.url ?? '';
  const q = url.indexOf('?');
  return q === -1 ? url : url.slice(0, q);
}

function under(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

const forbiddenPage = layout({
  title: 'Origem não permitida',
  body: html`<h1>Origem não permitida</h1><p>A requisição não veio deste site.</p>`,
});

async function reject(reply: FastifyReply): Promise<void> {
  await reply.code(403).type('text/html; charset=utf-8').send(forbiddenPage);
}

/**
 * Hook global de F01 (contratos §1, ADR 0006): checagem de Origin em requisição que altera
 * estado e resolução do cookie `sid` em `req.actor`.
 * - `/api/partner` não usa cookie (chave de parceiro no núcleo): fica fora das duas coisas.
 * - `/internal` só existe no perfil de teste, com token: sem checagem de Origin (e, no padrão,
 *   a resposta continua a 404 idêntica do núcleo).
 */
export function installSession(app: FastifyInstance): void {
  app.decorateRequest('actor', null as never);
  app.addHook('onRequest', async (req, reply) => {
    const path = pathOf(req);
    if (under(path, '/api/partner')) {
      req.actor = VISITOR;
      return;
    }
    if (STATE_CHANGING.has(req.method) && !under(path, '/internal') && !isSameOrigin(req.headers)) {
      return reject(reply);
    }
    req.actor = await resolveSessionToken(readCookie(req.headers.cookie, SESSION_COOKIE));
  });
}
