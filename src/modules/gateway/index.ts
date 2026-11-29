import type { Module } from '../../core/types.ts';
import { configureGateway } from './domain/runtime.ts';
import { internalRoutes } from './internal.ts';

const gatewayModule: Module = {
  name: 'gateway',
  dependsOn: [],
  register(ctx) {
    const gateway = configureGateway({ delaysMs: ctx.config.gatewayDelaysMs, db: ctx.db });
    if (ctx.config.profile === 'test') {
      ctx.app.register(internalRoutes({ gateway, db: ctx.db }), { prefix: '/internal/gateway' });
    }
  },
};

export default gatewayModule;
