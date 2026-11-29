import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/core/app.ts';
import { readDemoCredentials } from '../../src/core/config.ts';
import { createDb } from '../../src/core/db.ts';
import type { Db } from '../../src/core/types.ts';
import { hashPassword } from '../../src/modules/accounts/domain/password.ts';
import { appEnv } from '../support/app-env.ts';
import { burst } from '../support/burst.ts';
import { scalar } from '../support/counts.ts';
import { rounds } from '../support/gate-level.ts';

/**
 * XC-F01-F00: seed de contas. Roda em um banco próprio, descartado no fim, para poder contar
 * `users` por inteiro (modelo físico §9) sem se misturar aos cadastros dos outros testes.
 */
const adminUrl = process.env.ADMIN_DATABASE_URL as string;
const dbName = `catraca_f01_${randomBytes(4).toString('hex')}`;
const dbUrl = (() => {
  const url = new URL(process.env.DATABASE_URL as string);
  url.pathname = `/${dbName}`;
  return url.toString();
})();
const env = (extra: Record<string, string> = {}) =>
  appEnv({ DATABASE_URL: dbUrl, CATRACA_PROFILE: 'test', ...extra });

let db: Db;
beforeAll(async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${dbName}`);
  await admin.end();
  db = createDb(dbUrl, { max: 5 });
});
afterAll(async () => {
  await db.close();
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  await admin.end();
});

async function boot() {
  return buildApp({ env: env(), logger: false });
}

async function snapshot() {
  const res = await db.query<{ id: string; email: string; role: string; password_hash: string; created_at: Date }>(
    'SELECT id, email, role, password_hash, created_at FROM users ORDER BY email',
  );
  return res.rows;
}

describe('XC-F01-F00: seed de contas', () => {
  it('banco vazio: sobe com exatamente 2 organizadores e 1 participante, e os três entram', async () => {
    const built = await boot();
    try {
      expect(Number(await scalar(db, 'SELECT count(*) FROM users'))).toBe(3);
      expect(Number(await scalar(db, "SELECT count(*) FROM users WHERE role = 'organizer'"))).toBe(2);
      expect(Number(await scalar(db, "SELECT count(*) FROM users WHERE role = 'participant'"))).toBe(1);

      const creds = readDemoCredentials();
      const people = [
        { ...creds.organizers[0]!, role: 'organizer' },
        { ...creds.organizers[1]!, role: 'organizer' },
        { ...creds.participant, role: 'participant' },
      ];
      for (const person of people) {
        const res = await built.app.inject({
          method: 'POST',
          url: '/internal/accounts/login',
          headers: { 'x-test-token': 'catraca-test-token' },
          payload: { email: person.email, password: person.password },
        });
        expect(res.statusCode, person.email).toBe(200);
        expect(res.json()).toMatchObject({ role: person.role });
        // Senha errada não entra.
        const bad = await built.app.inject({
          method: 'POST',
          url: '/internal/accounts/login',
          headers: { 'x-test-token': 'catraca-test-token' },
          payload: { email: person.email, password: `${person.password}x` },
        });
        expect(bad.statusCode).toBe(401);
      }
      const counts = await built.app.inject({
        method: 'GET',
        url: '/internal/accounts/counts',
        headers: { 'x-test-token': 'catraca-test-token' },
      });
      expect(counts.json()).toEqual({ organizers: 2, participants: 1 });
    } finally {
      await built.close();
    }
  });

  it('subir de novo mantém tudo igual (mesmos ids e hashes, nada duplicado)', async () => {
    const before = await snapshot();
    expect(before).toHaveLength(3);
    for (let i = 0; i < 3; i++) {
      const built = await boot();
      await built.close();
    }
    expect(await snapshot()).toEqual(before);
  });

  it('subidas simultâneas convergem para as mesmas 3 contas, sem erro', async () => {
    const before = await snapshot();
    for (let round = 0; round < rounds({ fast: 2, full: 6 }); round++) {
      const results = await burst(rounds({ fast: 3, full: 8 }), async () => {
        const built = await boot();
        await built.close();
      });
      expect(results.filter((r) => r.status === 'rejected'), `rodada ${round}`).toEqual([]);
      expect(await snapshot(), `rodada ${round}`).toEqual(before);
    }
  });

  it('não apaga nem sobrescreve conta alheia (cadastro feito pela interface permanece)', async () => {
    await db.query(
      `INSERT INTO users (id, name, email, password_hash, role)
       VALUES ('usr_alheio0001', 'Alheio', 'alheio@example.com', 'scrypt$1$1$1$AA==$AA==', 'participant')`,
    );
    const built = await boot();
    await built.close();
    expect(Number(await scalar(db, 'SELECT count(*) FROM users'))).toBe(4);
    expect(await scalar(db, "SELECT name FROM users WHERE id = 'usr_alheio0001'")).toBe('Alheio');
    await db.query("DELETE FROM users WHERE id = 'usr_alheio0001'");
  });

  it('falha alto se o e-mail da seed pertence a uma conta de outro papel', async () => {
    const orgA = readDemoCredentials().organizers[0]!;
    await db.query("UPDATE users SET role = 'participant' WHERE email_normalized = lower($1)", [orgA.email]);
    try {
      await expect(boot()).rejects.toThrow(/papel/);
    } finally {
      await db.query("UPDATE users SET role = 'organizer' WHERE email_normalized = lower($1)", [orgA.email]);
    }
    const built = await boot();
    await built.close();
  });

  it('falha alto se a senha da conta diverge da fonte única (pede ./catraca reset)', async () => {
    const orgB = readDemoCredentials().organizers[1]!;
    const original = await scalar<string>(db, 'SELECT password_hash FROM users WHERE email_normalized = lower($1)', [
      orgB.email,
    ]);
    await db.query('UPDATE users SET password_hash = $2 WHERE email_normalized = lower($1)', [
      orgB.email,
      await hashPassword('outra-senha-qualquer'),
    ]);
    try {
      await expect(boot()).rejects.toThrow(/reset/);
    } finally {
      await db.query('UPDATE users SET password_hash = $2 WHERE email_normalized = lower($1)', [orgB.email, original]);
    }
  });
});
