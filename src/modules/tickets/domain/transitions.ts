// Todas as mudanças de um ingresso já criado (estados.md §2). Cada uma é um UPDATE que só vale a
// partir do estado esperado: 0 linhas afetadas significa "outro já decidiu".
import type { Result, Tx } from '../../../core/types.ts';
import { isDbText } from './rules.ts';
import type { CheckInError } from './types.ts';

export type Resolution = 'confirmed' | 'declined';

/** Resposta do gateway: só vale em ingresso pendente; repetida ou contraditória é no-op (F03-A21). */
export async function applyResolution(tx: Tx, ticketId: string, status: Resolution): Promise<boolean> {
  const res = await tx.query(
    `UPDATE tickets SET status = $2, status_changed_at = clock_timestamp()
      WHERE id = $1 AND status = 'pending'`,
    [ticketId, status],
  );
  return res.rowCount === 1;
}

/** Efeito do cancelamento do evento (ADR 0003): uma instrução. `checked_in` não é tocado. */
export async function cancelOpenTickets(tx: Tx, eventId: string): Promise<void> {
  await tx.query(
    `UPDATE tickets
        SET status = CASE status WHEN 'pending' THEN 'cancelled' ELSE 'refunded' END,
            status_changed_at = clock_timestamp()
      WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
}

/** Check-in de uso único (F03-A17, A18, A25). */
export async function checkInTicket(
  db: Tx,
  eventId: string,
  ticketId: string,
): Promise<Result<{ ticketId: string }, CheckInError>> {
  if (!isDbText(eventId) || !isDbText(ticketId)) return { ok: false, error: 'ticket_not_found' };
  const updated = await db.query(
    `UPDATE tickets SET checked_in = true, checked_in_at = clock_timestamp()
      WHERE id = $1 AND event_id = $2 AND status = 'confirmed' AND NOT checked_in`,
    [ticketId, eventId],
  );
  if (updated.rowCount === 1) return { ok: true, value: { ticketId } };
  // Só para explicar a recusa: a decisão já foi tomada pelo UPDATE.
  const { rows } = await db.query<{ status: string; checked_in: boolean }>(
    'SELECT status, checked_in FROM tickets WHERE id = $1 AND event_id = $2',
    [ticketId, eventId],
  );
  const row = rows[0];
  if (!row) return { ok: false, error: 'ticket_not_found' };
  return { ok: false, error: row.checked_in && row.status === 'confirmed' ? 'already_used' : 'not_confirmed' };
}
