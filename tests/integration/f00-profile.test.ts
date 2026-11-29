import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp, type BuiltApp } from '../../src/core/app.ts';
import { readDemoCredentials } from '../../src/core/config.ts';
import { appEnv } from '../support/app-env.ts';

const key = readDemoCredentials().partnerApiKey;

describe('F00 perfil padrão: superfície mínima, 404 no padrão e guarda de parceiro', () => {
  let built: BuiltApp;
  // Variáveis de teste definidas no ambiente do processo devem ser ignoradas (F00-A07).
  beforeAll(async () => {
    built = await buildApp({
      env: appEnv({
        GATEWAY_DELAY_MS_0001: '100',
        CATRACA_GATE_LEVEL: 'fast',
        CATRACA_TEST_TOKEN: 'token-que-deve-ser-ignorado',
      }),
      logger: false,
    });
  });
  afterAll(() => built.close());

  it('F00-A01: /healthz e / respondem 200', async () => {
    expect((await built.app.inject('/healthz')).statusCode).toBe(200);
    const home = await built.app.inject('/');
    expect(home.statusCode).toBe(200);
    expect(home.headers['content-type']).toContain('text/html');
  });

  it('F00-A01: GET /api/partner/events sem chave responde 401', async () => {
    const res = await built.app.inject('/api/partner/events');
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  it('chave errada, vazia e com espaço respondem 401 em qualquer rota de parceiro', async () => {
    for (const k of ['errada', '', ` ${key}`, `${key} `]) {
      for (const url of ['/api/partner/events', '/api/partner/tickets/tkt_x']) {
        const res = await built.app.inject({ url, headers: { 'x-api-key': k } });
        expect(res.statusCode, `${url} com chave "${k}"`).toBe(401);
      }
    }
    const post = await built.app.inject({ method: 'POST', url: '/api/partner/events/evt_x/tickets', payload: {} });
    expect(post.statusCode).toBe(401);
  });

  it('chave correta passa pela guarda (caminho de parceiro sem rota: 404 padrão)', async () => {
    const res = await built.app.inject({ url: '/api/partner/sem-rota', headers: { 'x-api-key': key } });
    expect(res.statusCode).toBe(404);
  });

  it('ADR 0005 item 7: /internal/* responde o mesmo 404 de rota desconhecida (status e corpo)', async () => {
    const unknown = await built.app.inject('/rota-que-nao-existe');
    expect(unknown.statusCode).toBe(404);
    for (const url of [
      '/internal/clock',
      '/internal/audit/event/evt_x',
      '/internal/gateway/authorize',
      '/internal/tickets',
      '/internal',
      '/internal/',
    ]) {
      for (const headers of [{}, { 'x-test-token': 'catraca-test-token' }, { 'x-test-token': 'token-que-deve-ser-ignorado' }]) {
        const res = await built.app.inject({ url, headers });
        expect(res.statusCode, url).toBe(404);
        expect(res.body, url).toBe(unknown.body);
        expect(res.headers['content-type'], url).toBe(unknown.headers['content-type']);
      }
    }
    const post = await built.app.inject({ method: 'POST', url: '/internal/clock', payload: { advanceMs: 1 } });
    expect(post.statusCode).toBe(404);
    expect(post.body).toBe(unknown.body);
  });

  it('F00-A07: variáveis de teste do ambiente não mudam o perfil padrão', () => {
    expect(built.config.profile).toBe('default');
    expect(built.config.gatewayDelaysMs).toEqual({});
    expect(built.config.testToken).toBeUndefined();
  });

  it('o 404 não ecoa o caminho pedido', async () => {
    const res = await built.app.inject('/segredo-123');
    expect(res.body).not.toContain('segredo-123');
  });
});

describe('F00 perfil de teste: /internal protegido por X-Test-Token', () => {
  let built: BuiltApp;
  beforeAll(async () => {
    built = await buildApp({
      env: appEnv({ CATRACA_PROFILE: 'test', CATRACA_TEST_TOKEN: 'tok', GATEWAY_DELAY_MS_0001: '123' }),
      logger: false,
    });
  });
  afterAll(() => built.close());

  const auth = { 'x-test-token': 'tok' };

  it('lê as variáveis de teste somente neste perfil', () => {
    expect(built.config.gatewayDelaysMs).toEqual({ '0001': 123 });
  });

  it('sem token ou com token inválido responde 401 (inclusive em rota que não existe)', async () => {
    for (const url of ['/internal/clock', '/internal/audit/event/evt_x', '/internal/nao-existe']) {
      expect((await built.app.inject(url)).statusCode, url).toBe(401);
      expect((await built.app.inject({ url, headers: { 'x-test-token': 'errado' } })).statusCode, url).toBe(401);
    }
    const post = await built.app.inject({ method: 'POST', url: '/internal/clock', payload: {} });
    expect(post.statusCode).toBe(401);
  });

  it('rota inexistente com token válido é 404 padrão', async () => {
    const res = await built.app.inject({ url: '/internal/nao-existe', headers: auth });
    expect(res.statusCode).toBe(404);
  });

  it('relógio: define, soma e reinicia o deslocamento da porta Clock', async () => {
    const get = async () => (await built.app.inject({ url: '/internal/clock', headers: auth })).json();
    expect((await get()).offsetMs).toBe(0);

    const set = await built.app.inject({ method: 'POST', url: '/internal/clock', headers: auth, payload: { offsetMs: 86_400_000 } });
    expect(set.json().offsetMs).toBe(86_400_000);
    const delta = new Date((await get()).now).getTime() - Date.now();
    expect(Math.abs(delta - 86_400_000)).toBeLessThan(5_000);
    expect(Math.abs(built.clock.now().getTime() - Date.now() - 86_400_000)).toBeLessThan(5_000);

    const add = await built.app.inject({ method: 'POST', url: '/internal/clock', headers: auth, payload: { advanceMs: 1000 } });
    expect(add.json().offsetMs).toBe(86_401_000);

    const reset = await built.app.inject({ method: 'POST', url: '/internal/clock', headers: auth, payload: {} });
    expect(reset.json().offsetMs).toBe(0);

    const bad = await built.app.inject({ method: 'POST', url: '/internal/clock', headers: auth, payload: { offsetMs: 'x' } });
    expect(bad.statusCode).toBe(422);
  });

  it('auditoria por evento: 404 para evento inexistente (também sem as tabelas de F02/F03)', async () => {
    const res = await built.app.inject({ url: '/internal/audit/event/evt_inexistente', headers: auth });
    expect(res.statusCode).toBe(404);
  });

  it('a guarda de parceiro continua valendo no perfil de teste', async () => {
    expect((await built.app.inject('/api/partner/events')).statusCode).toBe(401);
  });
});
