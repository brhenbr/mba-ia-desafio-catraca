/**
 * XC-F05-F01 e XC-F05-F02 com as contas da seed, por HTTP nas duas pontas: sessão aberta pela
 * superfície de F01 e efeito conferido pela superfície de F02.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readDemoCredentials } from '../../src/core/config.ts';
import { cookieOf, internalHeaders } from '../support/accounts-app.ts';
import {
  buildManageApp,
  createByForm,
  get,
  post,
  testIds,
  type ManageApp,
  type Person,
} from '../support/f05-manage.ts';

let app: ManageApp;
beforeAll(async () => {
  app = await buildManageApp();
});
afterAll(async () => {
  await app.close();
});

async function signIn(who: { email: string; password: string } | undefined): Promise<Person> {
  const res = await app.app.inject({
    method: 'POST',
    url: '/internal/accounts/login',
    headers: internalHeaders(),
    payload: { email: who?.email, password: who?.password },
  });
  expect(res.statusCode).toBe(200);
  return { id: (res.json() as { userId: string }).userId, cookie: cookieOf(res.headers['set-cookie']) };
}

const internal = async (url: string) =>
  (await app.app.inject({ method: 'GET', url, headers: internalHeaders() })).json();

const onSaleIds = async () =>
  ((await internal('/internal/events/on-sale')) as { events: Array<{ id: string }> }).events.map((e) => e.id);

const stateOf = async (id: string) => ((await internal(`/internal/events/${id}`)) as { state: string }).state;

describe('XC-F05-F01: sessão e papel de F01 na área do organizador', () => {
  it('organizador da seed vê os seus eventos; participante e visitante são negados; logout encerra', async () => {
    const { organizers, participant } = readDemoCredentials();
    const a = await signIn(organizers[0]);
    const { id, name } = await createByForm(app, a);
    const list = await get(app, '/manage', a);
    expect(list.statusCode).toBe(200);
    expect(list.payload).toContain(name);

    const b = await signIn(organizers[1]);
    expect((await get(app, '/manage', b)).payload).not.toContain(id);
    expect((await get(app, `/manage/events/${id}`, b)).statusCode).toBe(404);

    const p = await signIn(participant);
    expect((await get(app, '/manage', p)).statusCode).toBe(404);
    expect((await get(app, '/manage')).statusCode).toBe(303);

    await app.app.inject({
      method: 'POST',
      url: '/internal/accounts/logout',
      headers: internalHeaders({ cookie: a.cookie }),
    });
    const after = await get(app, '/manage', a);
    expect(after.statusCode).toBe(303);
    expect(after.headers.location).toBe('/login?next=%2Fmanage');
  });
});

describe('XC-F05-F02: criar, publicar e cancelar pela tela mudam F02', () => {
  it('o estado muda a cada ação; publicado entra em à venda e cancelado sai', async () => {
    const a = await signIn(readDemoCredentials().organizers[0]);
    const { id } = await createByForm(app, a, { price: '150,00', capacity: '3' });
    expect(await stateOf(id)).toBe('draft');
    expect(await onSaleIds()).not.toContain(id);

    expect((await post(app, `/manage/events/${id}/publish`, a)).statusCode).toBe(303);
    expect(await stateOf(id)).toBe('published');
    expect(await onSaleIds()).toContain(id);
    expect(await internal(`/internal/events/${id}`)).toMatchObject({ ownerId: a.id, priceCents: 15000, capacity: 3 });

    expect((await post(app, `/manage/events/${id}/cancel`, a)).statusCode).toBe(303);
    expect(await stateOf(id)).toBe('cancelled');
    expect(await onSaleIds()).not.toContain(id);
    expect(testIds((await get(app, `/manage/events/${id}`, a)).payload, 'event-state')).toEqual(['cancelado']);
  });
});
