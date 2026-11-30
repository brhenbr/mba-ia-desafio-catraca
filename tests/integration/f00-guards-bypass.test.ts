import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp, type BuiltApp } from '../../src/core/app.ts';
import { readDemoCredentials } from '../../src/core/config.ts';
import { appEnv } from '../support/app-env.ts';
import { makeModulesDir, randomSuffix } from '../support/fixture-modules.ts';
import { walkTs } from '../support/imports.ts';

/**
 * Os guardas do núcleo não podem ser contornados por formas da URL que o roteador aceita
 * (codificação percentual, forma absoluta, fragmento). Usa HTTP real: `inject` reescreve a URL.
 */
const KEY = readDemoCredentials().partnerApiKey;
const TOKEN = 'tok-guardas';
const MARKER = 'ROTA-PROTEGIDA-ALCANCADA';

interface Reply {
  status: number;
  body: string;
  location: string | undefined;
}

async function listen(built: BuiltApp): Promise<number> {
  await built.app.listen({ port: 0, host: '127.0.0.1' });
  return (built.app.server.address() as AddressInfo).port;
}

/** Envia o alvo da requisição exatamente como escrito. */
function send(
  port: number,
  target: string,
  opts: { method?: string; headers?: Record<string, string> } = {},
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port, path: target, method: opts.method ?? 'GET', headers: opts.headers, agent: false },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, body, location: res.headers.location }),
        );
      },
    );
    req.on('error', reject);
    req.end();
  });
}

const cleanups: Array<() => void | Promise<void>> = [];
afterAll(async () => {
  for (const c of cleanups.reverse()) await c();
});

/** Sobe uma aplicação só com um módulo de exemplo, cujo `register` é o código recebido. */
async function probeApp(register: string, imports = ''): Promise<number> {
  const { dir, cleanup } = makeModulesDir();
  const name = `probe_${randomSuffix()}`;
  mkdirSync(join(dir, name));
  writeFileSync(
    join(dir, name, 'index.ts'),
    `${imports}
export default {
  name: '${name}',
  dependsOn: [],
  register(ctx) {
${register}
  },
};
`,
  );
  const built = await buildApp({
    env: appEnv({ CATRACA_PROFILE: 'test', CATRACA_TEST_TOKEN: TOKEN }),
    modulesDir: dir,
    logger: false,
  });
  cleanups.push(cleanup, () => built.close());
  return listen(built);
}

/** Alvos que o roteador casa com `GET /api/partner/events`. */
const ROUTED_PARTNER = [
  '/api/partner/events',
  '/api/%70artner/events',
  '/%61pi/partner/events',
  '/api/partner/%65vents',
  '/%61%70%69/%70%61%72%74%6e%65%72/%65%76%65%6e%74%73',
  '/api/%70artner/events?x=1',
  '/api/partner/events#frag',
  'http://x/api/partner/events',
  'HTTP://x:80/api/partner/events',
  'https://x/api/%70artner/events',
  'http://user@x/api/partner/events?x=/healthz',
];

/** Alvos parecidos que o roteador pode ou não casar: nunca podem alcançar a rota sem a chave. */
const LOOKALIKE_PARTNER = [
  '//x/api/partner/events',
  '/api//partner/events',
  '//api/partner/events',
  '/api/partner/events/',
  '/API/PARTNER/events',
  '/api/./partner/events',
  '/api/x/../partner/events',
  '/api%2Fpartner/events',
  '/api%2fpartner%2fevents',
  '/api/%2570artner/events',
  '/api/partner;x=1/events',
  '/api/partner%3F/events',
  'ftp://x/api/partner/events',
  'http:///api/partner/events',
  '/healthz/../api/partner/events',
  '/api/%E0%A4%A/partner/events',
];

