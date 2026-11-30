import type { FastifyRequest } from 'fastify';

/**
 * A que prefixo uma requisição pertence (ADR 0006). Nunca compare `req.url` com um prefixo: o
 * roteador decodifica `%xx`, aceita a forma absoluta (`http://host/caminho`) e corta em `#`,
 * então a URL crua não diz qual rota vai responder. Quem diz é a rota casada.
 */

/**
 * Caminho como o roteador o lê. Serve para quando não há rota casada (404) e para montar
 * caminhos locais. Os caracteres reservados (`%2F`, `%3F`, `%23`...) continuam codificados.
 */
export function requestPath(req: FastifyRequest): string {
  let target = req.raw.url ?? '';
  const origin = /^https?:\/\/[^/?#]*/i.exec(target);
  if (origin) target = target.slice(origin[0].length) || '/';
  const end = target.search(/[?#]/);
  if (end !== -1) target = target.slice(0, end);
  try {
    return decodeURI(target);
  } catch {
    // Codificação inválida: o roteador também recusa a URL, antes de qualquer hook.
    return target;
  }
}

export function isUnder(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** Padrão da rota que o roteador casou (ex.: `/manage/events/:eventId`); `undefined` no 404. */
function matchedRoute(req: FastifyRequest): string | undefined {
  return req.routeOptions.url;
}

/**
 * Para EXIGIR uma credencial; na dúvida, exige. Vale se a rota casada está sob o prefixo ou se o
 * caminho pedido está: o segundo caso cobre caminho sem rota e rota curinga ou paramétrica
 * registrada fora do prefixo.
 */
export function requiresGuard(req: FastifyRequest, prefix: string): boolean {
  const route = matchedRoute(req);
  return (route !== undefined && isUnder(route, prefix)) || isUnder(requestPath(req), prefix);
}

/**
 * Para DISPENSAR uma checagem; na dúvida, não dispensa. Com rota casada, só ela decide; sem
 * rota (nada vai executar), vale o caminho pedido, para a 404 ser igual em todo o prefixo.
 */
export function isExempt(req: FastifyRequest, prefix: string): boolean {
  return isUnder(matchedRoute(req) ?? requestPath(req), prefix);
}
