// Compra (R06, R07, R09): a única operação que aumenta a ocupação.
import { publicId } from '../../../core/codes.ts';
import type { CodeGenerator, Db, Result, Tx } from '../../../core/types.ts';
import { lockEvent } from '../../events/api.ts';
import { authorize } from '../../gateway/api.ts';
import { countOccupied } from './reads.ts';
import { buyerColumns, isCardNumber, isDbText, withOneRetry, type BuyerColumns } from './rules.ts';
import type { PurchaseError, PurchaseInput, PurchaseReceipt } from './types.ts';

/** Tentativas de código antes de desistir da compra inteira (R09). */
const CODE_ATTEMPTS = 5;

export interface PurchaseDeps {
  db: Db;
  codes: CodeGenerator;
}

type PurchaseResult = Result<PurchaseReceipt, PurchaseError>;

export async function purchaseTicket(deps: PurchaseDeps, input: PurchaseInput): Promise<PurchaseResult> {
  // Antes de qualquer consulta (F03-A11).
  if (!isCardNumber(input.cardNumber)) return { ok: false, error: 'invalid_card' };
  const buyer = buyerColumns(input);
  if (!isDbText(input.eventId)) return { ok: false, error: 'event_not_available' };
  // A resposta só sai depois do COMMIT: a leitura seguinte já enxerga a vaga (F03-A24).
  return withOneRetry(() => deps.db.tx((tx) => reserveSeat(tx, deps.codes, input, buyer)));
}

async function reserveSeat(
  tx: Tx,
  codes: CodeGenerator,
  input: PurchaseInput,
  buyer: BuyerColumns,
): Promise<PurchaseResult> {
  // 1. Trava do evento ANTES de contar: é o que serializa as compras (ADR 0002, R07).
  const event = await lockEvent(tx, input.eventId);
  if (!event || event.state !== 'published') return { ok: false, error: 'event_not_available' };
  // 2. Contagem em instrução própria: em READ COMMITTED enxerga o que commitou antes da trava.
  if ((await countOccupied(tx, event.id)) >= event.capacity) return { ok: false, error: 'sold_out' };
  // 3. Autorização na mesma transação; daqui em diante o número do cartão não é usado.
  const authorization = await authorize(tx, input.cardNumber);
  if (!authorization.ok) return { ok: false, error: authorization.error };

  // 4. Colisão de código não aborta a transação: a trava e a vaga se mantêm entre tentativas.
  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
    const ticketId = publicId('tkt');
    const code = codes.next();
    const inserted = await tx.query(
      `INSERT INTO tickets (id, event_id, code, channel, participant_id, buyer_email,
                            authorization_id, paid_cents)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [
        ticketId,
        event.id,
        code,
        input.channel,
        buyer.participantId,
        buyer.buyerEmail,
        authorization.value.authorizationId,
        event.priceCents, // preço lido sob a trava (F03-A09)
      ],
    );
    if (inserted.rowCount === 1) return { ok: true, value: { ticketId, code, status: 'pending' } };
  }
  // Lançar desfaz a transação inteira, inclusive a autorização.
  throw new Error(`purchase: sem código livre após ${CODE_ATTEMPTS} tentativas`);
}
