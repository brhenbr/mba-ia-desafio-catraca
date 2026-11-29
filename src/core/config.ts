import { readFileSync } from 'node:fs';
import { z } from 'zod';

const credentialSchema = z.object({
  name: z.string().min(1),
  email: z.string().min(3),
  password: z.string().min(8),
});

export const demoCredentialsSchema = z.object({
  organizers: z.array(credentialSchema).length(2),
  participant: credentialSchema,
  partnerApiKey: z.string().min(8),
});

export type DemoCredentials = z.infer<typeof demoCredentialsSchema>;

export type Profile = 'default' | 'test';
export type GateLevel = 'fast' | 'full';

export interface Config {
  profile: Profile;
  port: number;
  databaseUrl: string;
  /** Deslocamento fixo de entrada e saída (ADR 0009). */
  utcOffset: string;
  logLevel: string;
  partnerApiKey: string;
  credentials: DemoCredentials;
  /** Só no perfil de teste; no padrão é `undefined`. */
  testToken: string | undefined;
  /** Só no perfil de teste; no padrão é vazio. Chave: final do cartão (4 dígitos) ou `DEFAULT`. */
  gatewayDelaysMs: Record<string, number>;
  /** Só no perfil de teste; no padrão é sempre `full`. */
  gateLevel: GateLevel;
}

export type Env = Record<string, string | undefined>;

export const CREDENTIALS_PATH = new URL('../../config/demo-credentials.json', import.meta.url);

export function readDemoCredentials(): DemoCredentials {
  return demoCredentialsSchema.parse(JSON.parse(readFileSync(CREDENTIALS_PATH, 'utf8')));
}

const DELAY_KEY = /^GATEWAY_DELAY_MS_(\d{4}|DEFAULT)$/;

/**
 * Único ponto de leitura de variáveis de ambiente (ADR 0007).
 * Variáveis de teste só valem com CATRACA_PROFILE=test; fora dele são ignoradas.
 */
export function loadConfig(env: Env = process.env, overrides: Partial<Config> = {}): Config {
  const rawProfile = env.CATRACA_PROFILE ?? 'default';
  if (rawProfile !== 'default' && rawProfile !== 'test') {
    throw new Error(`CATRACA_PROFILE inválido: "${rawProfile}" (use default ou test)`);
  }
  const profile: Profile = rawProfile;
  const credentials = readDemoCredentials();

  const gatewayDelaysMs: Record<string, number> = {};
  let testToken: string | undefined;
  let gateLevel: GateLevel = 'full';

  if (profile === 'test') {
    testToken = env.CATRACA_TEST_TOKEN || 'catraca-test-token';
    gateLevel = env.CATRACA_GATE_LEVEL === 'fast' ? 'fast' : 'full';
    for (const [key, value] of Object.entries(env)) {
      const match = DELAY_KEY.exec(key);
      if (!match || value === undefined || value === '') continue;
      const ms = Number(value);
      if (!Number.isInteger(ms) || ms < 0 || ms > 60_000) {
        throw new Error(`${key} inválida: "${value}" (inteiro de 0 a 60000 ms)`);
      }
      gatewayDelaysMs[match[1] as string] = ms;
    }
  }

  const port = Number(env.PORT ?? 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT inválida: "${env.PORT}"`);
  }

  return {
    profile,
    port,
    databaseUrl: env.DATABASE_URL ?? 'postgres://catraca:catraca@localhost:5432/catraca',
    utcOffset: env.CATRACA_UTC_OFFSET ?? '-03:00',
    logLevel: env.LOG_LEVEL ?? 'info',
    partnerApiKey: credentials.partnerApiKey,
    credentials,
    testToken,
    gatewayDelaysMs,
    gateLevel,
    ...overrides,
  };
}
