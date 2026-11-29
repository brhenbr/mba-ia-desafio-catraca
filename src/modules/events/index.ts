import type { Module } from '../../core/types.ts';
import { setEventsService } from './domain/runtime.ts';
import { createEventsService } from './domain/service.ts';
import { eventsInternalRoutes } from './internal.ts';

const events: Module = {
  name: 'events',
  dependsOn: [],
  register(ctx) {
    // 1. portas e serviço (dependentes como F03 registram leitor e tratador depois deste register)
    setEventsService(createEventsService({ db: ctx.db, clock: ctx.clock }));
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
