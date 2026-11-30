import type { LoggerOptions } from 'pino';

/** Campos que nunca podem aparecer em log (ADR 0006, F03-A22). */
export const REDACTED_FIELDS = ['cardNumber', 'buyerEmail'] as const;

const paths = REDACTED_FIELDS.flatMap((f) => [
  f,
  `*.${f}`,
  `*.*.${f}`,
  `req.body.${f}`,
  `body.${f}`,
]);

const CENSOR = '[Redacted]';

/** Mascara, em texto livre de erro, o que pode repetir um dado recebido. */
export function maskSensitive(text: string): string {
  return (
    text
      // Postgres cita o valor recusado: `invalid input syntax for type integer: "..."`.
      .replace(/(invalid input (?:syntax|value) for [^:]*: |value )"[\s\S]*"/g, `$1"${CENSOR}"`)
      // E-mail. Sem `/`, para não apagar caminhos como `node_modules/@fastify/...` da pilha.
      .replace(/[^\s"'<>(),;:=/]+@[^\s"'<>(),;:=/]+\.[^\s"'<>(),;:=/]+/g, CENSOR)
      // 12 dígitos ou mais, juntos ou separados por espaço ou hífen: cartão ou parte dele.
      .replace(/\d(?:[ -]?\d){11,}/g, CENSOR)
  );
}

/** Campos do erro do Postgres que só nomeiam o erro e objetos do banco. */
const SAFE_FIELDS = ['code', 'severity', 'schema', 'table', 'column', 'constraint', 'routine'] as const;

/**
 * Serializador de `err` nos logs (contratos §11.1). É uma lista do que entra: `detail`, `where`,
 * `hint`, consulta, parâmetros, `cause` e qualquer outra propriedade ficam de fora, porque podem
 * trazer a linha inteira (e-mail, hash de senha) ou o que foi enviado.
 */
export function safeError(err: unknown): Record<string, unknown> {
  if (typeof err !== 'object' || err === null) {
    return { type: typeof err, message: maskSensitive(String(err)) };
  }
  const source = err as Record<string, unknown>;
  const type = err.constructor?.name ?? 'Object';
  // A mensagem do leitor de JSON do Node cita um trecho do texto lido.
  const message = err instanceof SyntaxError ? CENSOR : maskSensitive(String(source.message ?? ''));
  const out: Record<string, unknown> = { type, message };
  if (typeof source.stack === 'string') {
    // Só os quadros: o começo da pilha repete a mensagem sem máscara.
    const frames = source.stack.split('\n').filter((line) => /^\s+at /.test(line));
    out.stack = maskSensitive(frames.join('\n'));
  }
  for (const field of SAFE_FIELDS) {
    const value = source[field];
    if (typeof value === 'string') out[field] = maskSensitive(value);
  }
  if (typeof source.statusCode === 'number') out.statusCode = source.statusCode;
  return out;
}

export function loggerOptions(level: string): LoggerOptions {
  return {
    level,
    redact: { paths, censor: CENSOR },
    serializers: { err: safeError },
  };
}
