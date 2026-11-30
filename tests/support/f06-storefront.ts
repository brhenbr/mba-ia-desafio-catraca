/**
 * Utilitários de F06: a vitrine exercida como o navegador, sobre a aplicação inteira em banco
 * próprio (`buildTicketsApp`, de F03).
 */
import { expect } from 'vitest';
import { readDemoCredentials } from '../../src/core/config.ts';
import type { Queryable } from '../../src/core/types.ts';
import { card, type TicketsApp } from './f03-tickets.ts';
import { get, post, testIds, type ManageApp, type Person } from './f05-manage.ts';
import { randomSuffix } from './fixture-modules.ts';

export const visit = (app: TicketsApp, url: string, who?: Person) =>
  get(app.built as ManageApp, url, who);

export const submit = (
  app: TicketsApp,
  url: string,
  who?: Person,
  fields: Record<string, string> = {},
  headers?: Record<string, string>,
) => post(app.built as ManageApp, url, who, fields, headers);

type Response = Awaited<ReturnType<typeof submit>>;

export const PASSWORD = 'senha-boa-123';

export const newAccount = (over: Record<string, string> = {}) => ({
  name: 'Pessoa F06',
  email: `f06-${randomSuffix()}@example.com`,
  password: PASSWORD,
  ...over,
});

/** `sid=...` do `Set-Cookie`, como o navegador o reenvia. */
export function cookieFrom(res: Response): string {
  const raw = res.headers['set-cookie'];
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (typeof first !== 'string') throw new Error(`resposta ${res.statusCode} sem Set-Cookie`);
  return first.split(';')[0] as string;
}

async function personOf(app: TicketsApp, email: string, cookie: string): Promise<Person> {
  const { rows } = await app.db.query<{ id: string }>(
    'SELECT id FROM users WHERE email_normalized = lower(btrim($1))',
    [email],
  );
  return { id: (rows[0] as { id: string }).id, cookie };
}

/** Participante criado pela tela de cadastro. */
export async function signUp(app: TicketsApp): Promise<Person & { email: string }> {
  const account = newAccount();
  const res = await submit(app, '/signup', undefined, account);
  expect(res.statusCode).toBe(303);
  return { ...(await personOf(app, account.email, cookieFrom(res))), email: account.email };
}

/** Organizador A da seed, pela tela de login. */
export async function signInOrganizer(app: TicketsApp): Promise<Person> {
  const [organizer] = readDemoCredentials().organizers;
  const { email, password } = organizer as { email: string; password: string };
  const res = await submit(app, '/login', undefined, { email, password });
  expect(res.statusCode).toBe(303);
  return personOf(app, email, cookieFrom(res));
}

/** Como o roteiro do avaliador: o valor do campo oculto do formulário de compra. */
export const nonceIn = (page: string): string | undefined =>
  /name="nonce" value="([^"]*)"/.exec(page)?.[1];

export async function openForm(app: TicketsApp, who: Person, eventId: string): Promise<string> {
  const res = await visit(app, `/events/${eventId}`, who);
  const nonce = nonceIn(res.payload);
  if (res.statusCode !== 200 || !nonce) throw new Error(`sem formulário: ${res.statusCode}`);
  return nonce;
}

export const sendPurchase = (
  app: TicketsApp,
  who: Person | undefined,
  eventId: string,
  cardNumber: string,
  nonce?: string,
) =>
  submit(app, `/events/${eventId}/purchase`, who, {
    cardNumber,
    ...(nonce === undefined ? {} : { nonce }),
  });

/** Abre o formulário e o envia; exige a compra aceita. */
export async function buyOnScreen(app: TicketsApp, who: Person, eventId: string, last4 = '0001') {
  const res = await sendPurchase(app, who, eventId, card(last4), await openForm(app, who, eventId));
  expect(res.statusCode).toBe(303);
  expect(res.headers.location).toBe('/my-tickets');
}

export const formErrors = (page: string) => testIds(page, 'form-error');

export interface ShownTicket {
  id: string;
  event: string;
  status: string;
  code: string;
}

/** Os ingressos de "Meus ingressos", na ordem da página. */
export function shownTickets(page: string): ShownTicket[] {
  const ids = [...page.matchAll(/data-testid="ticket" data-ticket-id="([^"]+)"/g)].map((m) => m[1] as string);
  const [events, statuses, codes] = ['ticket-event', 'ticket-status', 'ticket-code'].map((id) =>
    testIds(page, id),
  ) as [string[], string[], string[]];
  expect([events.length, statuses.length, codes.length]).toEqual([ids.length, ids.length, ids.length]);
  return ids.map((id, i) => ({
    id,
    event: events[i] as string,
    status: statuses[i] as string,
    code: codes[i] as string,
  }));
}

export async function myTickets(app: TicketsApp, who: Person): Promise<ShownTicket[]> {
  const res = await visit(app, '/my-tickets', who);
  expect(res.statusCode).toBe(200);
  return shownTickets(res.payload);
}

/** Oráculo independente: ingressos do evento contados direto no banco. */
export async function ticketRows(db: Queryable, eventId: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>('SELECT count(*) AS n FROM tickets WHERE event_id = $1', [
    eventId,
  ]);
  return Number(rows[0]?.n);
}

/** O `<li>` do evento na vitrine, ou `null` se ele não aparece. */
export function eventCard(page: string, eventId: string): string | null {
  const re = new RegExp(`<li data-testid="event-card" data-event-id="${eventId}">[\\s\\S]*?</li>`);
  return re.exec(page)?.[0] ?? null;
}
