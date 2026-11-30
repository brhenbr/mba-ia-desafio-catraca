// ADR 0006 na superfície de parceiro: com o processo real e log em debug, nem o cartão nem o
// e-mail do comprador aparecem em log ou resposta, em nenhum dos desfechos.
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildTicketsApp, newEvent, rowsWithText, sleep } from '../support/f03-tickets.ts';
import { PARTNER_KEY, purchaseBody } from '../support/f07-partner.ts';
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

describe('F07: cartão e e-mail não vazam', () => {
  it('202, 409, 404, 422, JSON quebrado e 401: logs e respostas limpos', { timeout: 60_000 }, async () => {
    const app = await buildTicketsApp();
    try {
      const event = await newEvent(app, { capacity: 1 });
      const digits = '400000000000';
      const email = 'segredo-f07@example.com';
      const port = await freePort();
      const child = spawn(process.execPath, [join(ROOT, 'src', 'main.ts')], {
        env: { ...process.env, DATABASE_URL: app.url, PORT: String(port), CATRACA_PROFILE: 'default', LOG_LEVEL: 'debug' },
      });
      let logs = '';
      child.stdout.on('data', (d) => (logs += d));
      child.stderr.on('data', (d) => (logs += d));
      const responses: string[] = [];
      const statuses: number[] = [];
      try {
        const base = `http://127.0.0.1:${port}`;
        for (let i = 0; ; i++) {
          if (await fetch(`${base}/healthz`).then((r) => r.ok, () => false)) break;
          if (i > 300) throw new Error(`o processo não subiu: ${logs}`);
          await sleep(100);
        }
        const post = async (eventId: string, body: string, key = PARTNER_KEY) => {
          const res = await fetch(`${base}/api/partner/events/${eventId}/purchases`, {
            method: 'POST',
            headers: { 'x-api-key': key, 'content-type': 'application/json' },
            body,
          });
          statuses.push(res.status);
          responses.push(await res.text());
        };
        const body = purchaseBody({ buyerEmail: email });
        await post(event.id, body);
        await post(event.id, body);
        await post('evt_naoexiste0', body);
        await post(event.id, purchaseBody({ buyerEmail: email, cardNumber: '40000000000000011' }));
        await post(event.id, purchaseBody({ buyerEmail: `${email} ` }));
        // JSON quebrado logo depois do cartão e do e-mail: a mensagem do leitor citaria o trecho.
        await post(event.id, `{"buyerEmail":"${email}","cardNumber":${digits}0001x}`);
        await post(event.id, `${email} ${digits}0001`);
        await post(event.id, body, 'errada');
      } finally {
        child.kill('SIGTERM');
        await new Promise((r) => child.once('exit', r));
      }
      expect(statuses).toEqual([202, 409, 404, 422, 422, 422, 422, 401]);
      expect(logs).toContain('/api/partner/events/');
      expect(withoutTimings(logs)).not.toContain(digits);
      expect(logs).not.toContain(email);
      for (const secret of [digits, email]) {
        expect(responses.join('\n')).not.toContain(secret);
      }
      expect(await rowsWithText(app.db, digits)).toEqual([]);
    } finally {
      await app.close();
    }
  });
});
