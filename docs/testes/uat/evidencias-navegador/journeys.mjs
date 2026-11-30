// E2E journeys in a real Chromium, driven only by clicks, typing and taps (default mode, real gateway times).
// Usage: node journeys.mjs   (env: BASE_URL, SHOTS_DIR)
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:8080';
const SHOTS = process.env.SHOTS_DIR ?? '/shots';
const run = Date.now().toString(36);
const NAME = `Show Navegador ${run}`;
const NAME2 = `Recusa Navegador ${run}`;
// Demo values published in the README (config/demo-credentials.json).
const ORG_A = ['organizador.a@catraca.test', 'organizadorA-2026'];
const ORG_B = ['organizador.b@catraca.test', 'organizadorB-2026'];
const BUYER = [`pessoa.${run}@example.com`, 'senha-navegador-1'];

const consoleLog = [];
const httpErrors = [];
const hosts = new Map();
const failedRequests = [];
let failures = 0;
let shot = 0;

const log = (...a) => console.log(...a);
const check = (label, ok, observed = '') => {
  if (!ok) failures++;
  log(`${ok ? 'OK   ' : 'FALHA'} ${label}${observed ? ` | ${String(observed).replace(/\s+/g, ' ').trim()}` : ''}`);
};

const browser = await chromium.launch({ args: ['--lang=pt-BR'], env: { ...process.env, LANG: 'pt_BR.UTF-8', LANGUAGE: 'pt_BR' } });
log(`browser: chromium ${browser.version()} | base: ${BASE} | run: ${run}`);

