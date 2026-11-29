import type { Actor, Result, Tx } from '../../core/types.ts';
import {
  loginUser,
  logoutSession,
  registerUser,
  resolveSessionToken,
  type RegisterError,
  type Role,
} from './domain/accounts.ts';

export type { Actor, Role, RegisterError };
export { SESSION_COOKIE, SESSION_TTL_SECONDS, clearedSessionCookie, sessionCookie } from './domain/cookies.ts';

/** Cria sempre um participante; papel enviado não existe aqui (F01-A05). */
export function register(
  input: { name: string; email: string; password: string },
  tx?: Tx,
): Promise<Result<{ userId: string }, RegisterError>> {
  return registerUser(input, tx);
}

/** Um só erro para e-mail desconhecido e senha errada (F01-A04). */
export function login(
  input: { email: string; password: string },
  tx?: Tx,
): Promise<Result<{ userId: string; role: Role; sessionToken: string }, 'invalid_credentials'>> {
  return loginUser(input, tx);
}

export function logout(sessionToken: string): Promise<void> {
  return logoutSession(sessionToken);
}

/** `visitor` se ausente, inválido ou expirado. */
export function resolveSession(sessionToken: string | undefined): Promise<Actor> {
  return resolveSessionToken(sessionToken);
}
