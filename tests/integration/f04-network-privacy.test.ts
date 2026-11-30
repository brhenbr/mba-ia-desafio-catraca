// F04-A09 (sem rede externa) e F04-A08 com processo real: morte do processo e logs sem o cartão.
import { spawn, type ChildProcess } from 'node:child_process';
import dns from 'node:dns';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/core/app.ts';
import type { Tx } from '../../src/core/types.ts';
import { authorize, resultsFor } from '../../src/modules/gateway/api.ts';
import { appEnv, databaseUrl } from '../support/app-env.ts';
import { cardEnding, sleep, TEST_TOKEN, waitForOutcome, wallTimeOf } from '../support/f04-gateway.ts';
import { walkTs } from '../support/imports.ts';
import { withoutTimings } from '../support/log-timings.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const MODULE_DIR = join(ROOT, 'src', 'modules', 'gateway');

/** Destino de uma chamada a `net.Socket.prototype.connect`, em qualquer das suas assinaturas. */
function target(args: unknown[]): string {
  const first = Array.isArray(args[0]) ? (args[0] as unknown[])[0] : args[0];
  if (typeof first === 'object' && first !== null) {
    const o = first as { host?: string; port?: number; path?: string };
    return o.path ?? `${o.host ?? 'localhost'}:${o.port}`;
  }
  if (typeof first === 'number') return `${typeof args[1] === 'string' ? args[1] : 'localhost'}:${first}`;
  return String(first);
}

function watchNetwork() {
  const connect = vi.spyOn(net.Socket.prototype, 'connect');
  const lookup = vi.spyOn(dns, 'lookup');
  const lookupPromise = vi.spyOn(dns.promises, 'lookup');
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  return {
    targets: () => connect.mock.calls.map((c) => target(c as unknown[])),
    hosts: () => [...lookup.mock.calls, ...lookupPromise.mock.calls].map((c) => String((c as unknown[])[0])),
    fetches: () => fetchSpy.mock.calls.length,
  };
}

