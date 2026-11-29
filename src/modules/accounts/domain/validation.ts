export const NAME_MAX = 120;
export const EMAIL_MAX = 254;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

// Mais estrito que o CHECK do banco (que aceita `a@b`): exige domínio com ponto e sem espaços.
const EMAIL_FORMAT = /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/;

/** Nome aparado; `null` se vazio ou longo demais. */
export function validateName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.trim();
  if (name === '' || name.length > NAME_MAX) return null;
  return name;
}

/**
 * E-mail aparado (o CHECK do banco rejeita espaços nas pontas, modelo físico §2.2);
 * a caixa e a unicidade são decididas no SQL (`email_normalized`), nunca aqui.
 */
export function validateEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim();
  if (email === '' || email.length > EMAIL_MAX || !EMAIL_FORMAT.test(email)) return null;
  return email;
}

/** A senha não é aparada: espaços fazem parte dela. */
export function validatePassword(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.length < PASSWORD_MIN || raw.length > PASSWORD_MAX) return null;
  return raw;
}
