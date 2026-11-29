import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface Violation {
  file: string;
  specifier: string;
  reason: string;
}

const IMPORT_RE = /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g;

export function walkTs(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walkTs(full));
    else if (entry.endsWith('.ts')) out.push(full);
  }
  return out;
}

/**
 * Regras de fronteira (ADR 0008, c4-codigo §2): um módulo só importa `api.ts` de outro módulo
 * e nunca arquivos internos; `core` não importa módulos.
 * `file` é o caminho relativo a `src/` (ex.: `modules/a/domain/x.ts` ou `core/app.ts`).
 */
export function checkImports(file: string, source: string): Violation[] {
  const violations: Violation[] = [];
  const parts = file.split('/');
  const isModule = parts[0] === 'modules' && parts.length >= 3;
  const isCore = parts[0] === 'core';
  const own = isModule ? (parts[1] as string) : null;
  const depth = parts.length - 1; // diretórios abaixo de src/

  for (const m of source.matchAll(IMPORT_RE)) {
    const spec = m[1] as string;
    if (!spec.startsWith('.')) continue;
    // Resolve o especificador relativo para um caminho relativo a src/.
    const stack = parts.slice(0, depth);
    for (const seg of spec.split('/')) {
      if (seg === '..') stack.pop();
      else if (seg !== '.') stack.push(seg);
    }
    const target = stack.join('/');
    const tParts = stack;
    if (tParts[0] === 'modules' && tParts.length >= 2) {
      const targetModule = tParts[1] as string;
      if (isCore) {
        violations.push({ file, specifier: spec, reason: 'core não importa módulos' });
      } else if (own && targetModule !== own && target !== `modules/${targetModule}/api.ts`) {
        violations.push({
          file,
          specifier: spec,
          reason: `importa algo interno de "${targetModule}" (só api.ts é permitido)`,
        });
      }
    }
  }
  return violations;
}

export function scanModules(srcDir: string): Violation[] {
  const violations: Violation[] = [];
  for (const abs of walkTs(srcDir)) {
    const rel = abs.slice(srcDir.length + 1);
    violations.push(...checkImports(rel, readFileSync(abs, 'utf8')));
  }
  return violations;
}

const MIGRATION_NAME = /^\d{14}_[a-z0-9_]+\.sql$/;

/** Lint de migração (modelo físico §7): nome, versão única por módulo, tabela do próprio módulo. */
export function lintMigrations(modulesDir: string): string[] {
  const problems: string[] = [];
  for (const mod of readdirSync(modulesDir)) {
    const migDir = join(modulesDir, mod, 'migrations');
    let files: string[];
    try {
      files = readdirSync(migDir).filter((f) => f !== '.gitkeep');
    } catch {
      continue;
    }
    const versions = new Set<string>();
    for (const f of files) {
      if (!MIGRATION_NAME.test(f)) problems.push(`${mod}/${f}: nome fora do padrão`);
      const v = f.slice(0, 14);
      if (versions.has(v)) problems.push(`${mod}/${f}: versão repetida`);
      versions.add(v);
      const sql = readFileSync(join(migDir, f), 'utf8');
      if (/schema_migrations/i.test(sql)) problems.push(`${mod}/${f}: não toca schema_migrations`);
    }
  }
  return problems;
}
