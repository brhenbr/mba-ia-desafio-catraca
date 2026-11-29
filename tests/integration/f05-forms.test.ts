import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb } from '../../src/core/db.ts';
import type { Db } from '../../src/core/types.ts';
import { getEvent, listOnSale, listOwnedEvents } from '../../src/modules/events/api.ts';
import { databaseUrl } from '../support/app-env.ts';
import { burst, fulfilled } from '../support/burst.ts';
import { FakeClock } from '../support/fakes.ts';
import {
  buildManageApp,
  createByForm,
  eventFields,
  get,
  hasTestId,
  localDate,
  post,
  seedPeople,
  testIds,
  type ManageApp,
  type Person,
} from '../support/f05-manage.ts';
import { randomSuffix } from '../support/fixture-modules.ts';
import { rounds } from '../support/gate-level.ts';

let app: ManageApp;
let db: Db;
let a: Person;
beforeAll(async () => {
  app = await buildManageApp();
  db = createDb(databaseUrl(), { max: 5 });
  ({ a } = await seedPeople());
});
afterAll(async () => {
  await db.close();
  await app.close();
});

/** Eventos de A que carregam o marcador no nome ou no local (A é dividido entre arquivos). */
const ownedWith = async (marker: string) =>
  (await listOwnedEvents(a.id)).filter((e) => e.name.includes(marker) || e.venue.includes(marker)).length;

/** Campos válidos, todos com o marcador nos textos livres, mais o que o caso troca. */
const markedFields = (marker: string, over: Record<string, string>) => {
  const fields = eventFields({ name: `Nome ${marker}`, location: `Local ${marker}` });
  return { ...fields, ...over };
};
const onSale = async (id: string) => (await listOnSale()).some((e) => e.id === id);
const page = async (id: string) => (await get(app, `/manage/events/${id}`, a)).payload;

describe('F05-A06: criação pelo formulário', () => {
  it('o formulário tem os campos do contrato §13 e posta para a própria rota', async () => {
    const res = await get(app, '/manage/events/new', a);
    expect(res.statusCode).toBe(200);
    expect(res.payload).toContain('action="/manage/events/new"');
    for (const field of ['name', 'location', 'startsAt', 'capacity', 'price']) {
      expect(res.payload).toContain(`name="${field}"`);
    }
    expect(hasTestId(res.payload, 'form-error')).toBe(false);
  });

  it('dados válidos: 303 para a página do evento, que nasce rascunho, com os valores guardados', async () => {
    const startsAt = localDate(45);
    const { id, name } = await createByForm(app, a, { location: 'Porão', startsAt, capacity: '2', price: '100,00' });
    const event = await getEvent(id);
    expect(event).toMatchObject({ ownerId: a.id, name, venue: 'Porão', capacity: 2, priceCents: 10000, state: 'draft' });
    expect(event?.startsAt.toISOString()).toBe(new Date(`${startsAt}:00-03:00`).toISOString());
    expect(testIds(await page(id), 'event-state')).toEqual(['rascunho']);
    expect(await page(id)).toContain('R$ 100,00');
    expect(await onSale(id)).toBe(false);
  });

  it.each<[string, Record<string, string>, string]>([
    ['data de ontem', { startsAt: localDate(-1) }, 'A data deve ser futura'],
    ['data de agora', { startsAt: localDate(0) }, 'A data deve ser futura'],
    ['data ausente', { startsAt: '' }, 'A data deve ser futura'],
    ['data mal formada', { startsAt: '2030-02-31T10:00' }, 'A data deve ser futura'],
    ['nome vazio', { name: '   ' }, 'Informe o nome'],
    ['nome só com byte nulo', { name: '\u0000' }, 'Informe o nome'],
    ['local vazio', { location: '' }, 'Informe o local'],
    ['lotação 0', { capacity: '0' }, 'Lotação deve ser um inteiro de 1 ou mais'],
    ['lotação fracionária', { capacity: '2.5' }, 'Lotação deve ser um inteiro de 1 ou mais'],
    ['preço zero', { price: '0' }, 'Preço inválido (até 2 casas, maior que zero)'],
    ['preço com 3 casas', { price: '10,123' }, 'Preço inválido (até 2 casas, maior que zero)'],
    ['tudo vazio: primeiro da precedência', { name: '', location: '', startsAt: '', capacity: '', price: '' }, 'Informe o nome'],
  ])('%s: 422 com form-error e nada é criado', async (_label, over, message) => {
    const marker = `m-${randomSuffix()}`;
    const res = await post(app, '/manage/events/new', a, markedFields(marker, over));
    expect(res.statusCode).toBe(422);
    expect(testIds(res.payload, 'form-error')).toEqual([message]);
    expect(res.headers.location).toBeUndefined();
    expect(await ownedWith(marker)).toBe(0);
  });

  it('no 422 o formulário reexibe os valores enviados', async () => {
    const fields = eventFields({ name: 'Nome mantido', location: 'Local mantido', capacity: '7', price: 'abc' });
    const res = await post(app, '/manage/events/new', a, fields);
    for (const [name, value] of Object.entries(fields)) {
      expect(res.payload).toContain(`name="${name}" value="${value}"`);
    }
  });

  it('POST sem corpo e corpo JSON com tipos errados não criam nada', async () => {
    const headers = { host: 'localhost:80', origin: 'http://localhost:80', cookie: a.cookie };
    const empty = await app.app.inject({ method: 'POST', url: '/manage/events/new', headers });
    expect(empty.statusCode).toBe(422);
    const marker = `m-${randomSuffix()}`;
    const json = await app.app.inject({
      method: 'POST',
      url: '/manage/events/new',
      headers,
      payload: markedFields(marker, { capacity: 5 as unknown as string }),
    });
    expect(json.statusCode).toBe(422);
    expect(await ownedWith(marker)).toBe(0);
  });
});

