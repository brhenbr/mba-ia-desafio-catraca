import { randomBytes } from 'node:crypto';

export const NONCE_TTL_MS = 10 * 60 * 1000;
export const NONCE_MAX_PENDING = 10_000;

/** `used`: este formulário já foi enviado. `unknown`: nunca emitido, expirado ou de outro dono. */
export type NonceVerdict = 'ok' | 'used' | 'unknown';

/** O nonce só vale para o participante e o evento do formulário que o recebeu. */
export interface NonceScope {
  participantId: string;
  eventId: string;
}

export interface NonceStoreOptions {
  /** Relógio monotônico em ms (ADR 0013 item 4: nada de relógio de parede). */
  now?: () => number;
  ttlMs?: number;
  max?: number;
}

interface Entry {
  scope: string;
  expiresAt: number;
}

const scopeKey = ({ participantId, eventId }: NonceScope) => `${participantId}\n${eventId}`;

/**
 * Proteção de reenvio da compra (F06-A09, contratos §6), em memória do processo. Todas as
 * operações são síncronas: no Node, nenhum outro envio entra entre a consulta e o consumo.
 * Perder o conteúdo (reinício, teto) só faz recusar um envio, nunca duplicar.
 */
export function createNonceStore(options: NonceStoreOptions = {}) {
  const now = options.now ?? (() => performance.now());
  const ttlMs = options.ttlMs ?? NONCE_TTL_MS;
  const max = options.max ?? NONCE_MAX_PENDING;
  const pending = new Map<string, Entry>();
  const used = new Map<string, Entry>();

  /** Validade constante e relógio monotônico: a ordem de inserção é a de expiração. */
  function dropExpired(entries: Map<string, Entry>, at: number): void {
    for (const [nonce, entry] of entries) {
      if (entry.expiresAt > at) return;
      entries.delete(nonce);
    }
  }

  function dropOverflow(entries: Map<string, Entry>): void {
    while (entries.size >= max) entries.delete(entries.keys().next().value as string);
  }

  return {
    /** Um nonce novo por formulário desenhado. */
    issue(scope: NonceScope): string {
      const at = now();
      dropExpired(pending, at);
      dropOverflow(pending);
      const nonce = randomBytes(16).toString('base64url');
      pending.set(nonce, { scope: scopeKey(scope), expiresAt: at + ttlMs });
      return nonce;
    },

    /** Vale uma única vez; nunca é devolvido, mesmo que a compra falhe. */
    consume(nonce: string, scope: NonceScope): NonceVerdict {
      const at = now();
      dropExpired(pending, at);
      dropExpired(used, at);
      const key = scopeKey(scope);
      if (pending.get(nonce)?.scope === key) {
        pending.delete(nonce);
        dropOverflow(used);
        used.set(nonce, { scope: key, expiresAt: at + ttlMs });
        return 'ok';
      }
      return used.get(nonce)?.scope === key ? 'used' : 'unknown';
    },

    size: () => ({ pending: pending.size, used: used.size }),
  };
}

export type NonceStore = ReturnType<typeof createNonceStore>;
