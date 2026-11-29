import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/core/app.ts';
import { createDb } from '../../src/core/db.ts';
import { appEnv, databaseUrl } from '../support/app-env.ts';
import { countRows } from '../support/counts.ts';
import { randomSuffix, TMP_ROOT, writeExampleModule } from '../support/fixture-modules.ts';

const REPO_SRC = join(import.meta.dirname, '..', '..', 'src');
const workDir = join(TMP_ROOT, `repo-${randomSuffix()}`);

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=teste', '-c', 'user.email=teste@catraca.test', '-c', 'commit.gpgsign=false', ...args],
    { cwd: workDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
}

afterAll(() => rmSync(workDir, { recursive: true, force: true }));

describe('F00-A10: dois módulos em branches separadas, merge sem conflito e os dois sobem', () => {
  it('cada branch só cria a própria pasta; o merge não conflita; os dois módulos funcionam', async () => {
    mkdirSync(workDir, { recursive: true });
    git('init', '-q', '-b', 'main');
    // A base é o src/ real do repositório (núcleo + pasta de módulos), sem editar nada nele.
    cpSync(REPO_SRC, join(workDir, 'src'), { recursive: true });
    // O núcleo lê config/demo-credentials.json relativo a src/ (as seeds dos módulos reais também).
    cpSync(join(REPO_SRC, '..', 'config'), join(workDir, 'config'), { recursive: true });
    git('add', '-A');
    git('commit', '-q', '-m', 'base');

    const a = `par_${randomSuffix()}`;
    const b = `par_${randomSuffix()}`;
    const modulesDir = join(workDir, 'src', 'modules');

    git('checkout', '-q', '-b', 'feat/a');
    const exA = writeExampleModule(modulesDir, a);
    git('add', '-A');
    git('commit', '-q', '-m', 'módulo a');

    git('checkout', '-q', 'main');
    git('checkout', '-q', '-b', 'feat/b');
    const exB = writeExampleModule(modulesDir, b);
    git('add', '-A');
    git('commit', '-q', '-m', 'módulo b');

    // Cada branch só toca a pasta do próprio módulo (nenhum arquivo comum editado).
    const touchedA = git('diff', '--name-only', 'main', 'feat/a').trim().split('\n');
    const touchedB = git('diff', '--name-only', 'main', 'feat/b').trim().split('\n');
    expect(touchedA.every((f) => f.startsWith(`src/modules/${a}/`))).toBe(true);
    expect(touchedB.every((f) => f.startsWith(`src/modules/${b}/`))).toBe(true);

    git('checkout', '-q', 'main');
    git('merge', '-q', '--no-edit', 'feat/a');
    const merge = git('merge', '--no-edit', 'feat/b');
    expect(merge).not.toMatch(/CONFLICT/i);
    expect(git('status', '--porcelain').trim()).toBe('');

    // Os dois módulos sobem juntos: rotas, migrações e seeds próprios.
    const built = await buildApp({ env: appEnv(), modulesDir, logger: false });
    const db = createDb(databaseUrl(), { max: 2 });
    try {
      // Módulos reais da base (ex.: accounts) também sobem; aqui só interessam os dois de exemplo.
      const names = built.modules.map((m) => m.module.name);
      expect(names).toEqual(expect.arrayContaining([a, b]));
      for (const ex of [exA, exB]) {
        const res = await built.app.inject(ex.route);
        expect(res.statusCode).toBe(200);
        expect(res.json()).toEqual({ module: ex.name });
        expect(await countRows(db, ex.table)).toBe(1);
      }
    } finally {
      await db.close();
      await built.close();
    }
  });
});
