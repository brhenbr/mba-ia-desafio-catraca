// Gera e confere o bloco de credenciais do README a partir de config/demo-credentials.json
// (fonte única, ADR 0007). SEM dependências: roda em qualquer Node 24, sem `npm install`.
//
//   node scripts/render-credentials.ts            imprime o bloco
//   node scripts/render-credentials.ts --write    atualiza o README
//   node scripts/render-credentials.ts --check    sai com 1 se o README divergir da fonte
//
// Opções para testes: --credentials <arquivo.json> e --readme <arquivo.md>.
import { readFileSync, writeFileSync } from 'node:fs';

export interface Person {
  name: string;
  email: string;
  password: string;
}
export interface Credentials {
  organizers: [Person, Person];
  participant: Person;
  partnerApiKey: string;
}

export const BEGIN = '<!-- credenciais:inicio (gerado por scripts/render-credentials.ts; não edite à mão) -->';
export const END = '<!-- credenciais:fim -->';
const ROOT = new URL('../', import.meta.url);
export const README_PATH = new URL('README.md', ROOT).pathname;
export const CREDENTIALS_PATH = new URL('config/demo-credentials.json', ROOT).pathname;

function isPerson(p: unknown): p is Person {
  const x = p as Partial<Person> | null;
  return (
    !!x && typeof x.name === 'string' && typeof x.email === 'string' && typeof x.password === 'string'
  );
}

/** Validação mínima (sem zod); o núcleo valida com zod ao subir. */
export function parseCredentials(json: string): Credentials {
  const c = JSON.parse(json) as Partial<Credentials>;
  if (
    !Array.isArray(c.organizers) || c.organizers.length !== 2 || !c.organizers.every(isPerson) ||
    !isPerson(c.participant) || typeof c.partnerApiKey !== 'string' || c.partnerApiKey === ''
  ) {
    throw new Error('demo-credentials.json inválido: esperado 2 organizadores, 1 participante e partnerApiKey');
  }
  return c as Credentials;
}

export function readCredentials(path: string = CREDENTIALS_PATH): Credentials {
  return parseCredentials(readFileSync(path, 'utf8'));
}

export function renderCredentialsBlock(c: Credentials): string {
  const row = (papel: string, p: Person) => `| ${papel} | ${p.name} | \`${p.email}\` | \`${p.password}\` |`;
  return [
    BEGIN,
    '| Papel | Nome | E-mail | Senha |',
    '|---|---|---|---|',
    row('Organizador A', c.organizers[0]),
    row('Organizador B', c.organizers[1]),
    row('Participante', c.participant),
    '',
    `Chave de parceiro (cabeçalho \`X-Api-Key\`): \`${c.partnerApiKey}\``,
    END,
  ].join('\n');
}

export function extractBlock(readme: string): string | null {
  const start = readme.indexOf(BEGIN);
  const end = readme.indexOf(END);
  if (start === -1 || end === -1 || end < start) return null;
  return readme.slice(start, end + END.length);
}

export function applyBlock(readme: string, block: string): string {
  const current = extractBlock(readme);
  if (current === null) throw new Error('README sem os marcadores de credenciais');
  return readme.replace(current, () => block);
}

function option(name: string, fallback: string): string {
  const i = process.argv.indexOf(name);
  return i === -1 ? fallback : (process.argv[i + 1] as string);
}

if (import.meta.main) {
  const block = renderCredentialsBlock(readCredentials(option('--credentials', CREDENTIALS_PATH)));
  const readmePath = option('--readme', README_PATH);
  if (process.argv.includes('--write')) {
    writeFileSync(readmePath, applyBlock(readFileSync(readmePath, 'utf8'), block));
    console.log('README atualizado a partir da fonte de credenciais');
  } else if (process.argv.includes('--check')) {
    if (extractBlock(readFileSync(readmePath, 'utf8')) !== block) {
      console.error(
        'FALHA: o bloco de credenciais do README diverge de config/demo-credentials.json; ' +
          'rode: node scripts/render-credentials.ts --write',
      );
      process.exit(1);
    }
    console.log('README confere com config/demo-credentials.json');
  } else {
    console.log(block);
  }
}
