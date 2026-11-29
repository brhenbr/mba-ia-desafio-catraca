import { buildApp } from './core/app.ts';

// Nunca passa `overrides`: não existe caminho de produção que os injete (contratos §12).
const built = await buildApp();
const { app, config } = built;

let closing = false;
async function shutdown(signal: string): Promise<void> {
  if (closing) return;
  closing = true;
  app.log.info({ signal }, 'encerrando');
  await built.close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

// A porta só abre depois de migrar e semear (buildApp); /healthz só responde a partir daqui.
await app.listen({ port: config.port, host: '0.0.0.0' });
app.log.info({ profile: config.profile, port: config.port }, 'catraca no ar');
