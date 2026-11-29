import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { makeModulesDir, writeExampleModule } from '../../tests/support/fixture-modules.ts';
import { discoverModules, sortModules } from './loader.ts';
import type { LoadedModule } from './types.ts';

const mod = (name: string, dependsOn: string[] = []): LoadedModule => ({
  module: { name, dependsOn, register() {} },
  dir: `/x/${name}`,
});

describe('sortModules', () => {
  it('ordena por dependsOn com desempate por nome', () => {
    const sorted = sortModules([mod('c', ['a']), mod('b'), mod('a'), mod('d', ['c', 'b'])]);
    expect(sorted.map((m) => m.module.name)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('detecta ciclo', () => {
    expect(() => sortModules([mod('a', ['b']), mod('b', ['a'])])).toThrow(/ciclo/);
  });

  it('detecta dependência inexistente', () => {
    expect(() => sortModules([mod('a', ['z'])])).toThrow(/não existe/);
  });

  it('detecta módulo duplicado', () => {
    expect(() => sortModules([mod('a'), mod('a')])).toThrow(/duplicado/);
  });
});

describe('discoverModules', () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => {
    while (cleanups.length) cleanups.pop()?.();
  });
  const newDir = () => {
    const { dir, cleanup } = makeModulesDir();
    cleanups.push(cleanup);
    return dir;
  };

  it('devolve vazio para pasta inexistente ou sem módulos', async () => {
    expect(await discoverModules('/nao/existe')).toEqual([]);
    const dir = newDir();
    mkdirSync(join(dir, 'sem-index'));
    expect(await discoverModules(dir)).toEqual([]);
  });

  it('descobre sem arquivo central e respeita dependências', async () => {
    const dir = newDir();
    writeExampleModule(dir, 'mod_b', { dependsOn: ['mod_a'] });
    writeExampleModule(dir, 'mod_a');
    const found = await discoverModules(dir);
    expect(found.map((m) => m.module.name)).toEqual(['mod_a', 'mod_b']);
  });

  it('exige que o nome exportado seja o da pasta', async () => {
    const dir = newDir();
    mkdirSync(join(dir, 'pasta'));
    writeFileSync(
      join(dir, 'pasta', 'index.ts'),
      'export default { name: "outro", dependsOn: [], register() {} };\n',
    );
    await expect(discoverModules(dir)).rejects.toThrow(/nome da pasta/);
  });

  it('exige export default no formato do módulo', async () => {
    const dir = newDir();
    mkdirSync(join(dir, 'ruim'));
    writeFileSync(join(dir, 'ruim', 'index.ts'), 'export const x = 1;\n');
    await expect(discoverModules(dir)).rejects.toThrow(/exportar por padrão/);
  });
});
