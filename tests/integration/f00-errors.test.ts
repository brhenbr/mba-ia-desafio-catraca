// UAT-02 e UAT-03. Os erros vêm do Postgres de verdade, sem esperar prazo: uma visão no lugar de
// `tickets` levanta o SQLSTATE pedido, com `DETAIL` sensível, em toda tela que lê ingressos.
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/core/app.ts';
import { readDemoCredentials } from '../../src/core/config.ts';
import { appEnv } from '../support/app-env.ts';
import { buildTicketsApp, newEvent, sleep } from '../support/f03-tickets.ts';
import { withoutTimings } from '../support/log-timings.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const CARD = '4000000000000001';
const EMAIL = 'comprador-secreto@example.com';

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });

describe('UAT-03: no processo real, perfil padrão, nenhuma tela mostra o erro do banco', () => {
  it('503 para prazo do banco e 500 para o resto; o log tem o código e não tem o dado', { timeout: 60_000 }, async () => {
    const app = await buildTicketsApp();
    try {
      const event = await newEvent(app);
      await app.stop();
      for (const sql of [
        'ALTER TABLE tickets RENAME TO tickets_real',
        'CREATE TABLE fault (code text NOT NULL)',
        "INSERT INTO fault VALUES ('55P03')",
        `CREATE FUNCTION broken_tickets() RETURNS SETOF tickets_real LANGUAGE plpgsql AS $$
         BEGIN
           RAISE EXCEPTION USING ERRCODE = (SELECT code FROM fault),
             MESSAGE = 'canceling statement due to lock timeout',
             DETAIL = 'Key (card, email)=(${CARD}, ${EMAIL})';
         END $$`,
        'CREATE VIEW tickets AS SELECT * FROM broken_tickets()',
      ]) {
        await app.db.query(sql);
      }

      const port = await freePort();
      const child = spawn(process.execPath, [join(ROOT, 'src', 'main.ts')], {
        env: { ...process.env, DATABASE_URL: app.url, PORT: String(port), CATRACA_PROFILE: 'default', LOG_LEVEL: 'info' },
      });
      let logs = '';
      child.stdout.on('data', (d) => (logs += d));
      child.stderr.on('data', (d) => (logs += d));
      try {
        const base = `http://127.0.0.1:${port}`;
        for (let i = 0; ; i++) {
          if (await fetch(`${base}/healthz`).then((r) => r.ok, () => false)) break;
          if (i > 300) throw new Error(`o processo não subiu: ${logs}`);
          await sleep(100);
        }
        const signIn = async ({ email, password }: { email: string; password: string }) => {
          const res = await fetch(`${base}/login`, {
            method: 'POST',
            redirect: 'manual',
            headers: { origin: base },
            body: new URLSearchParams({ email, password }),
          });
          expect(res.status).toBe(303);
          return String(res.headers.get('set-cookie')).split(';')[0] as string;
        };
        const { organizers, participant } = readDemoCredentials();
        const owner = await signIn(organizers[0] as { email: string; password: string });
        const buyer = await signIn(participant);
        const screens: Array<[string, string]> = [
          ['/', ''],
          [`/events/${event.id}`, ''],
          ['/my-tickets', buyer],
          [`/manage/events/${event.id}`, owner],
        ];

        for (const [code, status, title] of [
          ['55P03', 503, 'Serviço ocupado'],
          ['57014', 503, 'Serviço ocupado'],
          ['23505', 500, 'Erro inesperado'],
        ] as const) {
          await app.db.query('UPDATE fault SET code = $1', [code]);
          for (const [path, cookie] of screens) {
            const res = await fetch(`${base}${path}`, { redirect: 'manual', headers: { cookie } });
            const body = await res.text();
            expect(res.status, `${code} ${path}`).toBe(status);
            expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
            expect(body).toContain(`<h1>${title}</h1>`);
            expect(body).not.toMatch(/55P03|57014|23505|canceling|lock timeout|tickets|SELECT|\bat \/|4000000000|secreto/);
          }
        }
      } finally {
        child.kill('SIGTERM');
        await new Promise((r) => child.once('exit', r));
      }
      for (const code of ['55P03', '57014', '23505']) expect(logs).toContain(`"code":"${code}"`);
      expect(logs).toContain('"route":"/my-tickets"');
      for (const secret of [CARD, EMAIL, '"detail"', readDemoCredentials().participant.password]) {
        expect(withoutTimings(logs), secret).not.toContain(secret);
      }
    } finally {
      await app.close();
    }
  });
});

describe('UAT-03: byte nulo em /internal (perfil de teste)', () => {
  it('o erro do banco vira 500 genérico em JSON', async () => {
    const built = await buildApp({ env: appEnv({ CATRACA_PROFILE: 'test' }), logger: false });
    try {
      const headers = { 'x-test-token': 'catraca-test-token' };
      const requests = [
        { method: 'POST' as const, url: '/internal/accounts/register', payload: { name: 'a\u0000', email: 'nulo@example.com', password: 'senha-boa-123' } },
        { method: 'POST' as const, url: '/internal/accounts/login', payload: { email: 'a\u0000@example.com', password: 'senha-boa-123' } },
        { method: 'GET' as const, url: '/internal/gateway/results?ids=%00' },
        { method: 'GET' as const, url: '/internal/gateway/authorizations/%00' },
        { method: 'GET' as const, url: '/internal/audit/event/%00' },
        { method: 'GET' as const, url: '/internal/events/%00' },
      ];
      for (const request of requests) {
        const res = await built.app.inject({ ...request, headers });
        expect(res.statusCode, request.url).toBe(500);
        expect(res.json(), request.url).toEqual({ error: 'internal_error' });
      }
    } finally {
      await built.close();
    }
  });
});

describe('UAT-02: os cartões do roteiro do avaliador têm 16 dígitos', () => {
  const guide = readFileSync(join(ROOT, 'docs', 'testes', 'fluxo-avaliador.md'), 'utf8');

  it('card() do roteiro, executada como escrita, gera os quatro cartões do gateway', () => {
    const definition = /^card\(\).*$/m.exec(guide)?.[0];
    expect(definition).toBeDefined();
    const out = execFileSync('sh', ['-c', `${definition}\nfor f in 0001 0002 0003 0004; do card $f; done`], { encoding: 'utf8' });
    expect(out.trim().split('\n')).toEqual([1, 2, 3, 4].map((n) => `400000000000000${n}`));
  });

  it('todo cartão escrito no roteiro tem 16 dígitos e toda chamada de card usa um final de 4', () => {
    // `400000000000$1` é o prefixo dentro de `card()`, não um cartão.
    const literals = guide.match(/\b40{6,}\d*\b(?!\$)/g) ?? [];
    expect(literals.length).toBeGreaterThan(0);
    for (const number of literals) expect(number).toMatch(/^\d{16}$/);
    const calls = [...guide.matchAll(/(?:\$\(card |`card )(\d+)/g)].map((m) => m[1] as string);
    expect(calls.length).toBeGreaterThan(5);
    for (const final of calls) expect(final).toMatch(/^\d{4}$/);
  });
});