describe('guarda da chave de parceiro contra formas alternativas da URL', () => {
  let port: number;
  beforeAll(async () => {
    port = await probeApp(`
    const reply = async () => ({ marker: '${MARKER}' });
    ctx.app.get('/api/partner/events', reply);
    ctx.app.post('/api/partner/events/:eventId/tickets', reply);
    ctx.app.register(async (scope) => { scope.get('/tickets/:id', reply); }, { prefix: '/api/partner' });
`);
  });

  it.each(ROUTED_PARTNER)('%s: a rota é casada, e sem chave ou com chave errada é 401', async (target) => {
    const withKey = await send(port, target, { headers: { 'x-api-key': KEY } });
    expect(withKey.status, 'o alvo deveria casar a rota').toBe(200);
    expect(withKey.body).toContain(MARKER);

    for (const headers of [undefined, { 'x-api-key': 'errada' }]) {
      const res = await send(port, target, { headers });
      expect(res.status).toBe(401);
      expect(res.body).not.toContain(MARKER);
    }
  });

  it.each(LOOKALIKE_PARTNER)('%s: sem chave nunca alcança a rota', async (target) => {
    for (const method of ['GET', 'HEAD', 'POST']) {
      const res = await send(port, target, { method });
      expect(res.status, method).toBeGreaterThanOrEqual(400);
      expect(res.body).not.toContain(MARKER);
    }
  });

  // O parser HTTP recusa este alvo com 400 antes de qualquer hook (e responde com corpo até ao HEAD,
  // o que o cliente do Node não aceita): por isso fica fora da lista acima, sem HEAD.
  it('fragmento dentro da autoridade: recusado sem alcançar a rota', async () => {
    for (const method of ['GET', 'POST']) {
      const res = await send(port, 'http://x#/api/partner/events', { method });
      expect(res.status, method).toBe(400);
      expect(res.body).not.toContain(MARKER);
    }
  });

  it.each([
    ['HEAD', '/api/%70artner/events'],
    ['POST', '/api/%70artner/events/evt_x/tickets'],
    ['POST', 'http://x/api/partner/events/evt_x/tickets'],
    ['POST', '/api/partner/%65vents/a%2Fb/tickets'],
    ['GET', '/api/%70artner/tickets/tkt_x'],
    ['GET', 'http://x/api/partner/tickets/tkt_x'],
  ])('%s %s sem chave: 401', async (method, target) => {
    expect((await send(port, target, { method })).status).toBe(401);
    expect((await send(port, target, { method, headers: { 'x-api-key': KEY } })).status).toBe(200);
  });

  it.each(['/api/partner/nao-existe', '/api/%70artner/nao-existe', 'http://x/api/partner/nao-existe', '/%61pi/partner'])(
    'caminho de parceiro sem rota (%s): 401 sem chave, 404 com chave',
    async (target) => {
      expect((await send(port, target)).status).toBe(401);
      expect((await send(port, target, { headers: { 'x-api-key': KEY } })).status).toBe(404);
    },
  );

  it('fora do prefixo continua sem guarda', async () => {
    expect((await send(port, '/healthz')).status).toBe(200);
    expect((await send(port, '/%68ealthz')).status).toBe(200);
    expect((await send(port, '/api/partnerx')).status).toBe(404);
    expect((await send(port, '/api%2Fpartner')).status).toBe(404);
  });
});

describe('rota curinga não abre o prefixo protegido', () => {
  let port: number;
  beforeAll(async () => {
    port = await probeApp(`
    ctx.app.get('/*', async () => ({ marker: '${MARKER}' }));
`);
  });

  it.each(['/api/partner/qualquer', '/api/%70artner/qualquer', 'http://x/api/partner/qualquer'])(
    '%s sem chave: 401',
    async (target) => {
      expect((await send(port, target)).status).toBe(401);
    },
  );

  it.each(['/internal/qualquer', '/%69nternal/qualquer', 'http://x/internal/qualquer'])(
    '%s sem token: 401',
    async (target) => {
      expect((await send(port, target)).status).toBe(401);
    },
  );
});

