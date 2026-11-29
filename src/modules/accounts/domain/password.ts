import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

const PREFIX = 'scrypt';
const N = 16384;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
/** Limite de entrada do login: evita gastar scrypt com texto enorme. */
export const LOGIN_PASSWORD_MAX = 1024;

function derive(plain: string, salt: Buffer, n: number, r: number, p: number, len: number) {
  const options: ScryptOptions = { N: n, r, p, maxmem: 64 * 1024 * 1024 };
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(plain, salt, len, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** `scrypt$N$r$p$<sal base64>$<chave base64>`: sal aleatório por conta (ADR 0006). */
export async function hashPassword(plain: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(plain, salt, N, R, P, KEY_LENGTH);
  return [PREFIX, N, R, P, salt.toString('base64'), key.toString('base64')].join('$');
}

/** Comparação em tempo constante; hash malformado é falso, nunca exceção. */
export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== PREFIX) return false;
  const [n, r, p] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  if (![n, r, p].every((v) => Number.isInteger(v) && v > 0)) return false;
  const salt = Buffer.from(parts[4] as string, 'base64');
  const expected = Buffer.from(parts[5] as string, 'base64');
  if (salt.length === 0 || expected.length === 0) return false;
  let actual: Buffer;
  try {
    actual = await derive(plain, salt, n, r, p, expected.length);
  } catch {
    return false;
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

let dummyHash: Promise<string> | undefined;

/**
 * Gasta o mesmo trabalho de uma verificação real quando o e-mail não existe, para que
 * "e-mail desconhecido" e "senha errada" não se distingam nem pelo tempo (F01-A04).
 */
export async function verifyAgainstDummy(plain: string): Promise<void> {
  dummyHash ??= hashPassword('senha-que-nunca-sera-usada');
  await verifyPassword(plain, await dummyHash);
}
