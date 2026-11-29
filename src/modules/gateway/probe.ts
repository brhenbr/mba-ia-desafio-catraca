// Sonda de verificação: node src/modules/gateway/probe.ts <final de 4 dígitos>
// Roda `authorize` com a configuração real do processo dentro de uma transação sempre desfeita
// e imprime o atraso gravado. Serve ao modo padrão, em que /internal não existe.
import { loadConfig } from '../../core/config.ts';
import { createDb } from '../../core/db.ts';
import { createGateway } from './domain/gateway.ts';

const last4 = process.argv[2] ?? '';
if (!/^[0-9]{4}$/.test(last4)) {
  console.error('uso: node src/modules/gateway/probe.ts <final de 4 dígitos>');
  process.exit(2);
}

const ROLLBACK = new Error('rollback da sonda');
const config = loadConfig();
const db = createDb(config.databaseUrl, { max: 1 });
const gateway = createGateway({ delaysMs: config.gatewayDelaysMs });
try {
  await db.tx(async (tx) => {
    const result = await gateway.authorize(tx, `400000000000${last4}`);
    if (!result.ok) throw new Error(result.error);
    const { rows } = await tx.query<{ outcome: string; delay_ms: string }>(
      `SELECT outcome, round(extract(epoch FROM due_at - created_at) * 1000) AS delay_ms
         FROM gateway_authorizations WHERE id = $1`,
      [result.value.authorizationId],
    );
    console.log(`profile=${config.profile} outcome=${rows[0]?.outcome} delayMs=${rows[0]?.delay_ms}`);
    throw ROLLBACK;
  });
} catch (err) {
  if (err !== ROLLBACK) throw err;
} finally {
  await db.close();
}