describe('guarda do X-Test-Token contra formas alternativas da URL (rotas reais)', () => {
  let port: number;
  beforeAll(async () => {
    const built = await buildApp({
      env: appEnv({ CATRACA_PROFILE: 'test', CATRACA_TEST_TOKEN: TOKEN }),
      logger: false,
    });
    cleanups.push(() => built.close());
    port = await listen(built);
  });

  it.each([
    '/internal/clock',
    '/%69nternal/clock',
    '/internal/%63lock',
    '/%69%6e%74%65%72%6e%61%6c/clock',
    '/internal/clock#frag',
    'http://x/internal/clock',
    'HTTPS://x:1/%69nternal/clock?a=1',
    '/%69nternal/accounts/counts',
    'http://x/internal/accounts/counts',
  ])('%s: casa a rota; sem token ou com token errado é 401', async (target) => {
    expect((await send(port, target, { headers: { 'x-test-token': TOKEN } })).status).toBe(200);
    expect((await send(port, target)).status).toBe(401);
    expect((await send(port, target, { headers: { 'x-test-token': 'errado' } })).status).toBe(401);
  });

  it.each(['/%69nternal/clock', 'http://x/internal/clock'])('POST %s sem token: 401', async (target) => {
    expect((await send(port, target, { method: 'POST' })).status).toBe(401);
  });

  it.each(['/internal/nao-existe', '/%69nternal/nao-existe', 'http://x/internal/nao-existe', '/%69nternal'])(
    'caminho interno sem rota (%s): 401 sem token, 404 com token',
    async (target) => {
      expect((await send(port, target)).status).toBe(401);
      expect((await send(port, target, { headers: { 'x-test-token': TOKEN } })).status).toBe(404);
    },
  );

  it('com token, forma alternativa de rota interna não é barrada pela checagem de Origin', async () => {
    for (const target of ['/%69nternal/clock', 'http://x/internal/clock']) {
      const res = await send(port, target, { method: 'POST', headers: { 'x-test-token': TOKEN } });
      expect(res.status, target).toBe(200);
    }
  });
});

describe('perfil padrão: formas alternativas de /internal seguem na 404 idêntica', () => {
  let port: number;
  beforeAll(async () => {
    const built = await buildApp({ env: appEnv(), logger: false });
    cleanups.push(() => built.close());
    port = await listen(built);
  });

  it.each(['/%69nternal/clock', 'http://x/internal/clock', '/internal/clock#f', '/internal/%61ccounts/counts'])(
    '%s: mesmo status e corpo de rota desconhecida, em GET e POST',
    async (target) => {
      const unknown = await send(port, '/rota-que-nao-existe');
      for (const method of ['GET', 'POST']) {
        const res = await send(port, target, { method });
        expect(res.status, method).toBe(404);
        expect(res.body, method).toBe(unknown.body);
      }
    },
  );

  // A checagem de Origin (contratos §1) vem antes do roteamento chegar à 404 e isenta o prefixo
  // /internal inteiro. O que não pode acontecer: distinguir rota que existe no perfil de teste.
  it('POST sem Origin: 403 em rota desconhecida; em /internal, a mesma 404, exista a rota ou não no perfil de teste', async () => {
    const page = (await send(port, '/rota-que-nao-existe')).body;
    for (const target of ['/rota-que-nao-existe', '/outra/rota']) {
      const res = await send(port, target, { method: 'POST' });
      expect(res.status, target).toBe(403);
      expect(res.body, target).toContain('Origem não permitida');
      const sameOrigin = await send(port, target, {
        method: 'POST',
        headers: { host: 'produto.test', origin: 'http://produto.test' },
      });
      expect([sameOrigin.status, sameOrigin.body], target).toEqual([404, page]);
    }
    const variants: Array<Record<string, string>> = [
      {},
      { host: 'produto.test', origin: 'http://produto.test' },
      { 'x-test-token': TOKEN },
    ];
    for (const target of ['/internal/clock', '/internal/nao-existe', '/%69nternal/clock']) {
      for (const headers of variants) {
        const res = await send(port, target, { method: 'POST', headers });
        expect([res.status, res.body], target).toEqual([404, page]);
      }
    }
  });

  it.each(['/api/%70artner/events', 'http://x/api/partner/events'])(
    '%s sem chave: 401 também no perfil padrão',
    async (target) => {
      expect((await send(port, target)).status).toBe(401);
    },
  );

  it.each(['/%6Danage', 'http://outro.example/manage', 'http://outro.example/manage/events/new'])(
    'login da área do organizador (%s): `next` continua um caminho local sob /manage',
    async (target) => {
      const res = await send(port, target);
      expect(res.status).toBe(303);
      const next = new URL(res.location as string, 'http://local').searchParams.get('next');
      expect(next).toMatch(/^\/manage(\/|$)/);
    },
  );
});

