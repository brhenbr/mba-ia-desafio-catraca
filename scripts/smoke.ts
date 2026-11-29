// Sondagem de fumaça, executada DENTRO do container app por ./catraca (up e gates).
// Uso: node scripts/smoke.ts [--profile default|test]
// Confere F00-A01: GET / 200, GET /api/partner/events 401 sem chave e /internal conforme o perfil.
const profile = process.argv.includes('--profile')
  ? process.argv[process.argv.indexOf('--profile') + 1]
  : 'default';
const base = `http://127.0.0.1:${process.env.PORT ?? 8080}`;

async function get(path: string, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, { headers, redirect: 'manual' });
  return { status: res.status, body: await res.text() };
}

const failures: string[] = [];
function expectStatus(label: string, actual: number, expected: number) {
  const ok = actual === expected;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${actual}${ok ? '' : ` (esperado ${expected})`}`);
  if (!ok) failures.push(label);
}

expectStatus('GET /healthz', (await get('/healthz')).status, 200);
expectStatus('GET /', (await get('/')).status, 200);
expectStatus('GET /api/partner/events sem chave', (await get('/api/partner/events')).status, 401);
expectStatus(
  'GET /api/partner/events chave errada',
  (await get('/api/partner/events', { 'X-Api-Key': 'errada' })).status,
  401,
);

const unknown = await get('/rota-que-nao-existe');
expectStatus('GET rota desconhecida', unknown.status, 404);
const internal = await get('/internal/clock');
if (profile === 'test') {
  expectStatus('GET /internal/clock sem token (perfil de teste)', internal.status, 401);
} else {
  expectStatus('GET /internal/clock (perfil padrão)', internal.status, 404);
  const same = internal.body === unknown.body;
  console.log(`${same ? 'ok  ' : 'FAIL'} /internal/clock tem o mesmo corpo do 404 padrão`);
  if (!same) failures.push('corpo do 404 em /internal');
}

if (failures.length > 0) {
  console.error(`sondagem reprovada: ${failures.join('; ')}`);
  process.exit(1);
}
console.log(`sondagem aprovada (perfil ${profile})`);
