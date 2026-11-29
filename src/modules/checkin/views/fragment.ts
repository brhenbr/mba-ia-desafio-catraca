// HTML da seção de check-in e os textos ao usuário (contratos §8, §13 a §15).
import { html, type SafeHtml } from '../../../core/html.ts';
import { layout } from '../../../core/layout.ts';
import type { CheckInOutcome } from '../domain/check-in.ts';

export const OUTCOME_MESSAGES: Record<CheckInOutcome, string> = {
  admitted: 'Entrada liberada',
  invalid_for_event: 'Ingresso inválido para este evento',
  event_cancelled: 'Evento cancelado',
  not_confirmed: 'Ingresso não confirmado',
  already_used: 'Ingresso já utilizado',
};

export const EMPTY_CODE_MESSAGE = 'Informe o código';

export interface FragmentState {
  eventId: string;
  cancelled: boolean;
  /** Resultado do envio que está sendo respondido. */
  outcome?: CheckInOutcome;
  error?: string;
}

const message = (text: string): SafeHtml => html`<p data-testid="checkin-message" role="status">${text}</p>`;

function form(eventId: string): SafeHtml {
  return html`<form data-testid="checkin-form" method="post" action="/manage/events/${eventId}/checkin">
<p><label>Código do ingresso <input type="text" name="code" autocomplete="off" autocapitalize="characters"></label>
<button type="submit">Registrar entrada</button></p>
</form>`;
}

/**
 * Nunca há mais de um `checkin-message`: o resultado do envio ou, em evento cancelado sem envio,
 * o aviso no lugar do campo. O código enviado não é repetido na página.
 */
export function checkinFragment(state: FragmentState): SafeHtml {
  const { outcome } = state;
  const cancelled = state.cancelled || outcome === 'event_cancelled';
  let field: SafeHtml | null;
  if (!cancelled) field = form(state.eventId);
  else if (outcome === undefined) field = message(OUTCOME_MESSAGES.event_cancelled);
  else field = outcome === 'event_cancelled' ? null : html`<p>Check-in encerrado.</p>`;
  return html`${state.error ? html`<p data-testid="form-error" role="alert">${state.error}</p>` : null}
${outcome === undefined ? null : message(OUTCOME_MESSAGES[outcome])}
${field}`;
}

export const busyPage: string = layout({
  title: 'Serviço ocupado | Catraca',
  body: html`<h1>Serviço ocupado</h1><p>A entrada não foi registrada. Volte à página do evento e tente de novo.</p>`,
});
