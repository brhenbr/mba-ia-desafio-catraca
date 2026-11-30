// Probe: is the response message on the first screen after submit? Does the header "Criar conta" link keep the return address?
// Run after journeys.mjs (needs a published "Recusa Navegador" event). Env: BASE_URL, SHOTS_DIR.
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:8080';
const SHOTS = process.env.SHOTS_DIR ?? '/shots';
const browser = await chromium.launch({ args: ['--lang=pt-BR'] });
console.log(`browser: chromium ${browser.version()}`);
const submit = (page, locator) => Promise.all([page.waitForEvent('load'), locator.click()]);
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function position(page, locator, label, file) {
  await page.waitForTimeout(300);
  const box = await locator.boundingBox();
  const { scrollY, height } = await page.evaluate(() => ({ scrollY: window.scrollY, height: window.innerHeight }));
  console.log(`${label}: topo=${Math.round(box.y)}px base=${Math.round(box.y + box.height)}px tela=${height}px scrollY=${scrollY} => ${box.y + box.height <= height && box.y >= 0 ? 'na primeira tela' : 'FORA da tela'} | "${await locator.innerText()}"`);
  await page.screenshot({ path: `${SHOTS}/sonda-${file}.png` });
}

for (const [tag, viewport] of [['desktop-1280x800', { width: 1280, height: 800 }], ['celular-360x740', { width: 360, height: 740 }]]) {
  const context = await browser.newContext({ locale: 'pt-BR', viewport, isMobile: tag.startsWith('celular'), hasTouch: tag.startsWith('celular') });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel('E-mail').fill('organizador.a@catraca.test');
  await page.getByLabel('Senha').fill('organizadorA-2026');
  await submit(page, button(page, 'Entrar'));
  await submit(page, page.getByRole('link', { name: /^Recusa Navegador/ }).first());
  await page.getByLabel('Código do ingresso').pressSequentially('ZZZZZZZZ');
  await submit(page, button(page, 'Registrar entrada'));
  await position(page, page.getByTestId('checkin-message'), `${tag} resposta do check-in`, `${tag}-checkin`);
  const capacity = page.getByLabel('Lotação');
  await capacity.fill('0');
  await submit(page, button(page, 'Salvar alterações'));
  await position(page, page.getByTestId('form-error'), `${tag} recusa de edição`, `${tag}-edicao`);
  await context.close();
}

// Visitor: buy -> login page -> HEADER "Criar conta" link.
const context = await browser.newContext({ locale: 'pt-BR' });
const page = await context.newPage();
await page.goto(`${BASE}/`);
await submit(page, page.getByRole('link', { name: /^Recusa Navegador/ }).first());
const eventPath = new URL(page.url()).pathname;
await submit(page, button(page, 'Comprar ingresso'));
await submit(page, page.getByRole('link', { name: 'Criar conta', exact: true }).first());
await page.getByLabel('Nome').pressSequentially('Pessoa Cabecalho');
await page.getByLabel('E-mail').pressSequentially(`cabecalho.${Date.now()}@example.com`);
await page.getByLabel('Senha').pressSequentially('senha-navegador-1');
await submit(page, button(page, 'Criar conta'));
console.log(`cadastro pelo link do cabeçalho: evento de origem=${eventPath} destino=${new URL(page.url()).pathname}`);

// Is the time zone told to whoever types the date?
await context.clearCookies();
await page.goto(`${BASE}/login`);
await page.getByLabel('E-mail').fill('organizador.a@catraca.test');
await page.getByLabel('Senha').fill('organizadorA-2026');
await submit(page, button(page, 'Entrar'));
await page.goto(`${BASE}/manage/events/new`);
console.log(`formulário de criação menciona fuso: ${/fuso|-03:00|Brasília/i.test(await page.locator('body').innerText())}`);
await browser.close();
