import { html, type SafeHtml } from '../../../core/html.ts';
import { layout } from '../../../core/layout.ts';
import { formatReais } from '../../../core/money.ts';
import { toApiIso } from '../../../core/time.ts';
import type { Actor } from '../../../core/types.ts';
import type { EventView } from '../../events/api.ts';
import type { TicketStatus, TicketView } from '../../tickets/api.ts';

/** Rótulos de status na interface (contratos §6); na API os valores são em inglês. */
export const STATUS_LABELS: Record<TicketStatus, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

export const SOLD_OUT_TEXT = 'Ingressos esgotados';
export const ORGANIZER_NOTICE =
  'Organizadores não compram ingressos. Entre com uma conta de participante.';

/** "dd/mm/aaaa hh:mm" no deslocamento do produto. */
export function formatStart(date: Date, utcOffset: string): string {
  const iso = toApiIso(date, utcOffset);
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)} ${iso.slice(11, 16)}`;
}

const logoutForm = html`<form method="post" action="/logout"><button type="submit">Sair</button></form>`;

function header(actor: Actor): SafeHtml {
  if (actor.role === 'participant') {
    return html`<header><nav><a href="/">Vitrine</a> <a href="/my-tickets">Meus ingressos</a></nav>
${logoutForm}</header>`;
  }
  if (actor.role === 'organizer') {
    return html`<header><nav><a href="/">Vitrine</a> <a href="/manage">Meus eventos</a></nav>
${logoutForm}</header>`;
  }
  return html`<header><nav><a href="/">Vitrine</a> <a href="/login">Entrar</a> <a href="/signup">Criar conta</a></nav></header>`;
}

function page(actor: Actor, title: string, content: SafeHtml): string {
  return layout({ title: `${title} | Catraca`, body: html`${header(actor)}
${content}` });
}

export interface FormError {
  message: string;
  /** Acompanha o aviso de compra já enviada. */
  myTicketsLink?: boolean;
}

const formError = (error: FormError | undefined): SafeHtml | null =>
  error
    ? html`<p data-testid="form-error" role="alert">${error.message}</p>
${error.myTicketsLink ? html`<p><a href="/my-tickets">Ir para Meus ingressos</a></p>` : null}`
    : null;

const soldOutMark = html`<p data-testid="sold-out">${SOLD_OUT_TEXT}</p>`;
const organizerNotice = html`<p data-testid="organizer-notice">${ORGANIZER_NOTICE}</p>`;

export interface ListedEvent {
  event: EventView;
  soldOut: boolean;
}

export function storefrontPage(actor: Actor, items: ListedEvent[], utcOffset: string): string {
  const cards = items.map(
    ({ event, soldOut }) => html`<li data-testid="event-card" data-event-id="${event.id}">
<a href="/events/${event.id}">${event.name}</a>
<span>${formatStart(event.startsAt, utcOffset)}</span>
<span>${event.venue}</span>
<span>${formatReais(event.priceCents)}</span>
${soldOut ? soldOutMark : null}
</li>
`,
  );
  return page(
    actor,
    'Vitrine',
    html`<h1>Eventos à venda</h1>
${items.length === 0 ? html`<p>Nenhum evento à venda no momento.</p>` : html`<ul>
${cards}</ul>`}`,
  );
}

export interface EventPageParts {
  event: EventView;
  soldOut: boolean;
  utcOffset: string;
  /** Só participante recebe nonce. */
  nonce?: string;
  error?: FormError;
}

function purchaseArea(actor: Actor, parts: EventPageParts): SafeHtml {
  if (actor.role === 'organizer') return html`${parts.soldOut ? soldOutMark : null}${organizerNotice}`;
  if (parts.soldOut) return soldOutMark;
  const visitorHint =
    actor.role === 'visitor'
      ? html`<p>Para comprar é preciso entrar; depois você volta a este evento.</p>`
      : null;
  return html`${visitorHint}
<form data-testid="purchase-form" method="post" action="/events/${parts.event.id}/purchase">
<p><label>Número do cartão (16 dígitos) <input type="text" inputmode="numeric" autocomplete="off" name="cardNumber"></label></p>
${parts.nonce ? html`<input type="hidden" name="nonce" value="${parts.nonce}">` : null}
<p><button type="submit">Comprar ingresso</button></p>
</form>`;
}

export function eventPage(actor: Actor, parts: EventPageParts): string {
  const { event } = parts;
  return page(
    actor,
    event.name,
    html`<h1>${event.name}</h1>
