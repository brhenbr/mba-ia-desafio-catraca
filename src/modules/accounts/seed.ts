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

  for (const account of accounts) {
    const exists = await db.query(
      'SELECT 1 FROM users WHERE email_normalized = lower(btrim($1))',
      [account.email],
    );
    if (exists.rowCount > 0) continue;
    await insertUser(db, {
      name: account.name,
      email: account.email,
      passwordHash: await hashPassword(account.password),
      role: account.role,
    });
  }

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
    if (!(await verifyPassword(account.password, row.password_hash))) {
      throw new Error(
        `seed de contas: a senha de "${account.email}" difere de config/demo-credentials.json; rode ./catraca reset`,
      );
    }
  }
}
