import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkImports, lintMigrations, scanModules } from '../support/imports.ts';

const src = join(import.meta.dirname, '..', '..', 'src');

describe('ADR 0008: fronteira de imports entre módulos', () => {
  it('o código atual respeita as regras (core não importa módulos; módulo só importa api.ts de outro)', () => {
    expect(scanModules(src)).toEqual([]);
  });

  it('o varredor pega importação de arquivo interno de outro módulo', () => {
    const v = checkImports('modules/tickets/domain/buy.ts', `import { x } from '../../events/domain/rules.ts';`);
    expect(v).toHaveLength(1);
    expect(v[0]?.reason).toMatch(/events/);
  });

  it('o varredor aceita api.ts de outro módulo e arquivos do próprio módulo e do core', () => {
    expect(checkImports('modules/tickets/routes.ts', `import { a } from '../events/api.ts';`)).toEqual([]);
    expect(checkImports('modules/tickets/routes.ts', `import { a } from './domain/buy.ts';`)).toEqual([]);
    expect(checkImports('modules/tickets/routes.ts', `import { a } from '../../core/db.ts';`)).toEqual([]);
  });

  it('o varredor pega import dinâmico e o core importando módulo', () => {
    expect(checkImports('modules/a/x.ts', `const m = await import('../b/domain/y.ts');`)).toHaveLength(1);
    expect(checkImports('core/app.ts', `import m from '../modules/a/api.ts';`)).toHaveLength(1);
  });
});

describe('modelo físico §7: lint de migração', () => {
  it('as migrações do repositório seguem o padrão', () => {
    expect(lintMigrations(join(src, 'modules'))).toEqual([]);
  });
});
