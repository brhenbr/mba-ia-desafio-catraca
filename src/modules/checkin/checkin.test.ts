import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { html } from '../../core/html.ts';
import type { EventState } from '../events/api.ts';
import type { ManageApi, ManageRequest, RenderPageOptions } from '../manage/api.ts';
import type { CheckInError } from '../tickets/api.ts';
import { normalizeCode, runCheckIn, type CheckInOutcome, type CheckInPorts } from './domain/check-in.ts';
import { checkinSection, type SectionOps } from './section.ts';
import { checkinFragment, OUTCOME_MESSAGES } from './views/fragment.ts';

interface Scenario {
  owned?: boolean;
  found?: boolean;
  /** Estado a cada leitura de `getEvent`; a última se repete. */
  states?: EventState[];
  mark?: 'ok' | CheckInError;
}

function fakePorts(s: Scenario) {
  const calls: string[] = [];
  const states = [...(s.states ?? ['published'])];
  const ports: CheckInPorts = {
    async getOwnedEvent() {
      calls.push('owner');
      return s.owned === false ? null : { id: 'evt_1' };
    },
    async findByCode(_eventId, code) {
      calls.push(`find:${code}`);
      return s.found === false ? null : { id: 'tkt_1' };
    },
    async getEvent() {
      calls.push('event');
      return { state: (states.length > 1 ? states.shift() : states[0]) as EventState };
    },
    async markCheckedIn() {
      calls.push('mark');
      const mark = s.mark ?? 'ok';
      return mark === 'ok' ? { ok: true, value: {} } : { ok: false, error: mark };
    },
  };
  return { ports, calls };
}

describe('ordem de R10 (contratos §8)', () => {
  const FULL = ['owner', 'find:AB12CD34', 'event', 'mark'];

  it.each<[string, Scenario, CheckInOutcome, string[]]>([
    ['regra 1 precede a 2: código alheio em evento cancelado', { found: false, states: ['cancelled'] }, 'invalid_for_event', FULL.slice(0, 2)],
    ['regra 2: evento cancelado, sem tentar marcar', { states: ['cancelled'] }, 'event_cancelled', FULL.slice(0, 3)],
    ['regra 3: não confirmado, com o evento relido', { mark: 'not_confirmed' }, 'not_confirmed', [...FULL, 'event']],
    ['regra 2 precede a 3 quando o cancelamento entra no meio', { mark: 'not_confirmed', states: ['published', 'cancelled'] }, 'event_cancelled', [...FULL, 'event']],
    ['regra 4: já utilizado', { mark: 'already_used' }, 'already_used', FULL],
    ['regra 5: entrada liberada', {}, 'admitted', FULL],
    ['marcação não acha o ingresso', { mark: 'ticket_not_found' }, 'invalid_for_event', FULL],
    ['rascunho: segue as regras do ingresso', { states: ['draft'] }, 'admitted', FULL],
  ])('%s', async (_label, scenario, outcome, expected) => {
    const { ports, calls } = fakePorts(scenario);
    expect(await runCheckIn(ports, 'org', 'evt_1', '  ab12cd34 \t')).toEqual({ ok: true, value: { outcome } });
    expect(calls).toEqual(expected);
  });

  it('quem não é dono recebe not_found antes de qualquer consulta ou marcação', async () => {
    const { ports, calls } = fakePorts({ owned: false });
    expect(await runCheckIn(ports, 'outro', 'evt_1', 'AB12CD34')).toEqual({ ok: false, error: 'not_found' });
    expect(calls).toEqual(['owner']);
  });

  it('normaliza o código: sem espaços nas pontas e em maiúsculas', () => {
    expect(normalizeCode(' \n aB3x9kQ0 ')).toBe('AB3X9KQ0');
    expect(normalizeCode('   ')).toBe('');
  });
});

