import type { FastifyReply, FastifyRequest } from 'fastify';
import { html } from './html.ts';
import { layout } from './layout.ts';
import { isUnder, requestPath } from './request-scope.ts';

/**
 * Tratamento único de erro (contratos §11.1). O que um módulo não trata chega aqui; o tratador
 * próprio de um escopo (F07 e `/internal` de F02 e F03) continua valendo antes deste.
 * Nenhuma resposta 5xx leva dado do erro, e o log só leva o que `safeError` deixa passar.
 */

/** `statement_timeout` e `lock_timeout`: o banco abortou a instrução (ADR 0013). */
const BUSY_CODES = new Set(['57014', '55P03']);

const page = (title: string, message: string): string =>
  layout({
    title,
    body: html`<h1>${title}</h1><p>${message}</p><p><a href="/">Voltar ao início</a></p>`,
  });

// Textos neutros de propósito: parte da operação pode já ter sido gravada quando a falha chega.
const busyPage = page(
  'Serviço ocupado',
  'O pedido não terminou a tempo. Confira o estado atual antes de tentar de novo.',
);
const internalPage = page(
  'Erro inesperado',
  'Não foi possível atender o pedido. Tente de novo mais tarde.',
);

/**
 * JSON em `/api` e, no perfil de teste, em `/internal`; página no resto. No perfil padrão
 * `/internal` não existe e responde como qualquer caminho desconhecido (contratos §12).
 */
function wantsJson(req: FastifyRequest, testProfile: boolean): boolean {
  const path = req.routeOptions.url ?? requestPath(req);
  return isUnder(path, '/api') || (testProfile && isUnder(path, '/internal'));
}

function isClientError(err: unknown): err is Error {
  if (!(err instanceof Error)) return false;
  const { statusCode, status } = err as Error & { statusCode?: unknown; status?: unknown };
  const code = Number(statusCode ?? status);
  return code >= 400 && code < 500;
}

export function errorHandler(testProfile: boolean) {
  return (err: unknown, req: FastifyRequest, reply: FastifyReply): void => {
    // 4xx do framework (corpo grande, tipo não aceito, JSON inválido): resposta padrão, inalterada.
    if (isClientError(err)) {
      reply.send(err);
      return;
    }
    const busy = BUSY_CODES.has(String((err as { code?: unknown } | null)?.code));
    // O padrão da rota, nunca a URL pedida.
    const context = { err, method: req.method, route: req.routeOptions.url };
    if (busy) req.log.warn(context, 'pedido abortado por prazo do banco');
    else req.log.error(context, 'erro não tratado');

    reply.code(busy ? 503 : 500).header('cache-control', 'no-store');
    if (wantsJson(req, testProfile)) {
      reply
        .type('application/json; charset=utf-8')
        .send({ error: busy ? 'busy' : 'internal_error' });
    } else {
      reply.type('text/html; charset=utf-8').send(busy ? busyPage : internalPage);
    }
  };
}
