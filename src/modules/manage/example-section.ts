/**
 * Seção de exemplo (contratos §5, F05-A08) e modelo para as seções de F08, F09 e F10. Não grava
 * nada. Fora deste módulo, o mesmo código vai no `register()` da feature, com:
 *
 *   dependsOn: ['manage', ...],
 *   register(ctx) { getManageApi(ctx).addSection(minhaSecao(getManageApi(ctx))) }
 *
 * e importa só `../manage/api.ts`. Nada aqui confere dono: a guarda já rodou antes de `render` e
 * de qualquer manipulador.
 */
import { z } from 'zod';
import { html, type SafeHtml } from '../../core/html.ts';
import type { ManageApi, ManageRequest, ManageSection } from './api.ts';

const exampleForm = z.object({ note: z.string().catch('') });

function fragment(eventId: string, extra: SafeHtml | null = null): SafeHtml {
  return html`${extra}
<form data-testid="example-form" method="post" action="/manage/events/${eventId}/example">
<p><label>Texto <input type="text" name="note"></label> <button type="submit">Enviar</button></p>
</form>`;
}

export function exampleSection(manage: ManageApi): ManageSection {
  return {
    id: 'example',
    title: 'Seção de exemplo',
    order: 900,
    async render(req) {
      return fragment(req.managedEvent.id);
    },
    routes(scope) {
      const root = { prefixTrailingSlash: 'no-slash' } as const;

      // GET da seção: a própria página de gestão.
      scope.get('/', root, async (req, reply) => {
        const managed = req as ManageRequest;
        return manage.renderPage(managed, reply, {
          status: 200,
          sectionId: 'example',
          fragment: fragment(managed.managedEvent.id),
        });
      });

      // POST: 200 com mensagem (como o check-in) ou 422 com `form-error` (como a edição).
      scope.post('/', root, async (req, reply) => {
        const managed = req as ManageRequest;
        const note = exampleForm.parse(req.body ?? {}).note.trim();
        const message = note
          ? html`<p data-testid="example-echo">${note}</p>`
          : html`<p data-testid="form-error" role="alert">Informe o texto</p>`;
        return manage.renderPage(managed, reply, {
          status: note ? 200 : 422,
          sectionId: 'example',
          fragment: fragment(managed.managedEvent.id, message),
        });
      });
    },
  };
}
