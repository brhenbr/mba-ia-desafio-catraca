import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { makeModulesDir } from '../support/fixture-modules.ts';

const root = join(import.meta.dirname, '..', '..');
const { dir: tmp, cleanup } = makeModulesDir();
afterAll(cleanup);

// Cópia isolada do script, sem node_modules por perto: prova que roda sem `npm install` (V23).
const isoScripts = join(tmp, 'scripts');
mkdirSync(isoScripts, { recursive: true });
copyFileSync(join(root, 'scripts', 'render-credentials.ts'), join(isoScripts, 'render-credentials.ts'));
const script = join(isoScripts, 'render-credentials.ts');

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: tmp, env: { PATH: process.env.PATH } });
}

const creds = join(root, 'config', 'demo-credentials.json');
const readme = join(root, 'README.md');

describe('F00-A09 / V23: render-credentials roda sem dependências e o ramo negativo falha', () => {
  it('imprime o bloco sem node_modules (sem npm install)', () => {
    const r = run(['--credentials', creds]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('organizador.a@catraca.test');
  });

  it('--check passa quando o README confere com a fonte', () => {
    const r = run(['--check', '--credentials', creds, '--readme', readme]);
    expect(r.status, r.stderr).toBe(0);
  });

  it('ramo negativo: alterar o JSON sem regenerar o README reprova (--check sai com 1 e diz FALHA)', () => {
    const changed = JSON.parse(readFileSync(creds, 'utf8'));
    changed.partnerApiKey = 'chave-alterada-sem-regenerar';
    const alt = join(tmp, 'alterado.json');
    writeFileSync(alt, JSON.stringify(changed));
    const r = run(['--check', '--credentials', alt, '--readme', readme]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('FALHA');
  });

  it('--write regenera o README alterado e o --check volta a passar', () => {
    const changed = JSON.parse(readFileSync(creds, 'utf8'));
    changed.participant.password = 'outra-senha-9999';
    const alt = join(tmp, 'alterado2.json');
    const copy = join(tmp, 'README.md');
    writeFileSync(alt, JSON.stringify(changed));
    copyFileSync(readme, copy);
    expect(run(['--write', '--credentials', alt, '--readme', copy]).status).toBe(0);
    expect(readFileSync(copy, 'utf8')).toContain('outra-senha-9999');
    expect(run(['--check', '--credentials', alt, '--readme', copy]).status).toBe(0);
    rmSync(copy);
  });

  it('JSON inválido é recusado com erro', () => {
    const bad = join(tmp, 'ruim.json');
    writeFileSync(bad, '{"organizers":[]}');
    expect(run(['--credentials', bad]).status).not.toBe(0);
  });
});
