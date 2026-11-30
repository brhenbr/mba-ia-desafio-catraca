import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getEvent } from '../../src/modules/events/api.ts';
import {
  buildManageApp,
  createByForm,
  get,
  post,
  seedPeople,
  sectionIds,
  shape,
  testIds,
  type ManageApp,
  type Person,
  type SectionModule,
} from '../support/f05-manage.ts';

/**
 * Módulo novo com três seções, como as de F09, F08 e F10: uma só leitura, uma com POST que
 * responde 200 pela `renderPage` e uma indisponível em evento cancelado. Usa só `getManageApi`.
 */
const NEW_FEATURE: SectionModule = {
  name: 'probe_feature',
  register: `
    const manage = getManageApi(ctx);
    manage.addSection({
      id: 'probe-last', title: 'Padrão (order 100)',
      async render() { return html\`<p>padrao</p>\`; },
    });
    manage.addSection({
      id: 'probe-first', title: 'Primeira', order: 10,
      async render(req) {
        return html\`<p data-testid="probe-owner">\${req.actor.role} \${req.actor.id} \${req.managedEvent.id}</p>\`;
      },
    });
    manage.addSection({
      id: 'probe-edit', title: 'Edição de mentira', order: 30,
      isAvailable: (event) => event.state !== 'cancelled',
      async render(req) {
        return html\`<form data-testid="probe-form"><input name="capacity" value="\${req.managedEvent.capacity}"></form>\`;
      },
      routes(scope) {
        let calls = 0;
        const root = { prefixTrailingSlash: 'no-slash' };
        scope.get('/', root, async (req, reply) => manage.renderPage(req, reply, {
          status: 200, sectionId: 'probe-edit', fragment: html\`<p data-testid="probe-get">chamadas \${++calls}</p>\`,
        }));
        scope.post('/', root, async (req, reply) => {
          calls++;
          const message = req.body.cancel ? 'cancelado no meio' : 'recebido ' + req.body.code;
          if (req.body.cancel) {
            await ctx.db.query("UPDATE events SET state = 'cancelled', cancelled_at = now() WHERE id = $1", [req.managedEvent.id]);
          }
          return manage.renderPage(req, reply, {
            status: req.body.fail ? 422 : 200, sectionId: 'probe-edit',
            fragment: html\`<p data-testid="probe-message">\${message}</p>\`,
          });
        });
        scope.get('/calls', async () => ({ calls }));
        scope.put('/deep/:item', async (req) => ({ owner: req.managedEvent.ownerId, item: req.params.item }));
      },
    });
  `,
};

let app: ManageApp;
let a: Person;
let b: Person;
let participant: Person;
beforeAll(async () => {
  app = await buildManageApp({ extra: [NEW_FEATURE] });
  ({ a, b, participant } = await seedPeople());
});
afterAll(async () => {
  await app.close();
});

const published = async () => {
  const event = await createByForm(app, a, { capacity: '7' });
  await post(app, `/manage/events/${event.id}/publish`, a);
  return event;
};

describe('F05-A08: seção nova entra sem editar arquivo existente', () => {
  it('aparece na página do dono, na ordem (order, depois id), cada uma no seu invólucro', async () => {
    const { id } = await createByForm(app, a, { capacity: '7' });
    const res = await get(app, `/manage/events/${id}`, a);
    expect(sectionIds(res.payload)).toEqual(['probe-first', 'probe-edit', 'probe-last', 'example']);
    expect(testIds(res.payload, 'probe-owner')).toEqual([`organizer ${a.id} ${id}`]);
    expect(res.payload).toContain('name="capacity" value="7"');
    expect(res.payload).toContain('<h2>Primeira</h2>');
  });

  it('tem rota própria, com formulário lido, e renderPage devolve a página completa (200 e 422)', async () => {
    const { id } = await published();
    for (const [fields, status] of [[{ code: 'ABC123' }, 200], [{ code: 'ABC123', fail: '1' }, 422]] as const) {
      const res = await post(app, `/manage/events/${id}/probe-edit`, a, fields);
      expect(res.statusCode).toBe(status);
      expect(testIds(res.payload, 'probe-message')).toEqual(['recebido ABC123']);
      expect(testIds(res.payload, 'event-state')).toEqual(['publicado']);
      expect(sectionIds(res.payload)).toEqual(['probe-first', 'probe-edit', 'probe-last', 'example']);
      // o fragmento troca o da seção alvo; as outras são desenhadas normalmente
      expect(res.payload).not.toContain('data-testid="probe-form"');
      expect(res.payload).toContain('data-testid="example-form"');
    }
  });

  it('a guarda é herdada: outro organizador, participante e visitante não passam e o manipulador não roda', async () => {
    const { id } = await published();
    const calls = async () =>
      ((await get(app, `/manage/events/${id}/probe-edit/calls`, a)).json() as { calls: number }).calls;
    const before = await calls();
    const notFound = shape(await get(app, '/rota-que-nao-existe', b));
    const requests = (who?: Person) => [
      get(app, `/manage/events/${id}/probe-edit`, who),
      get(app, `/manage/events/${id}/probe-edit/calls`, who),
      post(app, `/manage/events/${id}/probe-edit`, who, { cancel: '1' }),
      app.app.inject({
        method: 'PUT',
        url: `/manage/events/${id}/probe-edit/deep/1`,
        headers: { host: 'localhost:80', origin: 'http://localhost:80', ...(who ? { cookie: who.cookie } : {}) },
      }),
    ];
    for (const who of [b, participant]) {
      for (const res of await Promise.all(requests(who))) expect(shape(res)).toEqual(notFound);
    }
    for (const res of await Promise.all(requests())) {
      expect(res.statusCode).toBe(303);
      expect(String(res.headers.location)).toMatch(/^\/login\?next=%2Fmanage%2Fevents%2F/);
    }
    expect(await calls()).toBe(before);
    expect((await getEvent(id))?.state).toBe('published');
    const deep = await app.app.inject({
      method: 'PUT',
      url: `/manage/events/${id}/probe-edit/deep/9`,
      headers: { host: 'localhost:80', origin: 'http://localhost:80', cookie: a.cookie },
    });
    expect(deep.json()).toEqual({ owner: a.id, item: '9' });
  });

  it('F05-A09: toda rota de seção responde igual para evento alheio e inexistente', async () => {
    const { id } = await published();
    for (const suffix of ['probe-edit', 'probe-edit/calls', 'example', 'probe-first']) {
      const alien = shape(await get(app, `/manage/events/${id}/${suffix}`, b));
      expect(alien, suffix).toEqual(shape(await get(app, `/manage/events/evt_zzzzzzzzzz/${suffix}`, b)));
      expect(alien.status).toBe(404);
    }
  });
});

