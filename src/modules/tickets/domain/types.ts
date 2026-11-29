export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
export type Channel = 'storefront' | 'partner';

export interface TicketView {
  id: string;
  code: string;
  eventId: string;
  status: TicketStatus;
  checkedIn: boolean;
  paidCents: number;
  channel: Channel;
  participantId: string | null;
  createdAt: Date;
}

/** Carimbos da superfície de verificação (contratos §12). */
export interface TicketStamps extends TicketView {
  statusChangedAt: Date | null;
  authorizationId: string;
}

export interface SeatsView {
  occupied: number;
  available: number;
}

export interface TicketSummary {
  byStatus: Record<TicketStatus, number>;
  checkedInConfirmed: number;
  confirmedPaidCents: number;
  occupied: number;
}

export type PurchaseInput = (
  | { channel: 'storefront'; participantId: string }
  | { channel: 'partner'; buyerEmail: string }
) & { eventId: string; cardNumber: string };

export type PurchaseError = 'invalid_card' | 'event_not_available' | 'sold_out';

export interface PurchaseReceipt {
  ticketId: string;
  code: string;
  status: 'pending';
}

export type CheckInError = 'already_used' | 'not_confirmed' | 'ticket_not_found';
