// F07-A11 (R07): 30 compras simultâneas por HTTP real contra lotação 5, evento novo por rodada.
// Oráculo: SQL direto e amostragem do invariante durante a rajada.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { burst, fulfilled, rejected } from '../support/burst.ts';
import { auditViolations, databaseDeadlocks, directOccupied, newEvent } from '../support/f03-tickets.ts';
import { rounds } from '../support/gate-level.ts';
import { startSampler } from '../support/sampler.ts';
import { buildPartnerApp, type PartnerApp } from '../support/f07-partner.ts';

const ROUNDS = rounds({ fast: 3, full: 20 });
const BUYERS = 30;
const CAPACITY = 5;

let app: PartnerApp;
beforeAll(async () => {
  app = await buildPartnerApp();
});
afterAll(async () => {
  try {
    expect(await databaseDeadlocks(app.db), 'nenhum 40P01 no banco do teste').toBe(0);
  } finally {
    await app.close();
  }
});

describe('F07-A11: rajada pela API', () => {
  it(`${ROUNDS} rodadas: exatamente 5 respostas 202 e 25 409, sem estouro em nenhum instante`, { timeout: 300_000 }, async () => {
    for (let round = 1; round <= ROUNDS; round++) {
      const event = await newEvent(app, { capacity: CAPACITY });
      const sampler = startSampler(() => directOccupied(app.db, event.id), 5);
      const results = await burst(BUYERS, (i) => app.buy(event.id, { buyerEmail: `carga${i}@example.com` }));
      const { samples, errors } = await sampler.stop();
      expect(rejected(results), `rodada ${round}`).toEqual([]);
      const replies = fulfilled(results);

      const outcomes = replies.map((r) => (r.status === 202 ? '202' : `${r.status} ${r.text}`)).sort();
      expect(outcomes, `rodada ${round} em ${new Date().toISOString()}`).toEqual([
        ...Array(CAPACITY).fill('202'),
        ...Array(BUYERS - CAPACITY).fill('409 {"error":"sold_out"}'),
      ]);
      const accepted = replies.filter((r) => r.status === 202);
      expect(new Set(accepted.map((r) => r.json.ticketId)).size).toBe(CAPACITY);
      expect(new Set(accepted.map((r) => r.json.code)).size).toBe(CAPACITY);

      expect(errors).toEqual([]);
      expect(samples.length).toBeGreaterThan(0);
      expect(Math.max(...samples), `rodada ${round}: máximo amostrado`).toBeLessThanOrEqual(CAPACITY);
      expect(await directOccupied(app.db, event.id)).toBe(CAPACITY);
      const listed = (await app.list()).json.find((e: { id: string }) => e.id === event.id);
      expect(listed.availableSeats).toBe(0);
      expect(await auditViolations(app.db)).toEqual({});
    }
  });
});
