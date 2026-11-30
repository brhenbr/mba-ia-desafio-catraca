// HTML da seção de edição e os textos ao usuário (contratos §10 e §13 a §15).
import { html, type SafeHtml } from '../../../core/html.ts';
import { layout } from '../../../core/layout.ts';
import type { EventValidationError } from '../../events/api.ts';
import type { FormValues } from '../domain/form.ts';

export const CANCELLED_MESSAGE = 'Evento cancelado: edição indisponível';

/** Erros de R01, com o texto estável de contratos §15. */
export const VALIDATION_MESSAGES: Record<EventValidationError, string> = {
  invalid_name: 'Informe o nome',
  invalid_venue: 'Informe o local',
  invalid_start: 'A data deve ser futura',
  invalid_capacity: 'Lotação deve ser um inteiro de 1 ou mais',
  invalid_price: 'Preço inválido (até 2 casas, maior que zero)',
};

export const belowOccupiedMessage = (occupied: number): string =>
  `A lotação não pode ser menor que as vagas ocupadas (${occupied})`;

const formError = (message: string): SafeHtml => html`<p data-testid="form-error" role="alert">${message}</p>`;

export interface FormState {
  eventId: string;
  values: FormValues;
  /** Vagas ocupadas agora; só informa, quem recusa é F02. */
  occupied: number;
  error?: string;
}

export function editFragment(state: FormState): SafeHtml {
  const { values } = state;
  return html`${state.error === undefined ? null : formError(state.error)}
<form data-testid="edit-form" method="post" action="/manage/events/${state.eventId}/eventedit">
<p><label>Nome <input type="text" name="name" value="${values.name}"></label></p>
<p><label>Local <input type="text" name="location" value="${values.location}"></label></p>
<p><label>Início <input type="datetime-local" name="startsAt" value="${values.startsAt}"></label></p>
<p><label>Lotação <input type="text" inputmode="numeric" name="capacity" value="${values.capacity}"></label></p>
<p>Vagas ocupadas: ${state.occupied}. A lotação não pode ficar abaixo desse número.</p>
<p><label>Preço (R$) <input type="text" inputmode="decimal" name="price" value="${values.price}"></label></p>
<p>O preço novo vale para as próximas compras.</p>
<p><button type="submit">Salvar alterações</button></p>
</form>`;
}

/** Evento cancelado: sem formulário. `rejected` marca a resposta a um envio (422). */
export function cancelledFragment(rejected: boolean): SafeHtml {
  return rejected ? formError(CANCELLED_MESSAGE) : html`<p>${CANCELLED_MESSAGE}</p>`;
}

export const busyPage: string = layout({
  title: 'Serviço ocupado | Catraca',
  body: html`<h1>Serviço ocupado</h1><p>A alteração não foi salva. Volte à página do evento e tente de novo.</p>`,
});
