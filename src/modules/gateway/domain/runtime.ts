import { loadConfig } from '../../../core/config.ts';
import { createGateway, type Gateway, type GatewayDeps } from './gateway.ts';

let active: Gateway | undefined;

/** Liga a API do módulo à configuração e ao pool do app; chamado por `register`. */
export function configureGateway(deps: GatewayDeps): Gateway {
  active = createGateway(deps);
  return active;
}

/** Sem `register`, os atrasos vêm de `loadConfig`, que ignora variáveis de teste fora do perfil. */
export function currentGateway(): Gateway {
  return active ?? createGateway({ delaysMs: loadConfig().gatewayDelaysMs });
}
