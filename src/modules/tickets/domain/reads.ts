// Leituras de F03. Cada uma é uma instrução (um só instantâneo), sem trava.
import type { Queryable, Tx } from '../../../core/types.ts';
import type { EventState } from '../../events/api.ts';
import { isDbText, seatsOf } from './rules.ts';
import type { SeatsView, TicketStamps, TicketSummary, TicketView } from './types.ts';

interface TicketRow {
  id: string;
  code: string;
  event_id: string;
  status: TicketView['status'];
  checked_in: boolean;
  paid_cents: number;
  channel: TicketView['channel'];
  participant_id: string | null;
  created_at: Date;
  status_changed_at: Date | null;
  authorization_id: string;
}

const COLUMNS = `id, code, event_id, status, checked_in, paid_cents, channel, participant_id,
  created_at, status_changed_at, authorization_id`;

function toView(row: TicketRow): TicketView {
  return {
    id: row.id,
    code: row.code,
    eventId: row.event_id,
    status: row.status,
    checkedIn: row.checked_in,
    paidCents: Number(row.paid_cents),
    channel: row.channel,
    participantId: row.participant_id,
    createdAt: row.created_at,
  };
}

function toStamps(row: TicketRow): TicketStamps {
  return { ...toView(row), statusChangedAt: row.status_changed_at, authorizationId: row.authorization_id };
}

/** Vagas ocupadas de um evento: pendentes mais confirmados (R05). */
export async function countOccupied(db: Queryable, eventId: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*) AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
  return Number(rows[0]?.n ?? 0);
}

export async function readSeats(
  db: Queryable,
  events: Array<{ id: string; capacity: number; state: EventState }>,
): Promise<Map<string, SeatsView>> {
  const occupied = new Map<string, number>();
  const ids = events.map((e) => e.id).filter(isDbText);
  if (ids.length > 0) {
    const { rows } = await db.query<{ event_id: string; n: number }>(
      `SELECT event_id, count(*) AS n FROM tickets
        WHERE event_id = ANY($1::text[]) AND status IN ('pending', 'confirmed')
        GROUP BY event_id`,
      [ids],
    );
    for (const row of rows) occupied.set(row.event_id, Number(row.n));
  }
  return new Map(
    events.map((e) => {
      const n = occupied.get(e.id) ?? 0;
      return [e.id, { occupied: n, available: seatsOf(e.capacity, e.state, n) }];
    }),
  );
}

export async function readTicket(db: Queryable, ticketId: string): Promise<TicketStamps | null> {
  if (!isDbText(ticketId)) return null;
  const { rows } = await db.query<TicketRow>(`SELECT ${COLUMNS} FROM tickets WHERE id = $1`, [ticketId]);
  return rows[0] ? toStamps(rows[0]) : null;
}

/** `null`: código inexistente ou de outro evento. */
export async function readByCode(db: Queryable, eventId: string, code: string): Promise<TicketStamps | null> {
  if (!isDbText(eventId) || !isDbText(code)) return null;
  const { rows } = await db.query<TicketRow>(
    `SELECT ${COLUMNS} FROM tickets WHERE code = $1 AND event_id = $2`,
    [code, eventId],
  );
  return rows[0] ? toStamps(rows[0]) : null;
}

export async function readByEvent(db: Queryable, eventId: string): Promise<TicketStamps[]> {
  if (!isDbText(eventId)) return [];
  const { rows } = await db.query<TicketRow>(
    `SELECT ${COLUMNS} FROM tickets WHERE event_id = $1 ORDER BY created_at, id`,
    [eventId],
  );
  return rows.map(toStamps);
}

/** Vínculo por conta, nunca por e-mail (F03-A23). Mais recentes primeiro. */
export async function readByParticipant(db: Queryable, participantId: string): Promise<TicketView[]> {
  if (!isDbText(participantId)) return [];
  const { rows } = await db.query<TicketRow>(
    `SELECT ${COLUMNS} FROM tickets WHERE participant_id = $1 ORDER BY created_at DESC, id`,
    [participantId],
  );
  return rows.map(toView);
}

/** Todos os números do painel em UMA instrução (F03-A20). */
export async function readSummary(db: Tx, eventId: string): Promise<TicketSummary> {
  const { rows } = await db.query<Record<string, number>>(
    `SELECT count(*) FILTER (WHERE status = 'pending')                      AS pending,
            count(*) FILTER (WHERE status = 'confirmed')                    AS confirmed,
            count(*) FILTER (WHERE status = 'declined')                     AS declined,
            count(*) FILTER (WHERE status = 'cancelled')                    AS cancelled,
            count(*) FILTER (WHERE status = 'refunded')                     AS refunded,
            count(*) FILTER (WHERE status = 'confirmed' AND checked_in)     AS checked_in,
            COALESCE(sum(paid_cents) FILTER (WHERE status = 'confirmed'), 0) AS paid
       FROM tickets WHERE event_id = $1`,
    [isDbText(eventId) ? eventId : ''],
  );
  const row = rows[0] as Record<string, number>;
  const n = (key: string) => Number(row[key]);
  return {
    byStatus: {
      pending: n('pending'),
      confirmed: n('confirmed'),
      declined: n('declined'),
      cancelled: n('cancelled'),
      refunded: n('refunded'),
    },
    checkedInConfirmed: n('checked_in'),
    confirmedPaidCents: n('paid'),
    occupied: n('pending') + n('confirmed'),
  };
}
