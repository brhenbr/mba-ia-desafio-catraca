// F03-A22 (varredura de dados, logs e respostas) e verificação estática do SQL de ingresso
// (integridade-concorrencia.md §5.2 e §5.3).
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildTicketsApp,
  card,
  forceDue,
  newEvent,
  rowsWithText,
  sleep,
  waitForStatus,
  TEST_TOKEN,
} from '../support/f03-tickets.ts';
import { withoutTimings } from '../support/log-timings.ts';

const ROOT = join(import.meta.dirname, '..', '..');

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });

describe('F03-A22: o número do cartão não fica em lugar nenhum', () => {
  it('compras por um processo real com log em debug: banco, logs e respostas só têm os 4 últimos', { timeout: 60_000 }, async () => {
    const app = await buildTicketsApp();
    try {
      const event = await newEvent(app, { capacity: 1 });
      const pan = '4000000000000001';
      const digits = '400000000000';
      const port = await freePort();
      const child = spawn(process.execPath, [join(ROOT, 'src', 'main.ts')], {
        env: { ...process.env, DATABASE_URL: app.url, PORT: String(port), CATRACA_PROFILE: 'test', LOG_LEVEL: 'debug', GATEWAY_DELAY_MS_DEFAULT: '60000' },
      });
      let logs = '';
      child.stdout.on('data', (d) => (logs += d));
      child.stderr.on('data', (d) => (logs += d));
      const responses: string[] = [];
      try {
        const base = `http://127.0.0.1:${port}`;
        for (let i = 0; ; i++) {
          if (await fetch(`${base}/healthz`).then((r) => r.ok, () => false)) break;
          if (i > 300) throw new Error(`o processo não subiu: ${logs}`);
          await sleep(100);
        }
        const post = async (body: string) => {
          const res = await fetch(`${base}/internal/tickets/purchase`, { method: 'POST', headers: { 'x-test-token': TEST_TOKEN, 'content-type': 'application/json' }, body });
          const text = await res.text();
          responses.push(`${res.status} ${text}`);
          return { status: res.status, text };
        };
        const body = (over: object) => JSON.stringify({ channel: 'partner', buyerEmail: 'segredo@example.com', eventId: event.id, cardNumber: pan, ...over });
        const accepted = await post(body({}));
        expect(accepted.status).toBe(202);
        expect((await post(body({}))).status).toBe(409); // esgotado
        expect((await post(body({ eventId: 'evt_naoexiste0' }))).status).toBe(404);
        expect((await post(body({ cardNumber: `${pan}9` }))).status).toBe(422);
        expect((await post(body({ channel: 'x' }))).status).toBe(422);
        expect((await post(`{"cardNumber":"${pan}"`)).status).toBe(400);
        expect((await post(body({ channel: 'storefront', buyerEmail: undefined, participantId: 'usr_fantasma00', eventId: (await newEvent(app)).id }))).status).toBe(422);
        const ticketId = (JSON.parse(accepted.text) as { ticketId: string }).ticketId;
        const view = await fetch(`${base}/internal/tickets/${ticketId}`, { headers: { 'x-test-token': TEST_TOKEN } });
        responses.push(await view.text());
        await forceDue(app.db, ticketId);
        await waitForStatus(app.db, ticketId, 'confirmed');
      } finally {
        child.kill('SIGTERM');
        await new Promise((r) => child.once('exit', r));
      }
      expect(logs.length).toBeGreaterThan(0);
      expect(withoutTimings(logs)).not.toContain(digits);
      expect(logs).not.toContain('segredo@example.com');
      expect(responses.join('\n')).not.toContain(digits);
      expect(await rowsWithText(app.db, digits)).toEqual([]);
      expect(await rowsWithText(app.db, '[0-9]{16}')).toEqual([]);
      expect((await app.db.query('SELECT last4 FROM gateway_authorizations')).rows).toEqual([{ last4: '0001' }]);
      expect(card('0001')).toBe(pan);
    } finally {
      await app.close();
    }
  });

  it('esquema: as colunas de texto de tickets são só as aprovadas (coluna nova exige entrar na lista)', async () => {
    const app = await buildTicketsApp();
    try {
      const { rows } = await app.db.query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns
          WHERE table_name = 'tickets' AND data_type IN ('text','character varying','character') ORDER BY column_name`,
      );
      expect(rows.map((r) => r.column_name)).toEqual(['authorization_id', 'buyer_email', 'channel', 'code', 'event_id', 'id', 'participant_id', 'status']);
    } finally {
      await app.close();
    }
  });
});

/** Fontes de produção (sem testes). */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.(ts|sql)$/.test(entry) && !entry.endsWith('.test.ts') ? [full] : [];
  });
}

const stripComments = (text: string) => text.replace(/--[^\n]*|^\s*\/\/[^\n]*|\/\*[\s\S]*?\*\//gm, '');

/** Cada `UPDATE tickets ...` até o fim do literal ou da instrução, dividido em SET e WHERE. */
export function ticketUpdates(source: string) {
  return [...stripComments(source).matchAll(/\bUPDATE\s+tickets\b([^`;]*)/gi)].map((m) => {
    const [set = '', where = ''] = (m[1] as string).split(/\bWHERE\b/i);
    return { set, where, text: m[0] };
  });
}

export function sqlProblems(source: string): string[] {
  const problems: string[] = [];
  for (const { set, where, text } of ticketUpdates(source)) {
    if (/\b(paid_cents|code|event_id|authorization_id)\s*=/.test(set)) problems.push(`altera coluna imutável: ${text}`);
    if (/\bstatus\s*=/.test(set) && !/\bstatus\s*(=|IN\b)/i.test(where)) problems.push(`muda status sem filtrar a origem: ${text}`);
    if (/\bchecked_in\s*=/.test(set) && !/\bNOT\s+checked_in\b/i.test(where)) problems.push(`marca sem NOT checked_in: ${text}`);
  }
  const clean = stripComments(source);
  if (/\bchecked_in\s*=\s*false\b/i.test(clean)) problems.push('grava checked_in = false');
  if (/\b(DELETE\s+FROM|TRUNCATE(\s+TABLE)?)\s+(tickets|events|users|gateway_authorizations)\b/i.test(clean)) {
    problems.push('apaga linha de domínio');
  }
  return problems;
}

describe('verificação estática do SQL (I3, I4, I5)', () => {
  it('o código de produção não viola as regras', () => {
    const files = sources(join(ROOT, 'src'));
    const found = files.flatMap((f) => sqlProblems(readFileSync(f, 'utf8')).map((p) => `${f}: ${p}`));
    expect(found).toEqual([]);
    const updates = files.flatMap((f) => ticketUpdates(readFileSync(f, 'utf8')));
    expect(updates.length, 'a varredura encontrou os UPDATE de produção').toBeGreaterThanOrEqual(3);
  });

  it.each([
    "UPDATE tickets SET status = $2 WHERE id = $1",
    "UPDATE tickets SET paid_cents = 1 WHERE id = $1 AND status = 'pending'",
    "UPDATE tickets SET code = $2 WHERE id = $1",
    "UPDATE tickets SET checked_in = true WHERE id = $1",
    "UPDATE tickets SET checked_in = false WHERE NOT checked_in",
    'DELETE FROM tickets WHERE id = $1',
    'TRUNCATE tickets',
  ])('o verificador acusa: %s', (sql) => {
    expect(sqlProblems(sql)).not.toEqual([]);
  });
});
