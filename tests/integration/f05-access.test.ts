import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelEvent, getEvent, publishEvent } from '../../src/modules/events/api.ts';
import {
  buildManageApp,
  createByForm,
  eventFields,
  get,
  newOrganizer,
  newParticipant,
  ORIGIN,
  post,
  seedPeople,
  shape,
  type ManageApp,
  type Person,
} from '../support/f05-manage.ts';

let app: ManageApp;
let a: Person;
let b: Person;
let participant: Person;
/** Rascunho, publicado e cancelado de A. */
let draft: { id: string; name: string };
let published: { id: string; name: string };
let cancelled: { id: string; name: string };
const SECRET_VENUE = 'Porao-secreto-9137';

beforeAll(async () => {
  app = await buildManageApp();
  ({ participant } = await seedPeople());
  [a, b] = [await newOrganizer(), await newOrganizer()];
  const secret = { location: SECRET_VENUE, capacity: '4321', price: '987,65' };
  draft = await createByForm(app, a, { ...secret, name: 'Segredo rascunho 5521' });
  published = await createByForm(app, a, { ...secret, name: 'Segredo publicado 7734' });
  cancelled = await createByForm(app, a, { ...secret, name: 'Segredo cancelado 9902' });
  await publishEvent(a.id, published.id);
  await publishEvent(a.id, cancelled.id);
  await cancelEvent(a.id, cancelled.id);
});
afterAll(async () => {
  await app.close();
});

/** Todas as rotas de gestão de um evento, inclusive as da seção. */
const routesOf = (id: string) =>
  [
    ['GET', `/manage/events/${id}`],
    ['POST', `/manage/events/${id}/publish`],
    ['POST', `/manage/events/${id}/cancel`],
    ['GET', `/manage/events/${id}/example`],
    ['POST', `/manage/events/${id}/example`],
  ] as const;

const send = (method: 'GET' | 'POST', url: string, who?: Person) =>
  method === 'GET' ? get(app, url, who) : post(app, url, who, { note: 'invasao' });

const states = async () =>
  Promise.all([draft, published, cancelled].map(async (e) => (await getEvent(e.id))?.state));

const leaks = [/Segredo/, new RegExp(SECRET_VENUE), /4321/, /987,65/];

describe('F05-A01 e XC-F05-F01: cada organizador vê só os próprios eventos', () => {
  it('a lista de A tem os três; a de B não tem nenhum deles', async () => {
    const mine = await get(app, '/manage', a);
    expect(mine.statusCode).toBe(200);
    for (const e of [draft, published, cancelled]) {
      expect(mine.payload).toContain(`data-event-id="${e.id}"`);
      expect(mine.payload).toContain(e.name);
    }

    const own = await createByForm(app, b, { name: `Evento de B ${Date.now()}` });
    const theirs = await get(app, '/manage', b);
    expect(theirs.statusCode).toBe(200);
    expect(theirs.payload).toContain(own.name);
    for (const e of [draft, published, cancelled]) expect(theirs.payload).not.toContain(e.id);
    for (const leak of leaks) expect(theirs.payload).not.toMatch(leak);
    expect((await get(app, '/manage', a)).payload).not.toContain(own.id);
  });

  it('parâmetro de consulta não troca o dono da lista', async () => {
    const res = await get(app, `/manage?ownerId=${a.id}&actorId=${a.id}`, b);
    for (const leak of leaks) expect(res.payload).not.toMatch(leak);
  });
});

describe('F05-A03 e F05-A09: de outro dono é indistinguível de inexistente', () => {
  it('B: status, cabeçalhos e corpo iguais em toda rota, evento real x inexistente x rota desconhecida', async () => {
    const unknownRoute = shape(await get(app, '/rota-que-nao-existe', b));
    expect(unknownRoute.status).toBe(404);
    for (const target of [draft, published, cancelled]) {
      const real = routesOf(target.id);
      const ghost = routesOf('evt_zzzzzzzzzz');
      for (const [i, [method, url]] of real.entries()) {
        const mine = shape(await send(method, url, b));
        const none = shape(await send(method, (ghost[i] as (typeof ghost)[number])[1], b));
        expect(mine, `${method} ${url}`).toEqual(none);
        expect(mine, `${method} ${url}`).toEqual(unknownRoute);
        for (const leak of leaks) expect(mine.body).not.toMatch(leak);
        expect(mine.body).not.toContain(target.id);
      }
    }
    expect(await states()).toEqual(['draft', 'published', 'cancelled']);
  });

  it('ids malformados, longos ou com byte nulo dão o mesmo 404 (nunca 500)', async () => {
    const expected = shape(await get(app, '/rota-que-nao-existe', b));
    for (const id of ['evt_inexistente', '%00', `${published.id}%00`, "'%20OR%201=1--", 'a'.repeat(90), '..%2F..', published.id.toUpperCase()]) {
      const res = shape(await get(app, `/manage/events/${id}`, b));
      expect(res.status, id).toBe(404);
      expect(res.body, id).toBe(expected.body);
      expect((await post(app, `/manage/events/${id}/cancel`, b)).statusCode, id).toBe(404);
    }
  });

  it('rota desconhecida sob o prefixo é 404 para o dono também', async () => {
    expect((await get(app, `/manage/events/${published.id}/nada`, a)).statusCode).toBe(404);
    expect((await get(app, `/manage/events/${published.id}/publish`, a)).statusCode).toBe(404);
  });

  it('HEAD segue a mesma guarda', async () => {
    const head = (url: string, who?: Person) =>
      app.app.inject({ method: 'HEAD', url, headers: who ? { cookie: who.cookie } : {} });
    expect((await head(`/manage/events/${published.id}`, b)).statusCode).toBe(404);
    expect((await head(`/manage/events/${published.id}`, a)).statusCode).toBe(200);
    expect((await head(`/manage/events/${published.id}`)).statusCode).toBe(303);
  });
});