async function persona(who, options = {}) {
  const context = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', viewport: { width: 1280, height: 800 }, ...options });
  context.setDefaultTimeout(10000);
  const page = await context.newPage();
  page.who = who;
  page.on('console', (m) => consoleLog.push(`${who} [${m.type()}] ${m.text()} @ ${m.location().url}`));
  page.on('pageerror', (e) => consoleLog.push(`${who} [pageerror] ${e.message}`));
  context.on('request', (r) => { const u = new URL(r.url()); hosts.set(u.host || u.protocol, (hosts.get(u.host || u.protocol) ?? 0) + 1); });
  context.on('requestfailed', (r) => failedRequests.push(`${who} ${r.method()} ${r.url()} ${r.failure()?.errorText}`));
  context.on('response', (r) => { if (r.status() >= 400) httpErrors.push(`${who} ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  return page;
}

const snap = async (page, name) => page.screenshot({ path: `${SHOTS}/${String(++shot).padStart(2, '0')}-${name}.png`, fullPage: true });
const body = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim();
const click = async (page, role, name) => {
  await Promise.all([page.waitForEvent('load'), page.getByRole(role, { name, exact: true }).click()]);
};
async function typeIn(page, label, value) {
  const field = page.getByLabel(label);
  await field.click();
  await field.press('Control+a');
  await field.pressSequentially(value);
}
// Types into the native datetime-local segments (dd/mm/yyyy hh:mm in pt-BR) using only the keyboard.
async function typeDateTime(page, label) {
  const field = page.getByLabel(label);
  const box = await field.boundingBox();
  await page.mouse.click(box.x + 8, box.y + box.height / 2);
  await page.keyboard.type('15122027');
  await page.keyboard.press('Tab');
  await page.keyboard.type('2030');
  return field.inputValue();
}
async function login(page, [email, password]) {
  await page.goto(`${BASE}/`);
  await click(page, 'link', 'Entrar');
  await typeIn(page, 'E-mail', email);
  await typeIn(page, 'Senha', password);
  await click(page, 'button', 'Entrar');
}
const alertText = async (page) => {
  const a = page.getByTestId('form-error');
  return (await a.count()) && (await a.first().isVisible()) ? a.first().innerText() : '';
};
const tid = async (page, id) => (await page.getByTestId(id).count()) ? (await page.getByTestId(id).first().innerText()).trim() : '';
async function dashboard(page) {
  const out = {};
  for (const k of ['confirmed', 'pending', 'checkins', 'seats', 'revenue', 'refunded']) out[k] = await tid(page, `dashboard-${k}`);
  return out;
}
async function createEvent(page, name, capacity) {
  await click(page, 'link', 'Meus eventos');
  await click(page, 'link', 'Criar evento');
  await typeIn(page, 'Nome', name);
  await typeIn(page, 'Local', 'Teatro Central');
  const value = await typeDateTime(page, 'Início');
  check(`campo data/hora aceita digitação por teclado (${name})`, value === '2027-12-15T20:30', `value=${value}`);
  await typeIn(page, 'Lotação', String(capacity));
  await typeIn(page, 'Preço (R$)', '100,00');
  await snap(page, 'orgA-formulario-criacao');
  await click(page, 'button', 'Criar rascunho');
  const id = new URL(page.url()).pathname.split('/').pop();
  check(`rascunho criado (${name})`, (await tid(page, 'event-state')) === 'rascunho', `url=/manage/events/${id}`);
  return id;
}
async function openFromStore(page, name) {
  await click(page, 'link', 'Vitrine');
  await click(page, 'link', name);
}
async function buy(page, card) {
  await typeIn(page, 'Número do cartão', card);
  await click(page, 'button', 'Comprar ingresso');
}
const ticketsOf = async (page, name) => page.getByTestId('ticket').filter({ hasText: name });
const statusesOf = async (page, name) => (await ticketsOf(page, name)).getByTestId('ticket-status').allInnerTexts();
// Reloads "Meus ingressos" as the page itself instructs, until no ticket of the event is pending.
async function waitResolved(page, name, since) {
  while (Date.now() - since < 15000) {
    if (!(await statusesOf(page, name)).includes('pendente')) break;
    await page.waitForTimeout(500);
    await page.reload();
  }
  return ((Date.now() - since) / 1000).toFixed(1);
}

async function step(title, fn) {
  log(`\n== ${title}`);
  try { await fn(); } catch (e) { check(`${title}: interrompida`, false, e.message.split('\n').slice(0, 4).join(' ')); }
}

const a = await persona('orgA');
const p = await persona('participante');
const b = await persona('orgB');
let id, id2, codes = [];

await step('J1 organizador A cria, rascunho fora da vitrine, publica', async () => {
  await login(a, ORG_A);
  check('login do organizador leva a Meus eventos', new URL(a.url()).pathname === '/manage', a.url());
  id = await createEvent(a, NAME, 2);
  await snap(a, 'orgA-rascunho');
  await p.goto(`${BASE}/`);
  check('rascunho não aparece na vitrine', !(await body(p)).includes(NAME));
  await snap(p, 'vitrine-sem-rascunho');
  const r = await p.goto(`${BASE}/events/${id}`);
  check('endereço direto do rascunho não o expõe', r.status() === 404 && !(await body(p)).includes(NAME), `${r.status()} ${await body(p)}`);
  await click(a, 'button', 'Publicar');
  check('publicado', (await tid(a, 'event-state')) === 'publicado');
  await p.goto(`${BASE}/`);
  check('publicado aparece na vitrine com preço', (await body(p)).includes(NAME), await p.getByTestId('event-card').filter({ hasText: NAME }).innerText());
});

await step('J2 participante cria conta, compra duas vezes com 0001, esgotado', async () => {
  await openFromStore(p, NAME);
  await buy(p, '4000000000000001');
  check('visitante que tenta comprar é levado a entrar/criar conta', /\/(login|signup)/.test(p.url()), `${new URL(p.url()).pathname}${new URL(p.url()).search}`);
  // Two links are named "Criar conta": the header one and the one under the form. Record where each points, then use the latter.
  const links = await p.getByRole('link', { name: 'Criar conta', exact: true }).evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  log('info  links "Criar conta" na página de login: ' + links.join(' , '));
  await Promise.all([p.waitForEvent('load'), p.getByRole('link', { name: 'Criar conta', exact: true }).last().click()]);
  await snap(p, 'cadastro');
  await typeIn(p, 'Nome', 'Pessoa Navegadora');
  await typeIn(p, 'E-mail', BUYER[0]);
  await typeIn(p, 'Senha', BUYER[1]);
  await click(p, 'button', 'Criar conta');
  check('após o cadastro volta ao evento (ou segue autenticado)', (await p.getByRole('button', { name: 'Sair' }).count()) === 1, new URL(p.url()).pathname);
  for (let n = 1; n <= 2; n++) {
    await openFromStore(p, NAME);
    const t0 = Date.now();
    await buy(p, '4000000000000001');
    if (!p.url().includes('/my-tickets')) await click(p, 'link', 'Meus ingressos');
    const first = await statusesOf(p, NAME);
    check(`compra ${n}: aparece pendente`, first.includes('pendente'), first.join(','));
    await snap(p, `compra${n}-pendente`);
    const secs = await waitResolved(p, NAME, t0);
    const after = await statusesOf(p, NAME);
    check(`compra ${n}: confirmada`, after.length === n && after.every((s) => s === 'confirmado'), `${after.join(',')} em ${secs}s (resolução da sondagem 0,5s)`);
    await snap(p, `compra${n}-confirmada`);
  }
  codes = await (await ticketsOf(p, NAME)).getByTestId('ticket-code').allInnerTexts();
  await openFromStore(p, NAME);
  check('página do evento mostra esgotado e sem formulário', (await p.getByTestId('sold-out').isVisible()) && (await p.getByTestId('purchase-form').count()) === 0, await tid(p, 'sold-out'));
  await snap(p, 'evento-esgotado');
  await click(p, 'link', 'Vitrine');
  const card = await p.getByTestId('event-card').filter({ hasText: NAME }).innerText();
  check('vitrine marca esgotado', card.includes('Ingressos esgotados'), card);
  await snap(p, 'vitrine-esgotado');
});

await step('J3 compra recusada com 0002 em outro evento', async () => {
  id2 = await createEvent(a, NAME2, 1);
  await click(a, 'button', 'Publicar');
  await openFromStore(p, NAME2);
  await buy(p, '1234');
  const msg = await alertText(p);
  check('cartão curto: mensagem visível', msg !== '', msg || await body(p));
  await snap(p, 'cartao-invalido');
  await openFromStore(p, NAME2);
  const t0 = Date.now();
  await buy(p, '4000000000000002');
  if (!p.url().includes('/my-tickets')) await click(p, 'link', 'Meus ingressos');
  const first = await statusesOf(p, NAME2);
  check('0002: aparece pendente', first.join() === 'pendente', first.join(','));
  const secs = await waitResolved(p, NAME2, t0);
  const after = await statusesOf(p, NAME2);
  check('0002: recusado', after.join() === 'recusado', `${after.join(',')} em ${secs}s`);
  await snap(p, 'compra-recusada');
  await openFromStore(p, NAME2);
  check('recusa libera a vaga (formulário disponível)', (await p.getByTestId('purchase-form').count()) === 1 && (await p.getByTestId('sold-out').count()) === 0);
});

await step('J4 organizador A: lotação abaixo do ocupado, preço, painel, check-in duplo', async () => {
  await click(a, 'link', 'Meus eventos');
  await click(a, 'link', NAME);
  await typeIn(a, 'Lotação', '1');
  await click(a, 'button', 'Salvar alterações');
  let msg = await alertText(a);
  check('redução abaixo do ocupado é recusada com mensagem', msg.includes('não pode ser menor'), msg);
  await snap(a, 'orgA-lotacao-recusada');
  await a.goto(`${BASE}/manage/events/${id}`);
  const dd = await a.locator('dt:text-is("Lotação") + dd').first().innerText();
  check('lotação permanece 2', dd === '2', dd);
  const startBefore = await a.getByLabel('Início').inputValue();
  check('formulário de edição reapresenta a data digitada', startBefore === '2027-12-15T20:30', startBefore);
  await typeIn(a, 'Preço (R$)', '150,00');
  await click(a, 'button', 'Salvar alterações');
  const price = await a.locator('dt:text-is("Preço") + dd').first().innerText();
  check('preço editado para 150,00', price.includes('150,00'), `${price} | pathname=${new URL(a.url()).pathname}`);
  check('sem erro após editar preço', (await alertText(a)) === '', await alertText(a));
  await snap(a, 'orgA-preco-editado');
  let d = await dashboard(a);
  check('painel antes do check-in', d.confirmed === '2' && d.pending === '0' && d.checkins === '0' && d.seats === '0' && /200,00/.test(d.revenue) && d.refunded === '0', JSON.stringify(d));
  await typeIn(a, 'Código do ingresso', codes[0]);
  await click(a, 'button', 'Registrar entrada');
  msg = await tid(a, 'checkin-message');
  check('1o check-in: Entrada liberada', msg === 'Entrada liberada' && await a.getByTestId('checkin-message').isVisible(), msg);
  await snap(a, 'orgA-checkin-liberado');
  await typeIn(a, 'Código do ingresso', codes[0]);
  await click(a, 'button', 'Registrar entrada');
  msg = await tid(a, 'checkin-message');
  check('2o check-in: Ingresso já utilizado', msg === 'Ingresso já utilizado', msg);
  await snap(a, 'orgA-checkin-repetido');
  await a.goto(`${BASE}/manage/events/${id}`);
  d = await dashboard(a);
  check('painel após check-in', d.confirmed === '2' && d.checkins === '1', JSON.stringify(d));
  await openFromStore(p, NAME);
  check('participante vê o preço novo na página do evento', (await body(p)).includes('150,00'));
  await click(p, 'link', 'Meus ingressos');
  const paid = await (await ticketsOf(p, NAME)).allInnerTexts();
  check('valor pago das compras antigas não muda', paid.length === 2 && paid.every((t) => t.includes('100,00')));
});

await step('J5 organizador B e participante sem acesso à gestão', async () => {
  await login(b, ORG_B);
  check('lista do B não traz eventos do A', !(await body(b)).includes(NAME));
  let r = await b.goto(`${BASE}/manage/events/${id}`);
  check('B no endereço da gestão do A: não encontrada', r.status() === 404 && !(await body(b)).includes(NAME), `${r.status()} ${await body(b)}`);
  await snap(b, 'orgB-gestao-alheia');
  r = await p.goto(`${BASE}/manage/events/${id}`);
  const t = await body(p);
  check('participante não vê a gestão do evento', r.status() >= 400 && !t.includes('Cancelar evento') && !t.includes('Registrar entrada'), `${r.status()} ${t}`);
  await snap(p, 'participante-gestao');
  r = await p.goto(`${BASE}/manage`);
  check('participante não vê Meus eventos', !(await body(p)).includes('Criar evento'), `${r.status()} ${new URL(p.url()).pathname} ${await body(p)}`);
  await p.goto(`${BASE}/`);
});

await step('J6 cancelamento, estorno, vitrine e check-in', async () => {
  await a.goto(`${BASE}/`);
  await click(a, 'link', 'Meus eventos');
  await click(a, 'link', NAME);
  let dialogs = 0;
  a.on('dialog', (dlg) => { dialogs++; dlg.accept(); });
  await click(a, 'button', 'Cancelar evento (irreversível)');
  check('estado cancelado', (await tid(a, 'event-state')) === 'cancelado', `diálogos de confirmação: ${dialogs}`);
  await snap(a, 'orgA-cancelado');
  const d = await dashboard(a);
  check('painel após cancelar', d.confirmed === '0' && d.refunded === '2' && /0,00/.test(d.revenue), JSON.stringify(d));
  const msg = await tid(a, 'checkin-message');
  check('check-in avisa Evento cancelado e não oferece o campo', msg === 'Evento cancelado' && (await a.getByTestId('checkin-form').count()) === 0, msg);
  check('sem formulário de edição', (await a.getByTestId('edit-form').count()) === 0, (await body(a)).match(/Evento cancelado: edição indisponível/)?.[0] ?? '');
  await p.goto(`${BASE}/`);
  await click(p, 'link', 'Meus ingressos');
  const s = await statusesOf(p, NAME);
  check('participante vê os dois estornados', s.length === 2 && s.every((x) => x === 'estornado'), s.join(','));
  await snap(p, 'participante-estornado');
  await click(p, 'link', 'Vitrine');
  check('evento sai da vitrine', !(await body(p)).includes(NAME));
  const r = await p.goto(`${BASE}/events/${id}`);
  check('endereço direto do cancelado não vende', (await p.getByTestId('purchase-form').count()) === 0, `${r.status()} ${await body(p)}`);
});

await step('J7 largura de celular (360x740, toque)', async () => {
  const m = await persona('celular', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const width = async (name) => {
    const w = await m.evaluate(() => {
      const wide = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).map((e) => e.tagName.toLowerCase());
      const targets = [...document.querySelectorAll('a,button,input:not([type=hidden])')].map((e) => Math.round(e.getBoundingClientRect().height));
      return { scroll: document.documentElement.scrollWidth, layout: window.innerWidth, scale: window.visualViewport.scale, wide: [...new Set(wide)], minTarget: Math.min(...targets) };
    });
    check(`celular sem rolagem horizontal: ${name}`, w.scroll <= 360 && w.layout <= 360, JSON.stringify(w));
    await snap(m, `celular-${name}`);
  };
  const tap = async (role, name) => Promise.all([m.waitForEvent('load'), m.getByRole(role, { name, exact: true }).tap()]);
  await m.goto(`${BASE}/`); await width('vitrine');
  await tap('link', 'Entrar'); await width('login');
  await typeIn(m, 'E-mail', BUYER[0]); await typeIn(m, 'Senha', 'senha-errada-000');
  await tap('button', 'Entrar');
  check('senha errada: mensagem visível', (await alertText(m)) !== '', await alertText(m));
  await width('login-erro');
  await typeIn(m, 'E-mail', BUYER[0]); await typeIn(m, 'Senha', BUYER[1]);
  await tap('button', 'Entrar');
  await tap('link', 'Vitrine'); await tap('link', NAME2); await width('evento');
  await typeIn(m, 'Número do cartão', '4000000000000002');
  await tap('button', 'Comprar ingresso');
  if (!m.url().includes('/my-tickets')) await tap('link', 'Meus ingressos');
  await width('meus-ingressos');
  await tap('button', 'Sair');
  await tap('link', 'Entrar');
  await typeIn(m, 'E-mail', ORG_A[0]); await typeIn(m, 'Senha', ORG_A[1]);
  await tap('button', 'Entrar'); await width('meus-eventos');
  await tap('link', 'Criar evento'); await width('criar-evento');
  const picker = m.getByLabel('Início');
  const box = await picker.boundingBox();
  check('celular: campo de data/hora dentro da tela', box.x + box.width <= 360, JSON.stringify(box));
  await tap('link', 'Meus eventos'); await tap('link', NAME2); await width('gestao-publicado');
  await tap('link', 'Meus eventos'); await tap('link', NAME); await width('gestao-cancelado');
});

await step('J8 seletor de data/hora com o mouse e envio sem data', async () => {
  await a.goto(`${BASE}/manage/events/new`);
  await typeIn(a, 'Nome', 'Sem data');
  await typeIn(a, 'Local', 'Sala');
  await typeIn(a, 'Lotação', '1');
  await typeIn(a, 'Preço (R$)', '10,00');
  await click(a, 'button', 'Criar rascunho');
  const msg = await alertText(a);
  check('sem data: mensagem visível', msg !== '', msg);
  check('sem data: campos digitados são mantidos', (await a.getByLabel('Nome').inputValue()) === 'Sem data' && (await a.getByLabel('Preço (R$)').inputValue()) === '10,00');
  await snap(a, 'orgA-erro-sem-data');
  const box = await a.getByLabel('Início').boundingBox();
  await a.mouse.click(box.x + box.width - 12, box.y + box.height / 2);
  await a.waitForTimeout(500);
  await a.screenshot({ path: `${SHOTS}/seletor-data-aberto.png` });
  log(`info  largura do campo de data/hora: ${Math.round(box.width)}px; captura seletor-data-aberto.png`);
});

log('\n== requisições por host (vistas pelo Playwright nas páginas)');
for (const [h, n] of hosts) log(`${h}: ${n}`);
check('nenhuma requisição das páginas para outro host', [...hosts.keys()].every((h) => h === new URL(BASE).host), [...hosts.keys()].join(','));
log('\n== respostas HTTP >= 400');
log(httpErrors.join('\n') || '(nenhuma)');
log('\n== requisições com falha');
log(failedRequests.join('\n') || '(nenhuma)');
log(`\n== console (${consoleLog.length})`);
log(consoleLog.join('\n') || '(nada)');
log(`\nfalhas de verificação: ${failures}; capturas numeradas: ${shot}`);
await browser.close();