describe('isenção de sessão de /api/partner segue a rota casada', () => {
  let port: number;
  beforeAll(async () => {
    const plugin = join(import.meta.dirname, '..', '..', 'src', 'modules', 'accounts', 'session-plugin.ts');
    port = await probeApp(
      `
    installSession(ctx.app);
    ctx.app.post('/api/partner/probe', async (req) => ({ actor: req.actor.role }));
    ctx.app.post('/fora', async () => ({ ok: true }));
`,
      `import { installSession } from '${plugin}';`,
    );
  });

  it.each(['/api/partner/probe', '/api/%70artner/probe', 'http://x/api/partner/probe'])(
    'POST %s com chave e sem Origin: aceito como visitante',
    async (target) => {
      const res = await send(port, target, { method: 'POST', headers: { 'x-api-key': KEY } });
      expect(res.status).toBe(200);
      expect(JSON.parse(res.body)).toEqual({ actor: 'visitor' });
    },
  );

  it.each(['/fora', '/%66ora', 'http://x/fora', '/fora#/api/partner/'])(
    'POST %s fora do prefixo e sem Origin: 403',
    async (target) => {
      expect((await send(port, target, { method: 'POST' })).status).toBe(403);
    },
  );
});

// Distingue "só a rota casada decide" de "rota OU caminho": aqui o caminho pedido está sob o prefixo
// isento, mas a rota que vai executar está fora dele. Com a união, estes POSTs passariam sem Origin.
describe('isenção de sessão: caminho sob o prefixo não isenta rota casada fora dele', () => {
  let port: number;
  beforeAll(async () => {
    const plugin = join(import.meta.dirname, '..', '..', 'src', 'modules', 'accounts', 'session-plugin.ts');
    port = await probeApp(
      `
    installSession(ctx.app);
    const reply = async () => ({ marker: '${MARKER}' });
    ctx.app.post('/*', reply);
    ctx.app.post('/:area/:segundo/livre', reply);
`,
      `import { installSession } from '${plugin}';`,
    );
  });

  // credencial certa do prefixo: a guarda do núcleo deixa passar e quem decide é a checagem de Origin
  const CASES: Array<[string, Record<string, string>]> = [
    ['/api/partner/qualquer', { 'x-api-key': KEY }],
    ['/api/%70artner/qualquer', { 'x-api-key': KEY }],
    ['http://x/api/partner/qualquer', { 'x-api-key': KEY }],
    ['/api/partner/livre', { 'x-api-key': KEY }],
    ['/internal/qualquer', { 'x-test-token': TOKEN }],
    ['/%69nternal/qualquer', { 'x-test-token': TOKEN }],
    ['http://x/internal/qualquer', { 'x-test-token': TOKEN }],
    ['/internal/x/livre', { 'x-test-token': TOKEN }],
  ];

  it.each(CASES)('POST %s sem Origin: 403, e a rota não executa', async (target, headers) => {
    const res = await send(port, target, { method: 'POST', headers });
    expect(res.status).toBe(403);
    expect(res.body).not.toContain(MARKER);
  });

  it.each(CASES)('POST %s com Origin do produto: a rota curinga ou paramétrica é a que executa', async (target, headers) => {
    const res = await send(port, target, {
      method: 'POST',
      headers: { ...headers, host: 'produto.test', origin: 'http://produto.test' },
    });
    expect(res.status).toBe(200);
    expect(res.body).toContain(MARKER);
  });
});

