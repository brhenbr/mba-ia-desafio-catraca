import type { Module } from '../../core/types.ts';
import { registerCancellationHandler, registerOccupancyReader } from '../events/api.ts';
import { countOccupied } from './domain/reads.ts';
import { resolvePending, RESOLVE_INTERVAL_MS } from './domain/resolve.ts';
import { configureTickets } from './domain/runtime.ts';
import { cancelOpenTickets } from './domain/transitions.ts';
import { ticketsInternalRoutes } from './internal.ts';

const tickets: Module = {
  name: 'tickets',
  // accounts: chave estrangeira do participante; events e gateway: API e chave estrangeira.
  dependsOn: ['accounts', 'events', 'gateway'],
  register(ctx) {
    configureTickets({ db: ctx.db, codes: ctx.codes });
    // Portas de F02 (ADR 0002 e 0003): a dependência é invertida.
    registerOccupancyReader({ occupied: countOccupied });
    registerCancellationHandler({ onEventCancelled: cancelOpenTickets });
    if (ctx.config.profile === 'test') {
      ctx.app.register(ticketsInternalRoutes, { prefix: '/internal/tickets' });
    }
    ctx.background.every('resolve-tickets', RESOLVE_INTERVAL_MS, async (db) => {
      await resolvePending(db);
    });
  },
};

export default tickets;
