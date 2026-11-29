export const SESSION_COOKIE = 'sid';
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

/** Lê um cookie do cabeçalho `Cookie`; `undefined` se ausente. */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const value = part.slice(eq + 1).trim();
    return value === '' ? undefined : value;
  }
  return undefined;
}

/** Valor de `Set-Cookie` que abre a sessão (ADR 0006): HttpOnly, SameSite=Lax, Path=/. */
export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; Max-Age=${SESSION_TTL_SECONDS}; Path=/; HttpOnly; SameSite=Lax`;
}

/** Valor de `Set-Cookie` que apaga o cookie de sessão. */
export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax`;
}

/**
 * Proteção de CSRF (ADR 0006): `Origin` (ou, sem ele, `Referer`) deve ter o mesmo host da
 * requisição. Ausente, `null` ou de outro host: falso.
 */
export function isSameOrigin(headers: {
  origin?: string | string[] | undefined;
  referer?: string | string[] | undefined;
  host?: string | string[] | undefined;
}): boolean {
  const host = typeof headers.host === 'string' ? headers.host : undefined;
  const source = typeof headers.origin === 'string' ? headers.origin : headers.referer;
  if (!host || typeof source !== 'string') return false;
  try {
    const from = new URL(source);
    // O mesmo parser dos dois lados: a porta padrão (80/443) some de `URL.host`, não do cabeçalho Host.
    return from.host === new URL(`${from.protocol}//${host}`).host;
  } catch {
    return false;
  }
}
