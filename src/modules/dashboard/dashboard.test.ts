import { describe, expect, it } from 'vitest';
import type { EventState } from '../events/api.ts';
import { seatsOf, type TicketSummary } from '../tickets/api.ts';
import { buildDashboard, type DashboardPorts } from './domain/dashboard.ts';
import { dashboardFragment } from './views/fragment.ts';

/** Valores todos diferentes: um campo trocado por outro aparece. */
const totals: TicketSummary = {
  byStatus: { pending: 2, confirmed: 3, declined: 5, cancelled: 7, refunded: 11 },
  checkedInConfirmed: 1,
  confirmedPaidCents: 35_000,
  occupied: 5,
};

function fakePorts(event: { capacity: number; state: EventState } | null) {
  const calls: string[] = [];
  const ports: DashboardPorts = {
    async getOwnedEvent() {
      calls.push('owner');
      return event;
    },
    async summary() {
      calls.push('summary');
      return totals;
    },
    seatsOf,
  };
  return { ports, calls };
}

describe('mapeamento dos seis números (contratos §9)', () => {
  it('cada número vem do campo certo, com uma só chamada de summary depois do dono', async () => {
    const { ports, calls } = fakePorts({ capacity: 20, state: 'published' });
    expect(await buildDashboard(ports, 'org', 'evt_1')).toEqual({
      ok: true,
      value: { confirmed: 3, pending: 2, checkedIn: 1, seatsAvailable: 15, revenueCents: 35_000, refunded: 11 },
    });
    expect(calls).toEqual(['owner', 'summary']);
  });

  it('vagas pela fórmula de F03: zero em evento cancelado e nunca negativas', async () => {
    for (const event of [{ capacity: 20, state: 'cancelled' }, { capacity: 4, state: 'published' }] as const) {
      const result = await buildDashboard(fakePorts(event).ports, 'org', 'evt_1');
      expect(result.ok && result.value.seatsAvailable).toBe(0);
    }
  });

  it('inexistente ou de outro dono: not_found sem ler ingresso', async () => {
    const { ports, calls } = fakePorts(null);
    expect(await buildDashboard(ports, 'outro', 'evt_1')).toEqual({ ok: false, error: 'not_found' });
    expect(calls).toEqual(['owner']);
  });
});

describe('fragmento da seção (contratos §14)', () => {
  const values = (page: string) =>
    Object.fromEntries(
      [...page.matchAll(/<dt>([^<]*)<\/dt><dd data-testid="([^"]*)">([^<]*)<\/dd>/g)].map((m) => [m[2], `${m[1]}: ${m[3]}`]),
    );

  it('seis marcadores, com rótulo fora do elemento e receita em reais com espaço comum', () => {
    const page = dashboardFragment({
      confirmed: 3, pending: 2, checkedIn: 1, seatsAvailable: 0, revenueCents: 35_000, refunded: 11,
    }).value;
    expect(values(page)).toEqual({
      'dashboard-confirmed': 'Confirmados: 3',
      'dashboard-pending': 'Pendentes: 2',
      'dashboard-checkins': 'Check-ins: 1',
      'dashboard-seats': 'Vagas disponíveis: 0',
      'dashboard-revenue': 'Receita: R$ 350,00',
      'dashboard-refunded': 'Estornados: 11',
    });
    expect(page).not.toContain('<form');
  });

  it.each([
    [0, 'R$ 0,00'],
    [1, 'R$ 0,01'],
    [123_456_789, 'R$ 1.234.567,89'],
  ])('receita de %i centavos: %s', (revenueCents, text) => {
    const page = dashboardFragment({
      confirmed: 0, pending: 0, checkedIn: 0, seatsAvailable: 0, revenueCents, refunded: 0,
    }).value;
    expect(values(page)['dashboard-revenue']).toBe(`Receita: ${text}`);
  });
});
