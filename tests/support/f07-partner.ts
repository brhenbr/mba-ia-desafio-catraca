/**
 * Utilitários de F07: o parceiro fala com o produto por HTTP real, numa porta própria do teste.
 * Banco próprio por aplicação, como em F03 (`buildTicketsApp`).
 */
import { connect } from 'node:net';
import { readDemoCredentials } from '../../src/core/config.ts';
import { card, buildTicketsApp, type TicketsApp, type TicketsAppOptions } from './f03-tickets.ts';

export const PARTNER_KEY = readDemoCredentials().partnerApiKey;

export interface PartnerReply {
  status: number;
  text: string;
  /** Corpo como JSON; `undefined` se não for JSON (ex.: a página 404). */
  json: any;
}

export interface PartnerRequest {
  method?: string;
  /** `null` não envia o cabeçalho. Padrão: a chave certa. */
  key?: string | null;
  body?: string;
  contentType?: string | null;
}

export interface PartnerApp extends TicketsApp {
  base: string;
  request(path: string, opts?: PartnerRequest): Promise<PartnerReply>;
  list(): Promise<PartnerReply>;
  ticket(ticketId: string): Promise<PartnerReply>;
  /** Compra com corpo válido; `over` troca ou remove (valor `undefined`) campos. */
  buy(eventId: string, over?: Record<string, unknown>): Promise<PartnerReply>;
  /** Requisição com o alvo escrito como está, sem a normalização do `fetch`. */
  raw(method: string, target: string, headers?: Record<string, string>, body?: string): Promise<PartnerReply>;
}

export const purchaseBody = (over: Record<string, unknown> = {}): string =>
  JSON.stringify({ buyerEmail: 'parceiro@example.com', cardNumber: card('0001'), ...over });

const asJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

export async function buildPartnerApp(opts: TicketsAppOptions = {}): Promise<PartnerApp> {
  const app = await buildTicketsApp(opts);
  let base: string;
  try {
    base = await app.built.app.listen({ port: 0, host: '127.0.0.1' });
  } catch (err) {
    await app.close();
    throw err;
  }

  const request: PartnerApp['request'] = async (path, o = {}) => {
    const headers: Record<string, string> = {};
    const key = o.key === undefined ? PARTNER_KEY : o.key;
    if (key !== null) headers['x-api-key'] = key;
    const contentType = o.contentType === undefined ? 'application/json' : o.contentType;
    if (o.body !== undefined && contentType !== null) headers['content-type'] = contentType;
    // Sem tipo declarado, o corpo vai como bytes: o fetch não inventa um Content-Type.
    const body = o.body !== undefined && contentType === null ? Buffer.from(o.body) : o.body;
    const res = await fetch(base + path, { method: o.method ?? 'GET', headers, body });
    const text = await res.text();
    return { status: res.status, text, json: asJson(text) };
  };

  const raw: PartnerApp['raw'] = (method, target, headers = {}, body = '') =>
    new Promise((resolve, reject) => {
      const { hostname, port } = new URL(base);
      const socket = connect(Number(port), hostname, () => {
        const head = Object.entries({
          host: `${hostname}:${port}`,
          connection: 'close',
          'content-length': String(Buffer.byteLength(body)),
          ...headers,
        }).map(([k, v]) => `${k}: ${v}`);
        socket.write(`${method} ${target} HTTP/1.1\r\n${head.join('\r\n')}\r\n\r\n${body}`);
      });
      let out = '';
      socket.setEncoding('utf8');
      socket.on('data', (d) => (out += d));
      socket.on('error', reject);
      socket.on('end', () => {
        const separator = out.indexOf('\r\n\r\n');
        const text = out.slice(separator + 4);
        resolve({ status: Number(out.split(' ')[1]), text, json: asJson(text) });
      });
    });

  return Object.assign(app, {
    base,
    request,
    raw,
    list: () => request('/api/partner/events'),
    ticket: (id: string) => request(`/api/partner/tickets/${id}`),
    buy: (eventId: string, over?: Record<string, unknown>) =>
      request(`/api/partner/events/${eventId}/purchases`, { method: 'POST', body: purchaseBody(over) }),
  });
}
