import { createHash, randomBytes } from 'node:crypto';
import { publicId } from '../../../core/codes.ts';
import type { Actor, Queryable, Result, Tx } from '../../../core/types.ts';
import { SESSION_TTL_SECONDS } from './cookies.ts';
import {
  hashPassword,
  LOGIN_PASSWORD_MAX,
  verifyAgainstDummy,
  verifyPassword,
} from './password.ts';
import { getDeps } from './state.ts';
import { validateEmail, validateName, validatePassword } from './validation.ts';

export type RegisterError = 'invalid_name' | 'invalid_email' | 'invalid_password' | 'email_taken';
export type Role = 'participant' | 'organizer';

interface NewUser {
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
}

/**
 * Insere a conta. `false` quando o e-mail normalizado já existe: a unicidade vem do
 * `UNIQUE (email_normalized)` (modelo físico §2.2), não de checagem prévia, e por isso
 * dois cadastros simultâneos do mesmo e-mail resultam em uma conta só (F01-A02).
 */
export async function insertUser(q: Queryable, user: NewUser, id = publicId('usr')): Promise<boolean> {
  const res = await q.query(
    `INSERT INTO users (id, name, email, password_hash, role)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT ON CONSTRAINT users_email_normalized_key DO NOTHING
     RETURNING id`,
    [id, user.name, user.email, user.passwordHash, user.role],
  );
  return res.rowCount === 1;
}

function isPrimaryKeyCollision(err: unknown): boolean {
  const e = err as { code?: string; constraint?: string };
  return e.code === '23505' && e.constraint === 'users_pkey';
}

export async function registerUser(
  input: { name: string; email: string; password: string },
  tx?: Tx,
): Promise<Result<{ userId: string }, RegisterError>> {
  const name = validateName(input.name);
  if (name === null) return { ok: false, error: 'invalid_name' };
  const email = validateEmail(input.email);
  if (email === null) return { ok: false, error: 'invalid_email' };
  const password = validatePassword(input.password);
  if (password === null) return { ok: false, error: 'invalid_password' };

  const passwordHash = await hashPassword(password);
  const q: Queryable = tx ?? getDeps().db;
  // O papel é sempre participante: não existe parâmetro de papel (F01-A05, R13).
  const user: NewUser = { name, email, passwordHash, role: 'participant' };

  // Colisão do id público (1 em 36^10) só se repete fora de transação do chamador.
  for (let attempt = 0; ; attempt++) {
    const id = publicId('usr');
    try {
      const inserted = await insertUser(q, user, id);
      return inserted ? { ok: true, value: { userId: id } } : { ok: false, error: 'email_taken' };
    } catch (err) {
      if (tx || attempt >= 2 || !isPrimaryKeyCollision(err)) throw err;
    }
  }
}

function tokenHash(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}

async function createSession(q: Queryable, userId: string): Promise<string> {
  const { clock } = getDeps();
  const token = randomBytes(32).toString('base64url');
  const now = clock.now();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);
  // Só o hash do token vai ao banco; created_at vem do relógio injetável (expiração testável).
  await q.query(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4)',
    [tokenHash(token), userId, now, expiresAt],
  );
  return token;
}

export async function loginUser(
  input: { email: string; password: string },
  tx?: Tx,
): Promise<Result<{ userId: string; role: Role; sessionToken: string }, 'invalid_credentials'>> {
  const fail = { ok: false, error: 'invalid_credentials' } as const;
  const email = typeof input.email === 'string' ? input.email : '';
  const password = typeof input.password === 'string' ? input.password : '';
  if (email.trim() === '' || password === '' || password.length > LOGIN_PASSWORD_MAX) {
    await verifyAgainstDummy(password.slice(0, LOGIN_PASSWORD_MAX));
    return fail;
  }

  const q: Queryable = tx ?? getDeps().db;
  const found = await q.query<{ id: string; role: Role; password_hash: string }>(
    'SELECT id, role, password_hash FROM users WHERE email_normalized = lower(btrim($1))',
    [email],
  );
  const user = found.rows[0];
  if (!user) {
    await verifyAgainstDummy(password);
    return fail;
  }
  if (!(await verifyPassword(password, user.password_hash))) return fail;

  const sessionToken = await createSession(q, user.id);
  return { ok: true, value: { userId: user.id, role: user.role, sessionToken } };
}

export async function logoutSession(sessionToken: string): Promise<void> {
  if (typeof sessionToken !== 'string' || sessionToken === '') return;
  await getDeps().db.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(sessionToken)]);
}

const VISITOR: Actor = { role: 'visitor' };
const TOKEN_MAX = 200;

/** Visitante se o token é ausente, desconhecido ou expirado. */
export async function resolveSessionToken(sessionToken: string | undefined): Promise<Actor> {
  if (typeof sessionToken !== 'string' || sessionToken === '' || sessionToken.length > TOKEN_MAX) {
    return VISITOR;
  }
  const { db, clock } = getDeps();
  const found = await db.query<{ id: string; role: Role }>(
    `SELECT u.id, u.role
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > $2`,
    [tokenHash(sessionToken), clock.now()],
  );
  const row = found.rows[0];
  return row ? { role: row.role, id: row.id } : VISITOR;
}
