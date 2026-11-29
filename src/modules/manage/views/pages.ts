import { html, type SafeHtml } from '../../../core/html.ts';
import { layout } from '../../../core/layout.ts';
import { formatReais } from '../../../core/money.ts';
import { toApiIso } from '../../../core/time.ts';
import type { EventState, EventView } from '../../events/api.ts';
import type { EventFormValues } from '../forms.ts';

export const STATE_LABELS: Record<EventState, string> = {
  draft: 'rascunho',
  published: 'publicado',
  cancelled: 'cancelado',
};

/** "dd/mm/aaaa hh:mm" no deslocamento do produto. */
export function formatStart(date: Date, utcOffset: string): string {
  const iso = toApiIso(date, utcOffset);
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)} ${iso.slice(11, 16)}`;
}

/** Cabeçalho comum da área do organizador. `/logout` é de F06. */
function page(title: string, content: SafeHtml): string {
  return layout({
    title: `${title} | Catraca`,
    body: html`<header>
<nav><a href="/manage">Meus eventos</a> <a href="/">Vitrine</a></nav>
<form method="post" action="/logout"><button type="submit">Sair</button></form>
</header>
${content}`,
  });
}

const formError = (message: string | undefined): SafeHtml | null =>
  message ? html`<p data-testid="form-error" role="alert">${message}</p>` : null;

export function listPage(events: EventView[], utcOffset: string): string {
  const items = events.map(
    (e) => html`<li data-testid="event-card" data-event-id="${e.id}">
<a href="/manage/events/${e.id}">${e.name}</a>
<span>${STATE_LABELS[e.state]}</span>
<span>${formatStart(e.startsAt, utcOffset)}</span>
<span>${e.venue}</span>
</li>
`,
  );
  return page(
    'Meus eventos',
    html`<h1>Meus eventos</h1>
<p><a href="/manage/events/new">Criar evento</a></p>
${events.length === 0 ? html`<p>Você ainda não criou eventos.</p>` : html`<ul>
${items}</ul>`}`,
  );
}

export function newEventPage(values: EventFormValues, error?: string): string {
  return page(
    'Criar evento',
    html`<h1>Criar evento</h1>
${formError(error)}
<form method="post" action="/manage/events/new">
<p><label>Nome <input type="text" name="name" value="${values.name}"></label></p>
<p><label>Local <input type="text" name="location" value="${values.location}"></label></p>
<p><label>Início <input type="datetime-local" name="startsAt" value="${values.startsAt}"></label></p>
<p><label>Lotação <input type="text" inputmode="numeric" name="capacity" value="${values.capacity}"></label></p>
<p><label>Preço (R$) <input type="text" inputmode="decimal" name="price" value="${values.price}"></label></p>
<p><button type="submit">Criar rascunho</button></p>
</form>`,
  );
}

export interface RenderedSection {
  id: string;
  title: string;
  fragment: SafeHtml;
}

export interface ManagePageParts {
  event: EventView;
  utcOffset: string;
  sections: RenderedSection[];
  /** Erro de publicar ou cancelar. */
  error?: string;
  /** Fragmento de seção que ficou indisponível: vai ao topo, sem invólucro. */
  topFragment?: SafeHtml;
}

export function managePage(parts: ManagePageParts): string {
  const { event, utcOffset, sections } = parts;
  const base = `/manage/events/${event.id}`;
  return page(
    event.name,
    html`${parts.topFragment}
<h1>${event.name}</h1>
${formError(parts.error)}
<dl>
<dt>Estado</dt><dd><span data-testid="event-state">${STATE_LABELS[event.state]}</span></dd>
<dt>Local</dt><dd>${event.venue}</dd>
<dt>Início</dt><dd>${formatStart(event.startsAt, utcOffset)}</dd>
<dt>Lotação</dt><dd>${event.capacity}</dd>
<dt>Preço</dt><dd>${formatReais(event.priceCents)}</dd>
</dl>
${
  event.state === 'draft'
    ? html`<form data-testid="publish-form" method="post" action="${base}/publish"><button type="submit">Publicar</button></form>`
    : null
}
${
  event.state === 'published'
    ? html`<form data-testid="cancel-form" method="post" action="${base}/cancel"><button type="submit">Cancelar evento (irreversível)</button></form>`
    : null
}
${sections.map(
  (s) => html`<section data-testid="section" data-section-id="${s.id}">
<h2>${s.title}</h2>
${s.fragment}
</section>
`,
)}`,
  );
}

export const busyPage: string = page(
  'Serviço ocupado',
  html`<h1>Serviço ocupado</h1><p>A operação não foi concluída. Tente de novo.</p>`,
);
