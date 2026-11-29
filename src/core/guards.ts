import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Comparação em tempo constante por hash (ADR 0006). */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b));
}

function pathOf(req: FastifyRequest): string {
  const url = req.raw.url ?? '';
  const q = url.indexOf('?');
  return q === -1 ? url : url.slice(0, q);
}

export function isInternalPath(req: FastifyRequest): boolean {
  const p = pathOf(req);
  return p === '/internal' || p.startsWith('/internal/');
}

export function isPartnerPath(req: FastifyRequest): boolean {
  const p = pathOf(req);
  return p === '/api/partner' || p.startsWith('/api/partner/');
}

/** `X-Test-Token` do perfil de teste: ausente ou inválido responde 401. */
export function testTokenGuard(token: string) {
  return async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!isInternalPath(req)) return;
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
    if (!isPartnerPath(req)) return;
    const given = req.headers['x-api-key'];
    if (typeof given !== 'string' || given === '' || !safeEqual(given, key)) {
      await reply.code(401).send({ error: 'unauthorized' });
    }
  };
}
