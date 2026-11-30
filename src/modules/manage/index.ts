import type { FastifyInstance } from 'fastify';
import type { Module, ModuleContext } from '../../core/types.ts';
import type { ManageApi } from './api.ts';
import { exampleSection } from './example-section.ts';
import { installFormParser } from './forms.ts';
import { ownerGuard } from './guard.ts';
import { createPageRenderer } from './page.ts';
import { eventRoutes, organizerRoutes } from './routes.ts';
import { createSectionRegistry } from './sections.ts';

const EVENT_PREFIX = '/manage/events/:eventId';

/**
 * Único jeito de pôr rotas sob um evento: o escopo nasce com a guarda de dono, então as rotas de
 * F05 e as de qualquer seção ficam dentro dela. Cada chamada cria o próprio escopo, de modo que
 * uma seção entra a qualquer momento do `register()` sem depender da ordem de carga do Fastify.
 */
function mountGuarded(
  ctx: ModuleContext,
  prefix: string,
  routes: (scope: FastifyInstance) => void,
): void {
  ctx.app.register(
    async (scope) => {
      installFormParser(scope);
      scope.addHook('preHandler', ownerGuard);
      routes(scope);
    },
    { prefix },
  );
}

const manage: Module = {
  name: 'manage',
  dependsOn: ['accounts', 'events'],
  register(ctx) {
    const registry = createSectionRegistry();
    const pages = createPageRenderer(registry, ctx.config.utcOffset);

    const api: ManageApi = {
      addSection(section) {
        registry.add(section);
        const { routes } = section;
        if (routes) {
          mountGuarded(ctx, `${EVENT_PREFIX}/${section.id}`, (scope) => routes.call(section, scope));
        }
      },
      renderPage: pages.renderPage,
    };
    ctx.manage = api;

    ctx.app.decorateRequest('managedEvent', null);
    ctx.app.register(async (scope) => {
      installFormParser(scope);
      await organizerRoutes(ctx.config.utcOffset)(scope);
    });
    mountGuarded(ctx, EVENT_PREFIX, eventRoutes(pages));
    ctx.app.addHook('onReady', async () => registry.seal());

    // Modelo do ponto de extensão: fora do perfil de teste não há seção nem rota de exemplo.
    if (ctx.config.profile === 'test') api.addSection(exampleSection(api));
  },
};

export default manage;
