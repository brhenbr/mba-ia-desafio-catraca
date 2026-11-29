/**
 * Única superfície importável de `manage` por outros módulos (contratos §5): o ponto de extensão
 * da página de gestão. Quem estende declara `dependsOn: ['manage', ...]` e chama
 * `getManageApi(ctx).addSection(...)` no próprio `register()`; nenhum arquivo de F05 é editado.
 * `example-section.ts` é o modelo.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { SafeHtml } from '../../core/html.ts';
import type { ModuleContext } from '../../core/types.ts';
import type { EventView } from '../events/api.ts';

/**
 * Requisição já aprovada pela guarda de dono: é o que `render` e os manipuladores das rotas de
 * seção recebem (nas rotas, faça `req as ManageRequest`).
 */
export interface ManageRequest extends FastifyRequest {
  actor: { role: 'organizer'; id: string };
  /** Evento do dono, como lido pela guarda; o que depende do estado atual relê pela operação. */
  managedEvent: EventView;
}

export interface ManageSection {
  /** Slug; vira o segmento da rota: `/manage/events/:eventId/<id>`. */
  id: string;
  title: string;
  /** Posição na página; padrão 100; empate por id. */
  order?: number;
  /** Padrão: sempre. Falso esconde a seção da página (as rotas continuam guardadas). */
  isAvailable?(event: EventView): boolean;
  /** Fragmento mostrado na página de gestão. */
  render(req: ManageRequest): Promise<SafeHtml>;
  /**
   * Rotas próprias, relativas a `/manage/events/:eventId/<id>`, já dentro da guarda e com leitura
   * de formulário (`req.body` é um objeto de textos). Para a raiz use `'/'` com
   * `prefixTrailingSlash: 'no-slash'`. Seção nunca implementa a própria checagem de dono.
   */
  routes?(scope: FastifyInstance): void;
}

export interface RenderPageOptions {
  status: 200 | 422;
  sectionId: string;
  fragment: SafeHtml;
}

export interface ManageApi {
  /** Só durante `register()`; id inválido, reservado ou repetido lança erro (derruba a subida). */
  addSection(section: ManageSection): void;
  /**
   * Para as rotas de seção: responde a página de gestão completa, trocando o fragmento de uma
   * seção. Relê o evento antes de desenhar; se a seção ficou indisponível, o fragmento vai ao
   * topo da página, sem o invólucro `section`.
   */
  renderPage(req: ManageRequest, reply: FastifyReply, opts: RenderPageOptions): Promise<FastifyReply>;
}

/** Lança se `manage` não registrou antes (falta `dependsOn: ['manage']`). */
export function getManageApi(ctx: ModuleContext): ManageApi {
  if (!ctx.manage) {
    throw new Error("getManageApi: o módulo 'manage' não registrou; declare dependsOn: ['manage']");
  }
  return ctx.manage as ManageApi;
}
