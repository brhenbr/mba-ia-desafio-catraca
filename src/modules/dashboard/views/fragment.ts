// HTML da seção de painel (contratos §14): os seis números, cada um com o próprio marcador.
import { html, type SafeHtml } from '../../../core/html.ts';
import { formatReais } from '../../../core/money.ts';
import type { DashboardView } from '../domain/dashboard.ts';

const ITEMS: Array<{ testId: string; label: string; text: (view: DashboardView) => string }> = [
  { testId: 'dashboard-confirmed', label: 'Confirmados', text: (v) => String(v.confirmed) },
  { testId: 'dashboard-pending', label: 'Pendentes', text: (v) => String(v.pending) },
  { testId: 'dashboard-checkins', label: 'Check-ins', text: (v) => String(v.checkedIn) },
  { testId: 'dashboard-seats', label: 'Vagas disponíveis', text: (v) => String(v.seatsAvailable) },
  { testId: 'dashboard-revenue', label: 'Receita', text: (v) => formatReais(v.revenueCents) },
  { testId: 'dashboard-refunded', label: 'Estornados', text: (v) => String(v.refunded) },
];

/** O elemento marcado contém só o valor, para ser lido sem o rótulo. */
export function dashboardFragment(view: DashboardView): SafeHtml {
  return html`<dl>
${ITEMS.map((item) => html`<dt>${item.label}</dt><dd data-testid="${item.testId}">${item.text(view)}</dd>
`)}</dl>
<p>Recarregue a página para atualizar os números.</p>`;
}