describe('F04-A09: o gateway não chama a rede', () => {
  afterEach(() => vi.restoreAllMocks());

  it('controle: o observador enxerga uma conexão de socket', async () => {
    const seen = watchNetwork();
    await new Promise<void>((resolve) => {
      const socket = net.connect({ host: '127.0.0.1', port: 9 });
      socket.on('error', () => resolve());
      socket.on('connect', () => resolve());
    });
    expect(seen.targets()).toEqual(['127.0.0.1:9']);
  });

  it('authorize e resultsFor só usam a transação recebida: nenhum socket, DNS ou fetch', async () => {
    const queries: string[] = [];
    const tx: Tx = {
      async query(sql) {
        queries.push(sql);
        return { rows: [], rowCount: 0 };
      },
    };
    const seen = watchNetwork();
    for (const last4 of ['0001', '0002', '0003', '0004', '0000']) {
      expect((await authorize(tx, cardEnding(last4))).ok).toBe(true);
    }
    await resultsFor(['gwa_0000000000'], tx);
    expect(queries).toHaveLength(6);
    expect(seen.targets()).toEqual([]);
    expect(seen.hosts()).toEqual([]);
    expect(seen.fetches()).toBe(0);
  });

  it('com o app no modo padrão, autorizar só conecta ao banco do compose', async () => {
    const db = new URL(databaseUrl());
    const seen = watchNetwork();
    const built = await buildApp({ env: appEnv(), logger: false });
    try {
      const { createDb } = await import('../../src/core/db.ts');
      const pool = createDb(databaseUrl(), { max: 2 });
      const created = await pool.tx((tx) => authorize(tx, cardEnding('0001')));
      if (!created.ok) throw new Error(created.error);
      await resultsFor([created.value.authorizationId]);
      await pool.close();
    } finally {
      await built.close();
    }
    expect(seen.targets().length).toBeGreaterThan(0);
    expect(new Set(seen.targets())).toEqual(new Set([`${db.hostname}:${db.port || 5432}`]));
    for (const host of seen.hosts()) expect(host).toBe(db.hostname);
    expect(seen.fetches()).toBe(0);
  });

  it('os fontes do módulo não importam bibliotecas de rede nem usam fetch', () => {
    const files = walkTs(MODULE_DIR).filter((f) => !f.endsWith('.test.ts'));
    expect(files.length).toBeGreaterThan(4);
    const forbidden =
      /['"](node:)?(net|tls|http|https|http2|dns|dgram|child_process)(\/[a-z]+)?['"]|\bfetch\s*\(|\bWebSocket\b|\bundici\b/;
    for (const file of files) {
      expect(forbidden.test(readFileSync(file, 'utf8')), relative(ROOT, file)).toBe(false);
    }
  });
});

describe('F04-A08 com processo real: o processo morre e o cartão não aparece nos logs', () => {
  const CARD = '4999123456780003';
  let output = '';
  let child: ChildProcess | undefined;

  async function start(port: number, extra: Record<string, string>): Promise<ChildProcess> {
    const proc = spawn(process.execPath, ['src/main.ts'], {
      cwd: ROOT,
      env: {
        PATH: process.env.PATH ?? '',
        DATABASE_URL: databaseUrl(),
        CATRACA_PROFILE: 'test',
        LOG_LEVEL: 'trace',
        PORT: String(port),
        ...extra,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    proc.stdout?.on('data', (d) => (output += d));
    proc.stderr?.on('data', (d) => (output += d));
    for (let i = 0; i < 300; i++) {
      if (proc.exitCode !== null) break;
      const ok = await fetch(`http://127.0.0.1:${port}/healthz`).then(
        (r) => r.ok,
        () => false,
      );
      if (ok) return proc;
      await sleep(100);
    }
    proc.kill('SIGKILL');
    throw new Error(`o app não subiu:\n${output}`);
  }

  async function kill(proc: ChildProcess): Promise<void> {
    if (proc.exitCode !== null || proc.signalCode !== null) return;
    const exited = new Promise((resolve) => proc.once('exit', resolve));
    proc.kill('SIGKILL');
    await exited;
  }

  afterEach(async () => {
    if (child) await kill(child);
  });

  it('após SIGKILL o resultado é o mesmo, no instante original; logs sem o número', async () => {
    const port = 21_000 + (process.pid % 20_000);
    const base = `http://127.0.0.1:${port}/internal/gateway`;
    const headers = { 'x-test-token': TEST_TOKEN };
    const json = async (path: string, init: RequestInit = {}) => {
      const res = await fetch(base + path, { ...init, headers: { ...headers, ...init.headers } });
      return { status: res.status, text: await res.text() };
    };
    const post = (cardNumber: string) =>
      json('/authorize', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cardNumber }),
      });

    child = await start(port, { GATEWAY_DELAY_MS_0003: '4000' });
    const created = await post(CARD);
    expect(created.status).toBe(200);
    const id = JSON.parse(created.text).authorizationId as string;
    const rejected = await post(`${CARD}9`);
    expect(rejected.status).toBe(422);
    expect(rejected.text).not.toContain(CARD);
    const before = (await json(`/authorizations/${id}`)).text;
    expect((await json(`/results?ids=${id}`)).text).toBe('{"results":{}}');
    await kill(child);

    child = await start(port, { GATEWAY_DELAY_MS_0003: '60000' });
    expect((await json(`/authorizations/${id}`)).text).toBe(before);
    const measured = await waitForOutcome(
      async () => JSON.parse((await json(`/results?ids=${id}`)).text).results[id] as string | undefined,
      { timeoutMs: 10_000 },
    );
    expect(measured.outcome).toBe('approved');
    const { dueAt } = JSON.parse(before) as { dueAt: string };
    expect(await wallTimeOf(performance.now())).toBeGreaterThanOrEqual(Date.parse(dueAt) - 5);
    await kill(child);

    // Os logs existem (requisições registradas) e não trazem o número, nem sem o final.
    expect(output).toContain('/internal/gateway/authorize');
    expect(withoutTimings(output)).not.toContain(CARD.slice(0, 12));
    expect(before).not.toContain(CARD.slice(0, 12));
  });
});
