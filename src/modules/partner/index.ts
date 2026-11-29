import type { Module } from '../../core/types.ts';
import { partnerRoutes } from './routes.ts';

const partner: Module = {
  name: 'partner',
  // events: eventos à venda; tickets: compra, vagas em lote e consulta.
  dependsOn: ['events', 'tickets'],
  register(ctx) {
    ctx.app.register(partnerRoutes, { prefix: '/api/partner', utcOffset: ctx.config.utcOffset });
  },
};

export default partner;
