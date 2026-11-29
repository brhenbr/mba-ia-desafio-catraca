import pg from 'pg';

/**
 * Recria o banco `catraca_test` do zero a cada execução dos gates (modelo físico §9).
 * Nunca toca o banco do produto: `DATABASE_URL` dos testes aponta para `catraca_test`
 * e o administrativo só é usado para DROP/CREATE DATABASE.
 */
export default async function setup(): Promise<void> {
  const testUrl = process.env.DATABASE_URL;
  const adminUrl = process.env.ADMIN_DATABASE_URL;
  if (!testUrl || !adminUrl) {
    throw new Error('DATABASE_URL e ADMIN_DATABASE_URL são obrigatórias (use ./catraca gates)');
  }
  const dbName = new URL(testUrl).pathname.slice(1);
  if (dbName !== 'catraca_test') {
    throw new Error(`os testes só rodam em catraca_test, não em "${dbName}"`);
  }
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    await admin.query('DROP DATABASE IF EXISTS catraca_test WITH (FORCE)');
    await admin.query('CREATE DATABASE catraca_test');
  } finally {
    await admin.end();
  }
}
