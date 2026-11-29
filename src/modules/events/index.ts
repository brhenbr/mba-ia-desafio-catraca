import type { Module } from '../../core/types.ts';
import { setEventsService } from './domain/runtime.ts';
import { createEventsService, type LockEventFn } from './domain/service.ts';
import { eventsInternalRoutes } from './internal.ts';

const events: Module = {
  name: 'events',
  dependsOn: [],
  register(ctx) {
    // 1. portas e serviço (dependentes como F03 registram leitor e tratador depois deste register)
    // `ctx.overrides` só existe na suíte (contratos §12); em produção valem os padrões.
    setEventsService(
      createEventsService({
        db: ctx.db,
        clock: ctx.clock,
        lockEvent: ctx.overrides?.lockEvent as LockEventFn | undefined,
        extraCancellationHandlers: ctx.overrides?.cancellationHandlers ?? [],
      }),
    );
    // 2. rotas: só a superfície de verificação, e só no perfil de teste (ADR 0005)
    if (ctx.config.profile === 'test') {
      ctx.app.register(eventsInternalRoutes, {
        prefix: '/internal/events',
        utcOffset: ctx.config.utcOffset,
      });
    }
  },
};

export default events;
