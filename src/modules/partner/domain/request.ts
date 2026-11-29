// Corpo da compra de parceiro (contratos §7). Só presença, tipo e forma do e-mail:
// a regra dos 16 dígitos do cartão é a de F03 (`invalid_card`).
import { z } from 'zod';

/** Limite de `tickets.buyer_email`. */
const EMAIL_MAX = 254;
/** `local@dominio.tld`, como no cadastro (contratos §1). */
const EMAIL_FORMAT = /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/;
/** Caracteres de controle, inclusive o byte NUL que o Postgres recusa. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

const purchaseBody = z.object({
  buyerEmail: z
    .string()
    .max(EMAIL_MAX)
    .refine((value) => !CONTROL.test(value) && EMAIL_FORMAT.test(value)),
  cardNumber: z.string(),
});

export type PurchaseBody = z.infer<typeof purchaseBody>;

/** `null`: corpo inválido. Campos a mais são descartados. */
export function parsePurchaseBody(body: unknown): PurchaseBody | null {
  const parsed = purchaseBody.safeParse(body);
  return parsed.success ? parsed.data : null;
}
