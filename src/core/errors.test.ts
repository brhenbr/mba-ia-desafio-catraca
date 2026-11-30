// Contratos §11.1 sem banco: a forma de cada resposta de erro e o que o log deixa passar.
import { Writable } from 'node:stream';
import Fastify from 'fastify';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { withoutTimings } from '../../tests/support/log-timings.ts';
import { errorHandler } from './errors.ts';
import { loggerOptions } from './logger.ts';

const CARD = '4000000000000001';
const EMAIL = 'segredo@example.com';

/** Erro com a forma do `DatabaseError` do `pg`. */
const databaseError = (code: string) =>
  Object.assign(new Error(`invalid input syntax for type integer: "senha-secreta"`), {
    code,
    detail: `Key (card)=(${CARD}) of ${EMAIL} already exists.`,
    where: `COPY x, line 1: "${CARD}"`,
    internalQuery: `SELECT '${CARD}'`,
    table: 'tickets',
  });

async function probe(testProfile: boolean) {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      lines.push(String(chunk));
      cb();
    },
  });
  const app = Fastify({ loggerInstance: pino(loggerOptions('info'), stream) });
  app.setErrorHandler(errorHandler(testProfile));
  const fail = async (req: { query: unknown }) => {
    const { kind } = req.query as { kind: string };
    if (kind === 'card') throw new Error(`falha com ${CARD}, 4000 0000-0000 0001 e ${EMAIL}`);
    if (kind === 'json') JSON.parse(`{"cardNumber":${CARD}x}`);
    if (kind === 'text') throw `texto ${CARD}`;
    if (kind === 'gateway') throw Object.assign(new Error('segredo interno'), { statusCode: 502 });
    if (kind === 'teapot') throw Object.assign(new Error('recusa do pedido'), { statusCode: 418 });
    throw databaseError(kind);
  };
  for (const url of ['/screen', '/api/probe', '/internal/probe']) app.get(url, fail);
  app.post('/screen', async () => 'ok');
  await app.ready();
  return { app, logs: () => lines.join('') };
}

const KINDS = ['55P03', '57014', '23505', '22021', 'card', 'json', 'text', 'gateway'];
const LEAKS = /55P03|57014|23505|22021|invalid|syntax|senha|segredo|tickets|SELECT|\bat \/|4000/;

describe('tratador geral de erro', () => {
  it.each([false, true])('perfil de teste %s: 5xx sem nada do erro, no formato do caminho', async (testProfile) => {
    const { app, logs } = await probe(testProfile);
    for (const kind of KINDS) {
      const busy = kind === '55P03' || kind === '57014';
      for (const url of ['/screen', '/api/probe', '/internal/probe']) {
        const res = await app.inject(`${url}?kind=${kind}`);
        expect(res.statusCode, `${url} ${kind}`).toBe(busy ? 503 : 500);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.body).not.toMatch(LEAKS);
        if (url === '/api/probe' || (url === '/internal/probe' && testProfile)) {
          expect(res.json()).toEqual({ error: busy ? 'busy' : 'internal_error' });
        } else {
          expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
          expect(res.body).toContain(busy ? '<h1>Serviço ocupado</h1>' : '<h1>Erro inesperado</h1>');
        }
      }
    }
    await app.close();

    // O detalhe vai para o log: código, rota, mensagem e pilha; nunca o dado.
    const out = logs();
    expect(out).toContain('"code":"55P03"');
    expect(out).toContain('"table":"tickets"');
    expect(out).toContain('"route":"/api/probe"');
    expect(out).toMatch(/"stack":"\s+at /);
    expect(out).toContain('invalid input syntax for type integer: \\"[Redacted]\\"');
    for (const secret of [CARD, '4000 0000-0000 0001', '400000000000', EMAIL, 'senha-secreta', '"detail"', 'internalQuery']) {
      expect(withoutTimings(out), secret).not.toContain(secret);
    }
  });

  it('4xx continua a resposta padrão do framework', async () => {
    const { app } = await probe(false);
    const teapot = await app.inject('/screen?kind=teapot');
    expect(teapot.json()).toEqual({ statusCode: 418, error: "I'm a Teapot", message: 'recusa do pedido' });
    const media = await app.inject({ method: 'POST', url: '/screen', headers: { 'content-type': 'lixo' }, payload: 'x' });
    expect(media.json()).toEqual({
      statusCode: 415,
      code: 'FST_ERR_CTP_INVALID_MEDIA_TYPE',
      error: 'Unsupported Media Type',
      message: 'Unsupported Media Type',
    });
    await app.close();
  });
});
