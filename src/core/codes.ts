import { randomBytes, randomInt } from 'node:crypto';
import type { CodeGenerator } from './types.ts';

const CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Código de ingresso: 8 caracteres [A-Z0-9] de fonte criptográfica (ADR 0009). */
export const randomCodeGenerator: CodeGenerator = {
  next(): string {
    let out = '';
    for (let i = 0; i < 8; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    return out;
  },
};

/** Identificador público opaco: prefixo + 10 caracteres [a-z0-9] (ADR 0009). */
export function publicId(prefix: string): string {
  const bytes = randomBytes(10);
  let out = '';
  for (let i = 0; i < 10; i++) out += ID_ALPHABET[(bytes[i] as number) % ID_ALPHABET.length];
  return `${prefix}_${out}`;
}