describe('F05-A02 e R04: endereço próprio e estável', () => {
  it('cada evento tem a sua URL; recarregar e reabrir pela lista dão a mesma página', async () => {
    const one = await createByForm(app, a);
    const two = await createByForm(app, a);
    expect(one.id).not.toBe(two.id);
    const first = await page(one.id);
    expect(first).toContain(one.name);
    expect(first).not.toContain(two.name);
    expect(await page(one.id)).toBe(first);
    expect((await get(app, '/manage', a)).payload).toContain(`href="/manage/events/${one.id}"`);
  });
});

describe('F05-A07 e XC-F05-F02: publicar e cancelar pela tela', () => {
  it('rascunho -> publicado -> cancelado, com F02, à venda e formulários coerentes a cada passo', async () => {
    const { id } = await createByForm(app, a);
    let html = await page(id);
    expect(testIds(html, 'event-state')).toEqual(['rascunho']);
    expect(hasTestId(html, 'publish-form')).toBe(true);
    expect(html).toContain(`action="/manage/events/${id}/publish"`);
    expect(hasTestId(html, 'cancel-form')).toBe(false);
    expect(await onSale(id)).toBe(false);

    const published = await post(app, `/manage/events/${id}/publish`, a);
    expect(published.statusCode).toBe(303);
    expect(published.headers.location).toBe(`/manage/events/${id}`);
    html = await page(id);
    expect(testIds(html, 'event-state')).toEqual(['publicado']);
    expect(hasTestId(html, 'publish-form')).toBe(false);
    expect(html).toContain(`action="/manage/events/${id}/cancel"`);
    expect((await getEvent(id))?.state).toBe('published');
    expect(await onSale(id)).toBe(true);

    const cancelled = await post(app, `/manage/events/${id}/cancel`, a);
    expect(cancelled.statusCode).toBe(303);
    expect(cancelled.headers.location).toBe(`/manage/events/${id}`);
    html = await page(id);
    expect(testIds(html, 'event-state')).toEqual(['cancelado']);
    for (const marker of ['publish-form', 'cancel-form', 'edit-form']) {
      expect(hasTestId(html, marker), marker).toBe(false);
    }
    expect((await getEvent(id))?.state).toBe('cancelled');
    expect(await onSale(id)).toBe(false);
  });

  it('ação fora do estado: 422 com form-error, a página atual e nada muda', async () => {
    const { id } = await createByForm(app, a);
    const expectRefused = async (action: string, state: string) => {
      const res = await post(app, `/manage/events/${id}/${action}`, a);
      expect(res.statusCode, `${action} em ${state}`).toBe(422);
      expect(testIds(res.payload, 'form-error')).toEqual(['Ação não permitida neste estado']);
      expect(testIds(res.payload, 'event-state')).toEqual([state]);
    };
    await expectRefused('cancel', 'rascunho');
    await post(app, `/manage/events/${id}/publish`, a);
    await expectRefused('publish', 'publicado');
    await post(app, `/manage/events/${id}/cancel`, a);
    await expectRefused('publish', 'cancelado');
    await expectRefused('cancel', 'cancelado');
  });

  it('cancelamentos simultâneos pela tela: um 303 e os demais 422', async () => {
    for (let round = 0; round < rounds({ fast: 3, full: 20 }); round++) {
      const { id } = await createByForm(app, a);
      await post(app, `/manage/events/${id}/publish`, a);
      const results = fulfilled(await burst(4, () => post(app, `/manage/events/${id}/cancel`, a)));
      expect(results.map((r) => r.statusCode).sort()).toEqual([303, 422, 422, 422]);
    }
  });

  it('evento travado além do prazo do banco: 503, sem efeito (ADR 0013)', async () => {
    const { id } = await createByForm(app, a);
    await post(app, `/manage/events/${id}/publish`, a);
    const res = await db.tx(async (tx) => {
      await tx.query('SELECT 1 FROM events WHERE id = $1 FOR UPDATE', [id]);
      return post(app, `/manage/events/${id}/cancel`, a);
    });
    expect(res.statusCode).toBe(503);
    expect(res.payload).toContain('Tente de novo');
    expect((await getEvent(id))?.state).toBe('published');
  });
});

