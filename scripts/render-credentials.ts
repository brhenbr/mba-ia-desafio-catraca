// Gera o bloco de credenciais do README a partir de config/demo-credentials.json (fonte única,
// ADR 0007). Uso: node scripts/render-credentials.ts --write   (atualiza o README)
//                 node scripts/render-credentials.ts           (imprime o bloco)
import { readFileSync, writeFileSync } from 'node:fs';
import { readDemoCredentials, type DemoCredentials } from '../src/core/config.ts';

export const BEGIN = '<!-- credenciais:inicio (gerado por scripts/render-credentials.ts; não edite à mão) -->';
export const END = '<!-- credenciais:fim -->';
export const README_PATH = new URL('../README.md', import.meta.url);

export function renderCredentialsBlock(c: DemoCredentials): string {
  const row = (papel: string, p: { name: string; email: string; password: string }) =>
    `| ${papel} | ${p.name} | \`${p.email}\` | \`${p.password}\` |`;
  return [
    BEGIN,
    '| Papel | Nome | E-mail | Senha |',
    '|---|---|---|---|',
    row('Organizador A', c.organizers[0] as never),
    row('Organizador B', c.organizers[1] as never),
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
  return readme.replace(current, block);
}

if (import.meta.main) {
  const block = renderCredentialsBlock(readDemoCredentials());
  if (process.argv.includes('--write')) {
    const readme = readFileSync(README_PATH, 'utf8');
    writeFileSync(README_PATH, applyBlock(readme, block));
    console.log('README atualizado a partir de config/demo-credentials.json');
  } else {
    console.log(block);
  }
}
