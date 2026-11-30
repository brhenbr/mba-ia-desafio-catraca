/**
 * Razão das vagas, por gatilho **só do banco de teste**: cada inserção de ingresso grava quantas
 * vagas ficaram ocupadas (a compra tem a trava do evento) e cada mudança de status grava o instante
 * e o `due_at` da autorização. É um oráculo sem amostragem: vê todas as inserções, não 1 a cada 100 ms.
 */
import type { Queryable } from '../../src/core/types.ts';

export interface LedgerEntry {
  seq: number;
  ticketId: string;
  /** `insert` ou o novo status. */
  kind: string;
  occupied: number | null;
  /** Na mudança de status: ms entre o `due_at` e a mudança, no relógio do banco. */
  msAfterDue: number | null;
}

export async function recordSeatLedger(db: Queryable) {
  await db.query(`CREATE TABLE test_seat_ledger
      (seq serial, event_id text, ticket_id text, kind text, occupied int, ms_after_due numeric);
    CREATE FUNCTION test_seat_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      INSERT INTO test_seat_ledger (event_id, ticket_id, kind, occupied)
        SELECT NEW.event_id, NEW.id, 'insert', count(*) FROM tickets
         WHERE event_id = NEW.event_id AND status IN ('pending', 'confirmed');
      RETURN NEW;
    END $$;
    CREATE FUNCTION test_seat_status() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      INSERT INTO test_seat_ledger (event_id, ticket_id, kind, ms_after_due)
        SELECT NEW.event_id, NEW.id, NEW.status, extract(epoch FROM clock_timestamp() - a.due_at) * 1000
          FROM gateway_authorizations a WHERE a.id = NEW.authorization_id;
      RETURN NEW;
    END $$;
    CREATE TRIGGER test_seat_insert AFTER INSERT ON tickets FOR EACH ROW EXECUTE FUNCTION test_seat_insert();
    CREATE TRIGGER test_seat_status AFTER UPDATE OF status ON tickets FOR EACH ROW EXECUTE FUNCTION test_seat_status()`);

  return {
    async entries(eventId: string): Promise<LedgerEntry[]> {
      const { rows } = await db.query<{ seq: number; ticket_id: string; kind: string; occupied: number | null; ms_after_due: string | null }>(
        'SELECT * FROM test_seat_ledger WHERE event_id = $1 ORDER BY seq',
        [eventId],
      );
      return rows.map((r) => ({
        seq: r.seq,
        ticketId: r.ticket_id,
        kind: r.kind,
        occupied: r.occupied,
        msAfterDue: r.ms_after_due === null ? null : Number(r.ms_after_due),
      }));
    },
    async drop(): Promise<void> {
      await db.query(`DROP TRIGGER test_seat_insert ON tickets; DROP TRIGGER test_seat_status ON tickets;
        DROP FUNCTION test_seat_insert(); DROP FUNCTION test_seat_status(); DROP TABLE test_seat_ledger`);
    },
  };
}

/**
 * O que o razão tem de mostrar: nenhuma inserção deixa mais ocupadas que a lotação; nenhuma vaga é
 * reaberta antes do `due_at`; e toda venda além da lotação foi precedida de recusas suficientes.
 */
export function ledgerProblems(entries: LedgerEntry[], capacity: number): string[] {
  const problems: string[] = [];
  let sold = 0;
  let released = 0;
  for (const e of entries) {
    if (e.kind === 'insert') {
      sold++;
      if ((e.occupied as number) > capacity) problems.push(`venda ${sold}: ${e.occupied} ocupadas em lotação ${capacity}`);
      if (sold - released > capacity) {
        problems.push(`venda ${sold} com só ${released} recusas antes (precisava de ${sold - capacity})`);
      }
    } else if (e.kind === 'declined') {
      released++;
      if ((e.msAfterDue as number) < 0) problems.push(`vaga reaberta ${-(e.msAfterDue as number)} ms antes do due_at`);
    }
  }
  return problems;
}