describe('escape de HTML: dado do organizador nunca vira marcação', () => {
  const name = `<script>alert("x")</script> & 'aspas'`;
  const venue = `"><img src=x onerror=alert(1)>`;
  const escapedName = '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;aspas&#39;';
  const escapedVenue = '&quot;&gt;&lt;img src=x onerror=alert(1)&gt;';

  const expectSafe = (html: string) => {
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
  };

  it('na lista, na página (corpo e título) e no formulário reexibido', async () => {
    const { id } = await createByForm(app, a, { name, location: venue });
    for (const html of [await page(id), (await get(app, '/manage', a)).payload]) {
      expectSafe(html);
      expect(html).toContain(escapedName);
      expect(html).toContain(escapedVenue);
    }
    expect(await page(id)).toContain(`<title>${escapedName} | Catraca</title>`);

    const refused = await post(app, '/manage/events/new', a, eventFields({ name, location: venue, startsAt: venue, capacity: venue, price: venue }));
    expect(refused.statusCode).toBe(422);
    expectSafe(refused.payload);
    expect(refused.payload).toContain(`name="price" value="${escapedVenue}"`);
  });

  it('o texto da seção de exemplo e o next do login também', async () => {
    const { id } = await createByForm(app, a);
    const echo = await post(app, `/manage/events/${id}/example`, a, { note: name });
    expectSafe(echo.payload);
    expect(echo.payload).toContain(escapedName);
    const visitor = await get(app, '/manage/events/"><script>');
    expect(visitor.statusCode).toBe(303);
    expect(String(visitor.headers.location)).not.toMatch(/[<>"]/);
  });
});

// Por último no arquivo: o segundo buildApp passa a ser o dono dos serviços dos módulos
// (singletons de F01 e F02: um app por processo).
describe('F05-A07: rascunho com data vencida não publica', () => {
  it('422 "A data deve ser futura" e continua rascunho', async () => {
    const clock = new FakeClock(new Date());
    const other = await buildManageApp({ clock });
    try {
      const { a: owner } = await seedPeople();
      const { id } = await createByForm(other, owner, { startsAt: localDate(2) });
      clock.advance(3 * 86_400_000);
      const res = await post(other, `/manage/events/${id}/publish`, owner);
      expect(res.statusCode).toBe(422);
      expect(testIds(res.payload, 'form-error')).toEqual(['A data deve ser futura']);
      expect(testIds(res.payload, 'event-state')).toEqual(['rascunho']);
    } finally {
      await other.close();
    }
  });
});