describe('isAvailable e renderPage com estado atual', () => {
  it('seção indisponível some sem invólucro; o fragmento do POST vai ao topo', async () => {
    const { id, name } = await published();
    await post(app, `/manage/events/${id}/cancel`, a);
    const page = (await get(app, `/manage/events/${id}`, a)).payload;
    expect(sectionIds(page)).toEqual(['probe-first', 'probe-last', 'example']);
    expect(page).not.toContain('probe-form');

    const res = await post(app, `/manage/events/${id}/probe-edit`, a, { code: 'Z', fail: '1' });
    expect(res.statusCode).toBe(422);
    expect(testIds(res.payload, 'probe-message')).toEqual(['recebido Z']);
    expect(sectionIds(res.payload)).toEqual(['probe-first', 'probe-last', 'example']);
    expect(res.payload.indexOf('probe-message')).toBeLessThan(res.payload.indexOf(`<h1>${name}</h1>`));
  });

  it('renderPage relê o evento: estado mudado durante o manipulador já aparece', async () => {
    const { id } = await published();
    const res = await post(app, `/manage/events/${id}/probe-edit`, a, { cancel: '1' });
    expect(testIds(res.payload, 'event-state')).toEqual(['cancelado']);
    expect(sectionIds(res.payload)).not.toContain('probe-edit');
    expect(testIds(res.payload, 'probe-message')).toEqual(['cancelado no meio']);
  });
});

describe('seção de exemplo entregue por F05', () => {
  it('aparece por último; GET e POST 200 repetem a página; texto vazio é 422', async () => {
    const { id } = await published();
    const first = await get(app, `/manage/events/${id}/example`, a);
    expect(first.statusCode).toBe(200);
    expect(sectionIds(first.payload).at(-1)).toBe('example');

    const ok = await post(app, `/manage/events/${id}/example`, a, { note: 'olá' });
    expect(ok.statusCode).toBe(200);
    expect(testIds(ok.payload, 'example-echo')).toEqual(['olá']);

    const empty = await post(app, `/manage/events/${id}/example`, a, { note: '  ' });
    expect(empty.statusCode).toBe(422);
    expect(testIds(empty.payload, 'form-error')).toEqual(['Informe o texto']);
  });
});

describe('addSection derruba a subida quando mal usado', () => {
  const register = (id: string) =>
    `getManageApi(ctx).addSection({ id: '${id}', title: 'x', async render() { return html\`\`; }, routes(s) { s.get('/x', async () => 'x'); } });`;

  it.each([
    ['id repetido', 'example', /já registrada/],
    ['id reservado', 'cancel', /reservado/],
    ['id inválido', '../manage', /id inválido/],
  ])('%s', async (_label, id, message) => {
    await expect(
      buildManageApp({ extra: [{ name: 'probe_bad', register: register(id) }] }),
    ).rejects.toThrow(message);
  });

  it('depois da aplicação pronta, addSection lança', async () => {
    const holder = globalThis as { f05Late?: () => void };
    const late = await buildManageApp({
      extra: [{ name: 'probe_late', register: `const m = getManageApi(ctx); globalThis.f05Late = () => m.addSection({ id: 'late', title: 'x', async render() { return html\`\`; } });` }],
    });
    try {
      expect(() => holder.f05Late?.()).toThrow(/durante register/);
    } finally {
      delete holder.f05Late;
      await late.close();
    }
  });
});

describe('duas aplicações não compartilham seções', () => {
  it('um buildApp sem o módulo novo não herda seções; no perfil padrão não há seção nem rota de exemplo', async () => {
    const plain = await buildManageApp({ profile: 'default' });
    try {
      const { a: owner } = await seedPeople();
      const { id } = await createByForm(plain, owner);
      const managed = await get(plain, `/manage/events/${id}`, owner);
      expect(managed.statusCode).toBe(200);
      expect(sectionIds(managed.payload)).toEqual([]);
      expect(managed.payload).not.toMatch(/Seção de exemplo|example-form/);

      // A rota não existe: o dono recebe a mesma resposta de um caminho desconhecido.
      const url = `/manage/events/${id}/example`;
      expect(shape(await get(plain, url, owner))).toEqual(shape(await get(plain, '/rota-que-nao-existe', owner)));
      expect(shape(await post(plain, url, owner, { note: 'x' }))).toEqual(
        shape(await post(plain, '/rota-que-nao-existe', owner, { note: 'x' })),
      );
      expect((await get(plain, url)).statusCode).toBe(404);
    } finally {
      await plain.close();
    }
  });
});
