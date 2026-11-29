// F03-A02 e C9: código único entre todos os eventos, com colisão forçada pelo gerador injetado.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  auditViolations,
  buildTicketsApp,
  buyAsPartner,
  directOccupied,
  mustBuy,
  newEvent,
  type TicketsApp,
} from '../support/f03-tickets.ts';

let app: TicketsApp;
/** Fila do gerador; vazia, repete `stuck` ou, sem ele, sorteia. */
const queue: string[] = [];
let stuck: string | undefined;
let fresh = 0;

beforeAll(async () => {
  app = await buildTicketsApp({
    overrides: { codes: { next: () => queue.shift() ?? stuck ?? `LIVRE${String(fresh++).padStart(3, '0')}` } },
  });
});
afterAll(async () => {
  try {
    expect(await auditViolations(app.db)).toEqual({});
  } finally {
    await app.close();
  }
});

const rows = async () =>
  (
    await app.db.query(
      'SELECT (SELECT count(*) FROM tickets) AS t, (SELECT count(*) FROM gateway_authorizations) AS a',
    )
  ).rows[0];

describe('F03-A02 código único (C9)', () => {
  it('colisão forçada: a compra termina com outro código, uma só vaga e sem erro', async () => {
    const [a, b] = [await newEvent(app), await newEvent(app)];
    queue.push('REPETIDO', 'REPETIDO', 'OUTRO001');
    expect((await mustBuy(a.id)).code).toBe('REPETIDO');
    expect((await mustBuy(b.id)).code).toBe('OUTRO001'); // a unicidade vale entre eventos
    expect(await directOccupied(app.db, a.id)).toBe(1);
    expect(await directOccupied(app.db, b.id)).toBe(1);
  });

  it('duas compras simultâneas em eventos distintos com o mesmo código forçado concluem', async () => {
    for (let round = 0; round < 10; round++) {
      const [a, b] = [await newEvent(app), await newEvent(app)];
      const twin = `GEMEO${String(round).padStart(3, '0')}`;
      const other = `PAR${String(round).padStart(5, '0')}`;
      queue.push(twin, twin, other);
      const [first, second] = await Promise.all([mustBuy(a.id), mustBuy(b.id)]);
      expect([first.code, second.code].sort()).toEqual([twin, other].sort());
      expect(await directOccupied(app.db, a.id)).toBe(1);
      expect(await directOccupied(app.db, b.id)).toBe(1);
    }
  });

  it('quatro colisões seguidas ainda terminam; cinco desfazem a compra inteira, sem sobra', async () => {
    const event = await newEvent(app);
    queue.push('FIXO0001');
    await mustBuy(event.id);
    queue.push('FIXO0001', 'FIXO0001', 'FIXO0001', 'FIXO0001', 'FIXO0002');
    expect((await mustBuy(event.id)).code).toBe('FIXO0002');
    const before = await rows();
    stuck = 'FIXO0001';
    try {
      await expect(buyAsPartner(event.id)).rejects.toThrow(/sem código livre/);
    } finally {
      stuck = undefined;
    }
    expect(await rows()).toEqual(before); // nem ingresso, nem autorização órfã
    expect(await directOccupied(app.db, event.id)).toBe(2);
  });

  it('mutação de constraint: sem UNIQUE (code), a colisão forçada produz códigos repetidos', async () => {
    await app.db.query('ALTER TABLE tickets DROP CONSTRAINT tickets_code_key');
    try {
      const [a, b] = [await newEvent(app), await newEvent(app)];
      queue.push('MUTANTE1', 'MUTANTE1', 'MUTANTE2');
      const codes = [(await mustBuy(a.id)).code, (await mustBuy(b.id)).code];
      expect(codes).toEqual(['MUTANTE1', 'MUTANTE1']); // o teste de colisão acima falharia
      expect(await auditViolations(app.db)).toEqual({ A7: 1 }); // e a auditoria acusa
    } finally {
      queue.length = 0;
      await app.db.query("DELETE FROM tickets WHERE code = 'MUTANTE1'"); // banco descartável
      await app.db.query(
        'DELETE FROM gateway_authorizations a WHERE NOT EXISTS (SELECT 1 FROM tickets t WHERE t.authorization_id = a.id)',
      );
      await app.db.query('ALTER TABLE tickets ADD CONSTRAINT tickets_code_key UNIQUE (code)');
    }
  });
});
