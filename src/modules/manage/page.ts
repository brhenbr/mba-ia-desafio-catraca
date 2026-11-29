import type { FastifyReply } from 'fastify';
import type { SafeHtml } from '../../core/html.ts';
import { getOwnedEvent } from '../events/api.ts';
import type { ManageRequest, RenderPageOptions } from './api.ts';
import { HTML_TYPE, sendNotFound } from './guard.ts';
import type { SectionRegistry } from './sections.ts';
import { managePage, type RenderedSection } from './views/pages.ts';

export interface PageOptions {
  status: number;
  error?: string;
  replace?: { sectionId: string; fragment: SafeHtml };
}

/** Desenha a página de gestão com o estado atual do evento (relido pelo dono). */
export function createPageRenderer(registry: SectionRegistry, utcOffset: string) {
  async function respond(
    req: ManageRequest,
    reply: FastifyReply,
    opts: PageOptions,
  ): Promise<FastifyReply> {
    const event = await getOwnedEvent(req.actor.id, req.managedEvent.id);
    if (!event) return sendNotFound(reply);
    req.managedEvent = event;

    const sections: RenderedSection[] = [];
    let topFragment: SafeHtml | undefined;
    for (const section of registry.list()) {
      const replacement =
        opts.replace?.sectionId === section.id ? opts.replace.fragment : undefined;
      if (section.isAvailable && !section.isAvailable(event)) {
        topFragment = replacement ?? topFragment;
        continue;
      }
      sections.push({
        id: section.id,
        title: section.title,
        fragment: replacement ?? (await section.render(req)),
      });
    }
    return reply
      .code(opts.status)
      .type(HTML_TYPE)
      .send(managePage({ event, utcOffset, sections, error: opts.error, topFragment }));
  }

  return {
    respond,
    /** Contrato de `ManageApi.renderPage`. */
    renderPage(req: ManageRequest, reply: FastifyReply, opts: RenderPageOptions) {
      if (!registry.get(opts.sectionId)) {
        throw new Error(`renderPage: seção desconhecida "${opts.sectionId}"`);
      }
      return respond(req, reply, {
        status: opts.status,
        replace: { sectionId: opts.sectionId, fragment: opts.fragment },
      });
    },
  };
}

export type PageRenderer = ReturnType<typeof createPageRenderer>;
