import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { requiresGuard } from './request-scope.ts';

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Comparação em tempo constante por hash (ADR 0006). */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b));
}

/**
 * A URL **como foi escrita** começa por `/api/partner`, por extenso? (query ignorada)
 *
 * Uso EXCLUSIVO para RECUSAR forma não canônica numa rota de parceiro já casada (F07, spec 3.1).
 * NUNCA use para dispensar credencial ou checagem, nem para decidir se uma requisição é de
 * parceiro: `false` não quer dizer que a rota não seja de parceiro (o roteador decodifica `%xx`
 * e aceita a forma absoluta). Quem exige a chave é `partnerKeyGuard`, por `requiresGuard`;
 * quem dispensa checagem usa `isExempt` (`request-scope.ts`).
 */
export function isPartnerPath(req: FastifyRequest): boolean {
  const url = req.raw.url ?? '';
  const q = url.indexOf('?');
  const path = q === -1 ? url : url.slice(0, q);
  return path === '/api/partner' || path.startsWith('/api/partner/');
}

/** `X-Test-Token` do perfil de teste: ausente ou inválido responde 401. */
export function testTokenGuard(token: string) {
  return async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!requiresGuard(req, '/internal')) return;
    const given = req.headers['x-test-token'];
    if (typeof given !== 'string' || !safeEqual(given, token)) {
      await reply.code(401).send({ error: 'unauthorized' });
    }
  };
}

/**
 * Chave de parceiro: primeira checagem de toda rota `/api/partner/*`, antes de corpo, evento
 * ou vaga (ADR 0006, F07-A05). Vive no núcleo para que F00-A01 valha antes de F07 existir.
 */
export function partnerKeyGuard(key: string) {
  return async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!requiresGuard(req, '/api/partner')) return;
    const given = req.headers['x-api-key'];
    if (typeof given !== 'string' || given === '' || !safeEqual(given, key)) {
      await reply.code(401).send({ error: 'unauthorized' });
    }
  };
}
