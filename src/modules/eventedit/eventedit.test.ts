import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { html } from '../../core/html.ts';
import type { EventView } from '../events/api.ts';
import type { ManageApi, ManageRequest, RenderPageOptions } from '../manage/api.ts';
import { currentValues, priceInput, readEditForm, toPatch } from './domain/form.ts';
import { eventEditSection, type SectionOps } from './section.ts';

const OFFSET = '-03:00';

const event: EventView = {
  id: 'evt_1',
  ownerId: 'org',
  name: '"Show" <b>',
  venue: 'Bar',
  startsAt: new Date('2030-06-01T23:30:00.000Z'),
  capacity: 5,
  priceCents: 100_000_000,
  state: 'published',
};

describe('conversão do formulário (sem regra própria)', () => {
  it('só os campos enviados entram; enviado vazio ou não textual vira vazio; o resto é ignorado', () => {
    expect(readEditForm({ capacity: '3' })).toEqual({ capacity: '3' });
    expect(readEditForm({ name: '', capacity: 3, price: null })).toEqual({ name: '', capacity: '', price: '' });
    expect(readEditForm({ ownerId: 'x', state: 'draft', venue: 'y', id: 'z' })).toEqual({});
    expect(readEditForm({ name: 'a\u0000b' })).toEqual({ name: 'ab' });
    for (const body of [undefined, null, 'name=x', 7]) expect(readEditForm(body)).toEqual({});
  });

  it('location vira venue, a data é lida em -03:00 e o preço segue como texto', () => {
    expect(toPatch({}, OFFSET)).toEqual({});
    expect(
      toPatch({ name: 'N', location: 'L', startsAt: '2030-06-01T20:30', capacity: ' 12 ', price: '150,00' }, OFFSET),
    ).toEqual({ name: 'N', venue: 'L', startsAt: event.startsAt, capacity: 12, price: '150,00' });
  });

  it.each(['', '2,5', '-1', '1e3', 'dez', '0x10'])('lotação "%s" vira NaN, para F02 recusar', (capacity) => {
    expect(toPatch({ capacity }, OFFSET).capacity).toBeNaN();
  });

  it.each(['', 'ontem', '2030-02-31T10:00', '2030-06-01'])('data "%s" vira data inválida', (startsAt) => {
    expect(toPatch({ startsAt }, OFFSET).startsAt?.getTime()).toBeNaN();
  });

  it('valores atuais voltam no formato que o formulário aceita, sem separador de milhar', () => {
    expect(currentValues(event, OFFSET)).toEqual({
      name: event.name,
      location: 'Bar',
      startsAt: '2030-06-01T20:30',
      capacity: '5',
      price: '1000000,00',
    });
    expect([priceInput(1), priceInput(10), priceInput(10_000), priceInput(15_005)]).toEqual([
      '0,01',
      '0,10',
      '100,00',
      '150,05',
    ]);
  });
});

describe('rotas da seção com operações trocadas', () => {
  async function send(ops: Partial<SectionOps>, fields: Record<string, string> = { capacity: '1' }) {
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
    const section = eventEditSection(manage, OFFSET, {
      updateEvent: async () => ({ ok: true, value: event }),
      getOwnedEvent: async () => event,
      seatsFor: async () => new Map([[event.id, { occupied: 2, available: 3 }]]),
      ...ops,
    });
    app.register(async (scope) => section.routes?.(scope), { prefix: '/s' });
    const res = await app.inject({ method: 'POST', url: '/s', payload: fields });
    await app.close();
    return { res, rendered, section };
  }

  const failure = (code: string) => async () => {
    throw Object.assign(new Error('falha'), { code });
  };

  it('sucesso é 303 para a página do evento', async () => {
    const { res, rendered } = await send({});
    expect([res.statusCode, res.headers.location, rendered.length]).toEqual([303, '/manage/events/evt_1', 0]);
  });

  it.each(['57014', '55P03'])('%s na edição: 503 "A alteração não foi salva"', async (code) => {
    const { res } = await send({ updateEvent: failure(code) });
    expect(res.statusCode).toBe(503);
    expect(res.payload).toContain('A alteração não foi salva');
  });

  it('outra falha da edição, ou prazo vencido depois dela, não usa essa página', async () => {
    for (const ops of [
      { updateEvent: failure('23505') },
      {
        updateEvent: async () => ({ ok: false as const, error: 'invalid_name' as const }),
        getOwnedEvent: failure('57014'),
      },
    ]) {
      const { res } = await send(ops);
      expect(res.statusCode).toBe(500);
      expect(res.payload).not.toContain('A alteração não foi salva');
    }
  });

  it('not_found da operação é o 404 comum', async () => {
    const { res, rendered } = await send({ updateEvent: async () => ({ ok: false, error: 'not_found' }) });
    expect([res.statusCode, rendered.length]).toEqual([404, 0]);
    expect(res.payload).toContain('Página não encontrada');
  });

  it('R03: a mensagem leva as ocupadas, e o formulário reexibe o enviado, escapado', async () => {
    const { res } = await send(
      { updateEvent: async () => ({ ok: false, error: 'capacity_below_occupied' }) },
      { capacity: '1', name: '"><i>' },
    );
    expect(res.statusCode).toBe(422);
    expect(res.payload).toContain('A lotação não pode ser menor que as vagas ocupadas (2)');
    expect(res.payload).toContain('name="capacity" value="1"');
    expect(res.payload).toContain('name="name" value="&quot;&gt;&lt;i&gt;"');
    expect(res.payload).toContain('name="location" value="Bar"');
  });

  it('cancelamento comitado depois da recusa: só a mensagem de cancelado, sem formulário', async () => {
    const { res, section } = await send({
      updateEvent: async () => ({ ok: false, error: 'invalid_name' }),
      getOwnedEvent: async () => ({ ...event, state: 'cancelled' }),
    });
    expect(res.statusCode).toBe(422);
    expect(res.payload).toContain('Evento cancelado: edição indisponível');
    expect(res.payload).not.toContain('edit-form');
    expect(section.isAvailable?.({ ...event, state: 'cancelled' })).toBe(false);
    expect(section.isAvailable?.({ ...event, state: 'draft' })).toBe(true);
  });
});
