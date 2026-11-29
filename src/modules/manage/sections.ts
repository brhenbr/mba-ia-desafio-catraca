import type { ManageSection } from './api.ts';

export const DEFAULT_ORDER = 100;

const SECTION_ID = /^[a-z][a-z0-9-]{0,39}$/;
/** Segmentos já usados pelas rotas de F05 sob `/manage/events/:eventId`. */
const RESERVED_IDS = new Set(['publish', 'cancel']);

/** Registro das seções de uma aplicação (uma instância por `buildApp`). */
export function createSectionRegistry() {
  const sections = new Map<string, ManageSection>();
  let sealed = false;

  return {
    add(section: ManageSection): void {
      const { id } = section;
      if (sealed) {
        throw new Error(`addSection("${id}"): só é válido durante register()`);
      }
      if (typeof id !== 'string' || !SECTION_ID.test(id)) {
        throw new Error(`addSection: id inválido "${id}" (slug minúsculo, até 40 caracteres)`);
      }
      if (RESERVED_IDS.has(id)) {
        throw new Error(`addSection: id "${id}" é reservado pelas rotas da gestão`);
      }
      if (sections.has(id)) {
        throw new Error(`addSection: seção "${id}" já registrada`);
      }
      sections.set(id, section);
    },
    get(id: string): ManageSection | undefined {
      return sections.get(id);
    },
    /** Na ordem da página: `order`, empate por id. */
    list(): ManageSection[] {
      return [...sections.values()].sort(
        (a, b) =>
          (a.order ?? DEFAULT_ORDER) - (b.order ?? DEFAULT_ORDER) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
    },
    /** Chamado quando a aplicação fica pronta. */
    seal(): void {
      sealed = true;
    },
  };
}

export type SectionRegistry = ReturnType<typeof createSectionRegistry>;