describe('fragmento da seção', () => {
  const render = (state: Partial<Parameters<typeof checkinFragment>[0]>) =>
    checkinFragment({ eventId: 'evt_1', cancelled: false, ...state }).value;
  const messages = (page: string) =>
    [...page.matchAll(/data-testid="checkin-message"[^>]*>([^<]*)</g)].map((m) => m[1]);
  const hasForm = (page: string) => page.includes('data-testid="checkin-form"');

  it('as cinco mensagens são as de R10', () => {
    expect(OUTCOME_MESSAGES).toEqual({
      admitted: 'Entrada liberada',
      invalid_for_event: 'Ingresso inválido para este evento',
      event_cancelled: 'Evento cancelado',
      not_confirmed: 'Ingresso não confirmado',
      already_used: 'Ingresso já utilizado',
    });
  });

  it('evento ativo: só o formulário, com o campo code', () => {
    const page = render({});
    expect(page).toContain('action="/manage/events/evt_1/checkin"');
    expect(page).toContain('name="code"');
    expect(messages(page)).toEqual([]);
  });

  it('evento cancelado: a mensagem no lugar do campo', () => {
    const page = render({ cancelled: true });
    expect(hasForm(page)).toBe(false);
    expect(messages(page)).toEqual(['Evento cancelado']);
  });

  it.each(Object.keys(OUTCOME_MESSAGES) as CheckInOutcome[])(
    'resultado %s: exatamente um checkin-message, em evento ativo ou cancelado',
    (outcome) => {
      for (const cancelled of [false, true]) {
        const page = render({ cancelled, outcome });
        expect(messages(page)).toEqual([OUTCOME_MESSAGES[outcome]]);
        expect(hasForm(page)).toBe(!cancelled && outcome !== 'event_cancelled');
      }
    },
  );

  it('erro de formulário não é checkin-message', () => {
    const page = render({ error: 'Informe o código' });
    expect(page).toContain('data-testid="form-error"');
    expect(messages(page)).toEqual([]);
    expect(hasForm(page)).toBe(true);
  });
});

describe('rota da seção: falhas da operação (ADR 0013 item 3)', () => {
  const event = { id: 'evt_1', state: 'published' };

  async function send(ops: Partial<SectionOps>, body: unknown = { code: 'AB12CD34' }) {
    const app = Fastify({ logger: false });
    const rendered: RenderPageOptions[] = [];
    const manage: ManageApi = {
      addSection() {},
      async renderPage(_req, reply, opts) {
        rendered.push(opts);
        return reply.code(opts.status).type('text/html').send(html`${opts.fragment}`.value);
      },
    };
    app.addHook('preHandler', async (req) => {
      Object.assign(req as ManageRequest, { actor: { role: 'organizer', id: 'org' }, managedEvent: event });
    });
    const section = checkinSection(manage, {
      checkIn: async () => ({ ok: true, value: { outcome: 'admitted' } }),
      getOwnedEvent: async () => event as never,
      ...ops,
    });
    app.register(async (scope) => section.routes?.(scope), { prefix: '/s' });
    const res = await app.inject({ method: 'POST', url: '/s', payload: body as object });
    await app.close();
    return { res, rendered };
  }

  const failure = (code: string) => async () => {
    throw Object.assign(new Error('falha'), { code });
  };

  it.each(['57014', '55P03'])('%s vindo da operação: 503, sem nova tentativa', async (code) => {
    let calls = 0;
    const { res, rendered } = await send({
      checkIn: async () => {
        calls++;
        return failure(code)();
      },
    });
    expect(res.statusCode).toBe(503);
    expect(res.body).toContain('A entrada não foi registrada');
    expect(res.body).not.toContain('checkin-message');
    expect(calls).toBe(1);
    expect(rendered).toEqual([]);
  });

  it('outro erro é 500; e falha depois da marcação nunca diz que a entrada não foi registrada', async () => {
    for (const ops of [{ checkIn: failure('23505') }, { getOwnedEvent: failure('57014') }]) {
      const { res } = await send(ops);
      expect(res.statusCode).toBe(500);
      expect(res.body).not.toContain('não foi registrada');
    }
  });

  it('not_found da operação responde 404; código vazio nem chega a ela', async () => {
    const denied = await send({ checkIn: async () => ({ ok: false, error: 'not_found' }) });
    expect(denied.res.statusCode).toBe(404);
    for (const body of [{}, { code: '  ' }, { code: 7 }]) {
      const { res } = await send({ checkIn: failure('23505') }, body);
      expect(res.statusCode).toBe(422);
      expect(res.body).toContain('Informe o código');
    }
  });
});