describe('F05-A05: envio direto por quem não é dono é negado e nada muda', () => {
  it('publicar e cancelar por B e por participante: 404 e estado intacto', async () => {
    for (const who of [b, participant]) {
      expect((await post(app, `/manage/events/${draft.id}/publish`, who)).statusCode).toBe(404);
      expect((await post(app, `/manage/events/${published.id}/cancel`, who)).statusCode).toBe(404);
    }
    expect(await states()).toEqual(['draft', 'published', 'cancelled']);
  });

  it('campos forjados no corpo (ator, dono) não mudam o resultado', async () => {
    const res = await post(app, `/manage/events/${published.id}/cancel`, b, { actorId: a.id, ownerId: b.id });
    expect(res.statusCode).toBe(404);
    expect((await getEvent(published.id))?.state).toBe('published');
  });
});

describe('F05-A04 e XC-F05-F01: participante e visitante não acessam a área', () => {
  it('participante recebe o 404 idêntico em toda rota, inclusive lista e criação', async () => {
    const expected = shape(await get(app, '/rota-que-nao-existe', participant));
    const fresh = await newParticipant();
    for (const who of [participant, fresh]) {
      for (const url of ['/manage', '/manage/events/new']) {
        expect(shape(await get(app, url, who)), url).toEqual(expected);
      }
      expect(shape(await post(app, '/manage/events/new', who, eventFields({ name: 'Do participante' })))).toEqual(expected);
      for (const [method, url] of routesOf(published.id)) {
        expect(shape(await send(method, url, who)), `${method} ${url}`).toEqual(expected);
      }
    }
    expect((await get(app, '/manage', a)).payload).not.toContain('Do participante');
    expect(await states()).toEqual(['draft', 'published', 'cancelled']);
  });

  it('visitante: 303 ao login com next local; em POST, next é a página do evento', async () => {
    const page = `/manage/events/${published.id}`;
    const cases: Array<['GET' | 'POST', string, string]> = [
      ['GET', '/manage', '/manage'],
      ['GET', '/manage?x=1', '/manage'],
      ['GET', '/manage/events/new', '/manage/events/new'],
      ['POST', '/manage/events/new', '/manage/events/new'],
      ['GET', page, page],
      ['GET', `${page}/example`, `${page}/example`],
      ['POST', `${page}/publish`, page],
      ['POST', `${page}/cancel`, page],
      ['POST', `${page}/example`, page],
      ['GET', '/manage/events/evt_zzzzzzzzzz', '/manage/events/evt_zzzzzzzzzz'],
    ];
    for (const [method, url, next] of cases) {
      const res = await send(method, url);
      expect(res.statusCode, `${method} ${url}`).toBe(303);
      expect(res.headers.location, `${method} ${url}`).toBe(`/login?next=${encodeURIComponent(next)}`);
      for (const leak of leaks) expect(res.payload).not.toMatch(leak);
    }
    expect(await states()).toEqual(['draft', 'published', 'cancelled']);
  });

  it('cookie de sessão inválido vale como visitante', async () => {
    const res = await get(app, `/manage/events/${published.id}`, { id: 'x', cookie: 'sid=forjado' });
    expect(res.statusCode).toBe(303);
  });
});

describe('ADR 0006: checagem de Origin nos formulários da gestão', () => {
  it('sem Origin, com Origin alheio ou "null": 403 e nada muda, mesmo para o dono', async () => {
    const before = (await get(app, '/manage', a)).payload;
    const bad: Array<Record<string, string>> = [
      {},
      { origin: 'http://evil.example' },
      { origin: 'null' },
      { origin: 'http://localhost:8081' },
      { referer: 'http://evil.example/manage' },
    ];
    for (const headers of bad) {
      for (const [url, fields] of [
        ['/manage/events/new', eventFields({ name: 'Forjado por CSRF' })],
        [`/manage/events/${draft.id}/publish`, {}],
        [`/manage/events/${published.id}/cancel`, {}],
        [`/manage/events/${published.id}/example`, { note: 'x' }],
      ] as Array<[string, Record<string, string>]>) {
        const res = await post(app, url, a, fields, headers);
        expect(res.statusCode, `${url} ${JSON.stringify(headers)}`).toBe(403);
      }
    }
    expect((await get(app, '/manage', a)).payload).toBe(before);
    expect(await states()).toEqual(['draft', 'published', 'cancelled']);
  });

  it('com Origin do produto ou só Referer do produto, o dono é atendido', async () => {
    const allowed: Array<Record<string, string>> = [{ origin: ORIGIN }, { referer: `${ORIGIN}/manage` }];
    for (const headers of allowed) {
      const res = await post(app, `/manage/events/${published.id}/example`, a, { note: 'ok' }, headers);
      expect(res.statusCode).toBe(200);
    }
  });
});
