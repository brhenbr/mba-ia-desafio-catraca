import type { Module } from '../../core/types.ts';
import { createNonceStore } from './domain/nonces.ts';
import { installFormParser } from './forms.ts';
import { accountRoutes } from './routes/account.ts';
import { catalogRoutes } from './routes/catalog.ts';

/** F06: só apresentação. Sem tabela própria e sem API de módulo (contratos §6). */
const storefront: Module = {
  name: 'storefront',
  // accounts: sessão e cadastro; events: eventos à venda; tickets: compra, vagas e ingressos.
  dependsOn: ['accounts', 'events', 'tickets'],
  register(ctx) {
    // Um armazém por aplicação: reiniciar perde os nonces e só recusa envios antigos.
    const nonces = createNonceStore();
    ctx.app.register(async (scope) => {
      installFormParser(scope);
      // Registrar `/` aqui tira a página de abertura do núcleo.
      catalogRoutes({ nonces, utcOffset: ctx.config.utcOffset })(scope);
      accountRoutes(scope);
    });
  },
};

export default storefront;
