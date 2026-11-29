import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { makeModulesDir } from '../../tests/support/fixture-modules.ts';
import { listMigrations } from './migrate.ts';

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()?.();
});

function moduleWith(files: Record<string, string>) {
  const { dir, cleanup } = makeModulesDir();
  cleanups.push(cleanup);
  mkdirSync(join(dir, 'm', 'migrations'), { recursive: true });
  for (const [f, sql] of Object.entries(files)) writeFileSync(join(dir, 'm', 'migrations', f), sql);
  return { module: { name: 'm', dependsOn: [], register() {} }, dir: join(dir, 'm') };
}

describe('listMigrations', () => {
  it('ordena por versão e calcula checksum sha256', () => {
    const list = listMigrations(
      moduleWith({ '20261128130000_b.sql': 'SELECT 2;', '20261128120000_a.sql': 'SELECT 1;' }),
    );
    expect(list.map((x) => x.version)).toEqual(['20261128120000', '20261128130000']);
    expect(list[0]?.checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(list[0]?.checksum).not.toBe(list[1]?.checksum);
  });

  it('rejeita nome fora do padrão', () => {
    expect(() => listMigrations(moduleWith({ 'criar.sql': 'SELECT 1;' }))).toThrow(/fora do padrão/);
  });

  it('rejeita versão repetida', () => {
    expect(() =>
      listMigrations(moduleWith({ '20261128120000_a.sql': 'x', '20261128120000_b.sql': 'y' })),
    ).toThrow(/repetida/);
  });

  it('módulo sem pasta migrations devolve vazio', () => {
    const { dir, cleanup } = makeModulesDir();
    cleanups.push(cleanup);
    rmSync(dir, { recursive: true });
    expect(listMigrations({ module: { name: 'z', dependsOn: [], register() {} }, dir })).toEqual([]);
  });
});
