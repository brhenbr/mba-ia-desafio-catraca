const MAX_LENGTH = 512;
/** Só ASCII visível: navegadores ignoram tabulação e quebra de linha dentro de um endereço. */
const VISIBLE_ASCII = /^[\x21-\x7e]+$/;

/**
 * `next` de login e cadastro: só caminho local (sem redirecionamento aberto, contratos §6).
 * `//host` e `/\host` sairiam do site; qualquer `\` é recusado. Recusado vale como ausente.
 */
export function safeNext(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_LENGTH) return undefined;
  if (!VISIBLE_ASCII.test(value) || value.includes('\\')) return undefined;
  if (!value.startsWith('/') || value.startsWith('//')) return undefined;
  return value;
}