describe('união com a F07 (rotas reais de parceiro): forma não canônica, com e sem chave', () => {
  let port: number;
  beforeAll(async () => {
    const built = await buildApp({ env: appEnv(), logger: false });
    cleanups.push(() => built.close());
    port = await listen(built);
  });

  const json = { 'content-type': 'application/json' };
  const withKey = { ...json, 'x-api-key': KEY };

  async function expectUnauthorized(method: string, target: string, headers: Record<string, string>) {
    const res = await send(port, target, { method, headers });
    expect(res.status, `${method} ${target}`).toBe(401);
    expect(JSON.parse(res.body)).toEqual({ error: 'unauthorized' });
  }

  it.each([
    '/api/%70artner/events',
    '/%61pi/partner/events',
    'http://x/api/partner/events',
    'HTTPS://x:1/api/%70artner/events',
    '/api/%70artner/tickets/tkt_naoexiste0',
    'http://x/api/partner/tickets/tkt_naoexiste0',
  ])('GET %s: 401 sem chave, com chave errada e também com a chave certa', async (target) => {
    await expectUnauthorized('GET', target, {});
    await expectUnauthorized('GET', target, { 'x-api-key': 'errada' });
    await expectUnauthorized('GET', target, { 'x-api-key': KEY });
  });

  it.each([
    '/api/%70artner/events/evt_naoexiste0/purchases',
    'http://x/api/partner/events/evt_naoexiste0/purchases',
  ])('POST %s: 401 com e sem chave, com e sem Origin', async (target) => {
    await expectUnauthorized('POST', target, json);
    await expectUnauthorized('POST', target, withKey);
    await expectUnauthorized('POST', target, { ...withKey, origin: 'http://127.0.0.1' });
  });

  it('forma canônica continua como na F07: 401 sem chave; com a chave, a rota responde', async () => {
    await expectUnauthorized('GET', '/api/partner/events', {});
    const list = await send(port, '/api/partner/events', { headers: { 'x-api-key': KEY } });
    expect(list.status).toBe(200);
    // Só o prefixo precisa estar por extenso (comportamento aprovado da F07).
    const tail = await send(port, '/api/partner/%65vents', { headers: { 'x-api-key': KEY } });
    expect(tail.status).toBe(200);
    await expectUnauthorized('GET', '/api/partner/%65vents', {});
    const ticket = await send(port, '/api/partner/tickets/tkt_naoexiste0', { headers: { 'x-api-key': KEY } });
    expect(ticket.status).toBe(404);
    expect(JSON.parse(ticket.body)).toEqual({ error: 'ticket_not_found' });
  });
});

describe('isPartnerPath só serve para recusar', () => {
  it('em src/, só a partner o usa, e apenas na recusa com 401; nenhuma outra leitura da URL crua', () => {
    const src = join(import.meta.dirname, '..', '..', 'src');
    const files = walkTs(src).map((f) => ({ file: f.slice(src.length + 1), text: readFileSync(f, 'utf8') }));

    const users = files.filter((f) => f.text.includes('isPartnerPath')).map((f) => f.file);
    expect(users.sort()).toEqual(['core/guards.ts', 'modules/partner/routes.ts']);

    const partner = files.find((f) => f.file === 'modules/partner/routes.ts')?.text ?? '';
    const calls = partner.split('\n').filter((line) => line.includes('isPartnerPath('));
    expect(calls.map((line) => line.trim())).toEqual([
      "if (!isPartnerPath(req)) return reply.code(401).send({ error: 'unauthorized' });",
    ]);
    const guards = files.find((f) => f.file === 'core/guards.ts')?.text ?? '';
    expect(guards.match(/isPartnerPath\(/g)).toHaveLength(1);

    const rawReaders = files.filter((f) => /raw\.url|req\.url|request\.url/.test(f.text)).map((f) => f.file);
    expect(rawReaders.sort()).toEqual(['core/guards.ts', 'core/request-scope.ts']);
  });
});
