// F03-A01 (limite do PRD): cada compra responde em menos de 1 s durante uma rajada de 30.
// Roda no grupo ISOLADO do vitest (vitest.config.ts): um arquivo por vez, depois do resto da suíte,
// para o limite medir o produto e não a disputa de CPU com testes alheios.
import { describe, expect, it } from 'vitest';
import { burst, fulfilled, rejected } from '../support/burst.ts';
import {
  auditViolations,
  buildTicketsApp,
  buyAsPartner,
  databaseDeadlocks,
  directOccupied,
  newEvent,
} from '../support/f03-tickets.ts';

describe('R06: resposta da compra', () => {
  it('F03-A01: cada compra responde em menos de 1 s, pendente, durante uma rajada de 30', async () => {
    const app = await buildTicketsApp();
    try {
      const event = await newEvent(app, { capacity: 30 });
      const results = await burst(30, async () => {
        const start = performance.now();
        const result = await buyAsPartner(event.id, '0003');
        return { ms: performance.now() - start, result };
      });
      expect(rejected(results)).toEqual([]);
      const timed = fulfilled(results);
      expect(timed).toHaveLength(30);
      // Antes das asserções, para o máximo aparecer também quando o limite estoura.
      console.log(`F03-A01: máximo ${Math.round(Math.max(...timed.map((t) => t.ms)))} ms em 30 compras`);
      for (const { ms, result } of timed) {
        expect(ms).toBeLessThan(1_000);
        expect(result).toMatchObject({ ok: true, value: { status: 'pending' } });
      }
      expect(await directOccupied(app.db, event.id)).toBe(30);
      expect(await auditViolations(app.db)).toEqual({});
      expect(await databaseDeadlocks(app.db), 'nenhum 40P01 no banco do teste').toBe(0);
    } finally {
      await app.close();
    }
  });
});
