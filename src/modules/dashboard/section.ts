/**
 * Seção `dashboard` da página de gestão, só leitura. A guarda de dono é a de F05 (nada aqui
 * confere dono para deixar passar); `getDashboard` lê o evento pelo dono de novo.
 */
import { html, type SafeHtml } from '../../core/html.ts';
import type { ManageApi, ManageRequest, ManageSection } from '../manage/api.ts';
import { getDashboard } from './api.ts';
import { dashboardFragment } from './views/fragment.ts';

export const SECTION_ID = 'dashboard';
export const SECTION_ORDER = 10;

export function dashboardSection(
  manage: ManageApi,
  read: typeof getDashboard = getDashboard,
): ManageSection {
  const render = async (req: ManageRequest): Promise<SafeHtml> => {
    const result = await read(req.actor.id, req.managedEvent.id);
    // `not_found` aqui exigiria o evento sumir depois da guarda (não há exclusão): sem números.
    return result.ok ? dashboardFragment(result.value) : html``;
  };

  return {
    id: SECTION_ID,
    title: 'Painel',
    order: SECTION_ORDER,
    render,
    routes(scope) {
      // O endereço da própria seção abre a página de gestão. `renderPage` desenha o painel pelo
      // fragmento recebido, então os números são lidos uma só vez por requisição.
      scope.get('/', { prefixTrailingSlash: 'no-slash' }, async (req, reply) => {
        const managed = req as ManageRequest;
        return manage.renderPage(managed, reply, {
          status: 200,
          sectionId: SECTION_ID,
          fragment: await render(managed),
        });
      });
    },
  };
}