${formError(parts.error)}
<dl>
<dt>Início</dt><dd>${formatStart(event.startsAt, parts.utcOffset)}</dd>
<dt>Local</dt><dd>${event.venue}</dd>
<dt>Preço</dt><dd>${formatReais(event.priceCents)}</dd>
</dl>
${purchaseArea(actor, parts)}`,
  );
}

/** Envio recusado de um evento fora de venda: nada dele aparece (um rascunho não vaza). */
export function unavailablePurchasePage(actor: Actor, error: FormError): string {
  return page(
    actor,
    'Compra não realizada',
    html`<h1>Compra não realizada</h1>
${formError(error)}
<p><a href="/">Voltar à vitrine</a></p>`,
  );
}

export function organizerPage(actor: Actor): string {
  return page(actor, 'Área do participante', html`<h1>Área do participante</h1>
${organizerNotice}`);
}

export interface ListedTicket {
  ticket: TicketView;
  eventName: string;
}

export function myTicketsPage(actor: Actor, items: ListedTicket[]): string {
  const rows = items.map(
    ({ ticket, eventName }) => html`<li data-testid="ticket" data-ticket-id="${ticket.id}">
<p>Evento: <span data-testid="ticket-event">${eventName}</span></p>
<p>Status: <span data-testid="ticket-status">${STATUS_LABELS[ticket.status]}</span></p>
<p>Código: <span data-testid="ticket-code">${ticket.code}</span></p>
<p>Valor pago: ${formatReais(ticket.paidCents)}</p>
</li>
`,
  );
  return page(
    actor,
    'Meus ingressos',
    html`<h1>Meus ingressos</h1>
<p>Recarregue a página para ver o status atual.</p>
${items.length === 0 ? html`<p>Você ainda não tem ingressos.</p>` : html`<ul>
${rows}</ul>`}`,
  );
}

export interface AccountForm {
  next?: string;
  name?: string;
  email?: string;
  error?: string;
}

const nextField = (next: string | undefined) =>
  next ? html`<input type="hidden" name="next" value="${next}">` : null;
const nextQuery = (next: string | undefined) => (next ? `?next=${encodeURIComponent(next)}` : '');
const messageOf = (message: string | undefined) => formError(message ? { message } : undefined);

export function signupPage(actor: Actor, form: AccountForm): string {
  return page(
    actor,
    'Criar conta',
    html`<h1>Criar conta</h1>
${messageOf(form.error)}
<form method="post" action="/signup">
<p><label>Nome <input type="text" name="name" autocomplete="name" value="${form.name ?? ''}"></label></p>
<p><label>E-mail <input type="text" inputmode="email" name="email" autocomplete="email" value="${form.email ?? ''}"></label></p>
<p><label>Senha (8 a 128 caracteres) <input type="password" name="password" autocomplete="new-password"></label></p>
${nextField(form.next)}
<p><button type="submit">Criar conta</button></p>
</form>
<p>Já tem conta? <a href="/login${nextQuery(form.next)}">Entrar</a></p>`,
  );
}

export function loginPage(actor: Actor, form: AccountForm): string {
  return page(
    actor,
    'Entrar',
    html`<h1>Entrar</h1>
${messageOf(form.error)}
<form method="post" action="/login">
<p><label>E-mail <input type="text" inputmode="email" name="email" autocomplete="email" value="${form.email ?? ''}"></label></p>
<p><label>Senha <input type="password" name="password" autocomplete="current-password"></label></p>
${nextField(form.next)}
<p><button type="submit">Entrar</button></p>
</form>
<p>Ainda não tem conta? <a href="/signup${nextQuery(form.next)}">Criar conta</a></p>`,
  );
}

export function busyPage(actor: Actor): string {
  return page(
    actor,
    'Serviço ocupado',
    html`<h1>Serviço ocupado</h1><p>A operação não foi concluída. Tente de novo.</p>
<p><a href="/">Voltar à vitrine</a></p>`,
  );
}
