import { readDemoCredentials } from '../../core/config.ts';
import type { Tx } from '../../core/types.ts';
import { insertUser, type Role } from './domain/accounts.ts';
import { hashPassword, verifyPassword } from './domain/password.ts';

interface SeedAccount {
  name: string;
  email: string;
  password: string;
  role: Role;
}

/**
 * Seed de contas (ADR 0007, modelo físico §8): 2 organizadores e 1 participante de
 * `config/demo-credentials.json`. Idempotente e segura sob concorrência (o executor serializa
 * por `pg_advisory_xact_lock`). Consulta antes de calcular o hash (o sal é aleatório, então o
 * hash mudaria a cada cálculo), nunca apaga nem sobrescreve linha alheia e, no fim, relê as
 * três contas e falha alto se papel ou senha não baterem (um `DO NOTHING` esconderia o conflito).
 */
export async function seed(db: Tx): Promise<void> {
  const creds = readDemoCredentials();
  const accounts: SeedAccount[] = [
    ...creds.organizers.map((o) => ({ ...o, role: 'organizer' as const })),
    { ...creds.participant, role: 'participant' as const },
  ];

  const missing: SeedAccount[] = [];
  for (const account of accounts) {
    const exists = await db.query(
      'SELECT 1 FROM users WHERE email_normalized = lower(btrim($1))',
      [account.email],
    );
    if (exists.rowCount === 0) missing.push(account);
  }
  // O scrypt roda em paralelo (threadpool) e o SQL em série na transação: a seed segura a
  // trava que enfileira as outras subidas, então o trecho caro deve ser curto.
  const hashes = await Promise.all(missing.map((a) => hashPassword(a.password)));
  for (const [i, account] of missing.entries()) {
    await insertUser(db, {
      name: account.name,
      email: account.email,
      passwordHash: hashes[i] as string,
      role: account.role,
    });
  }

  const stored: Array<{ account: SeedAccount; passwordHash: string }> = [];
  for (const account of accounts) {
    const found = await db.query<{ role: string; password_hash: string }>(
      'SELECT role, password_hash FROM users WHERE email_normalized = lower(btrim($1))',
      [account.email],
    );
    const row = found.rows[0];
    if (!row) throw new Error(`seed de contas: "${account.email}" não foi criada`);
    if (row.role !== account.role) {
      throw new Error(
        `seed de contas: "${account.email}" existe com papel "${row.role}" (esperado "${account.role}"); rode ./catraca reset`,
      );
    }
    stored.push({ account, passwordHash: row.password_hash });
  }
  const matches = await Promise.all(
    stored.map((s) => verifyPassword(s.account.password, s.passwordHash)),
  );
  const wrong = stored[matches.indexOf(false)];
  if (wrong) {
    throw new Error(
      `seed de contas: a senha de "${wrong.account.email}" difere de config/demo-credentials.json; rode ./catraca reset`,
    );
  }
}
