import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LoadedModule, Module } from './types.ts';

export const DEFAULT_MODULES_DIR = new URL('../modules/', import.meta.url).pathname;

function isModule(value: unknown): value is Module {
  const m = value as Partial<Module> | null;
  return (
    !!m &&
    typeof m.name === 'string' &&
    Array.isArray(m.dependsOn) &&
    typeof m.register === 'function'
  );
}

/** Ordem topológica por `dependsOn`, com desempate por nome. */
export function sortModules(modules: LoadedModule[]): LoadedModule[] {
  const byName = new Map<string, LoadedModule>();
  for (const loaded of modules) {
    if (byName.has(loaded.module.name)) {
      throw new Error(`módulo duplicado: "${loaded.module.name}"`);
    }
    byName.set(loaded.module.name, loaded);
  }
  for (const { module } of modules) {
    for (const dep of module.dependsOn) {
      if (!byName.has(dep)) {
        throw new Error(`módulo "${module.name}" depende de "${dep}", que não existe`);
      }
    }
  }
  const sorted: LoadedModule[] = [];
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (name: string, trail: string[]) => {
    const current = state.get(name);
    if (current === 'done') return;
    if (current === 'visiting') {
      throw new Error(`ciclo em dependsOn: ${[...trail, name].join(' -> ')}`);
    }
    state.set(name, 'visiting');
    const loaded = byName.get(name) as LoadedModule;
    for (const dep of [...loaded.module.dependsOn].sort()) visit(dep, [...trail, name]);
    state.set(name, 'done');
    sorted.push(loaded);
  };
  for (const name of [...byName.keys()].sort()) visit(name, []);
  return sorted;
}

/**
 * Varre `<dir>/*\/index.ts` (ADR 0008). Nenhum arquivo central lista módulos:
 * adicionar um módulo é criar uma pasta. O nome exportado deve ser o da pasta.
 */
export async function discoverModules(dir: string = DEFAULT_MODULES_DIR): Promise<LoadedModule[]> {
  if (!existsSync(dir)) return [];
  const loaded: LoadedModule[] = [];
  for (const entry of readdirSync(dir).sort()) {
    const moduleDir = join(dir, entry);
    if (!statSync(moduleDir).isDirectory()) continue;
    const indexFile = join(moduleDir, 'index.ts');
    if (!existsSync(indexFile)) continue;
    const imported = (await import(pathToFileURL(indexFile).href)) as { default?: unknown };
    if (!isModule(imported.default)) {
      throw new Error(`${indexFile} deve exportar por padrão { name, dependsOn, register }`);
    }
    if (imported.default.name !== entry) {
      throw new Error(
        `${indexFile}: name "${imported.default.name}" deve ser igual ao nome da pasta "${entry}"`,
      );
    }
    loaded.push({ module: imported.default, dir: moduleDir });
  }
  return sortModules(loaded);
}
