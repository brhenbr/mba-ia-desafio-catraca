import type { Env } from '../../src/core/config.ts';

/** Ambiente para `buildApp` em processo: banco de teste, perfil e variáveis extras. */
export function appEnv(extra: Env = {}): Env {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL não definida (rode ./catraca gates)');
  return { DATABASE_URL: databaseUrl, LOG_LEVEL: 'silent', ...extra };
}

export const databaseUrl = (): string => appEnv().DATABASE_URL as string;
